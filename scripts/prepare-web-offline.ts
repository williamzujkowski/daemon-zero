/** Bind each exported document, executable asset and worker policy to one offline release. */
/* eslint-disable security/detect-non-literal-fs-filename -- Input is the build operator's export directory. Added files use fixed names and the asset inventory is read from that export. */
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

const bootstrap = `<link rel="manifest" href="./manifest.webmanifest">
  <link rel="apple-touch-icon" href="./pwa-icon-192.png">
  <meta name="theme-color" content="#0b1010">
  <script data-daemon-offline>
    window.addEventListener('daemon:startup-ready', () => {
      if (navigator.serviceWorker) {
        navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' }).catch(() => {
          // The running game is usable even when the browser cannot prepare offline files.
        });
      }
    }, { once: true });
  </script>`;

function digest(bytes: string | Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function withBootstrap(html: string): string {
  if (!html.includes('</head>')) throw new Error('Web export is missing its HTML head');
  return html.includes('<script data-daemon-offline>') ? html : html.replace('</head>', `${bootstrap}\n</head>`);
}

export async function prepareWebOffline(output: string): Promise<void> {
  const directory = resolve(output);
  const htmlPath = join(directory, 'index.html');
  const workerSource = await readFile(new URL('./web-service-worker.mjs', import.meta.url), 'utf8');
  const html = withBootstrap(await readFile(htmlPath, 'utf8'));
  const staticPath = '_expo/static';
  const staticFiles = (await readdir(join(directory, staticPath), { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && /\.(?:css|js)$/.test(entry.name))
    // These existing optional backends still load on demand, with normal browser caching.
    .filter((entry) => !/^(?:audioPlayer|Haptics)-[\da-f]+\.js$/.test(entry.name));
  const paths = staticFiles.map((entry) => join(entry.parentPath.slice(directory.length + 1), entry.name)).sort();
  if (!paths.length || paths.some((path) => {
    const segments = path.split('/');
    return !path.startsWith(staticPath + '/') || segments.some((part) => !/^[\w.-]+$/.test(part)) ||
      !/-[\da-f]{16,}\.(?:css|js)$/.test(segments.at(-1) ?? '');
  })) {
    throw new Error('Metro must export content-hashed JavaScript and styles for offline reuse');
  }
  const documentFiles = [...html.matchAll(/\b(?:src|href)="([^"]+\.(?:css|js))"/g)].map((match) => match[1] ?? '');
  const localOrigin = 'https://daemon-zero.invalid';
  if (!documentFiles.some((path) => path.endsWith('.js')) || documentFiles.some((path) => {
    const url = new URL(path, localOrigin);
    return url.origin !== localOrigin || !paths.some((asset) => url.pathname.endsWith('/' + asset));
  })) {
    throw new Error('The document references an executable file outside the offline export');
  }
  const assets = await Promise.all(paths.map(async (path) => [path, digest(await readFile(join(directory, path)))]));
  const inventory = { shell: digest(html), assets };
  const version = digest(JSON.stringify(inventory) + workerSource);
  await writeFile(htmlPath, html);
  await writeFile(join(directory, 'service-worker.js'), `const release = ${JSON.stringify({ ...inventory, version })};\n${workerSource}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = process.argv[2];
  if (!directory) throw new Error('Pass the production web export directory');
  void prepareWebOffline(directory).catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
