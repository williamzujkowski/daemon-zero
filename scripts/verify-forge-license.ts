/** CI entry point for the Forge license attestation and exact dependency-review comparison. */
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import {
  assertForgeArchive, assertForgeCheckout, assertForgeGraph, assertForgeLock, FORGE_ALLOWANCE, FORGE_TARBALL, MAX_FORGE_ARCHIVE_BYTES,
} from './forge-license';

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing ${key} for Forge license verification`);
  return value;
}

function readGitLock(sha: string): string {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Forge proof requires a full Git commit SHA');
  const type = spawnSync('git', ['cat-file', '-t', sha], { encoding: 'utf8' });
  if (type.error || type.status !== 0 || type.stdout.trim() !== 'commit') throw new Error(`Forge proof requires a commit at ${sha}`);
  const git = spawnSync('git', ['show', `${sha}:pnpm-lock.yaml`], { encoding: 'utf8', maxBuffer: 2 * MAX_FORGE_ARCHIVE_BYTES });
  if (git.error || git.status !== 0) throw new Error(`Cannot attest the pnpm lock at ${sha}`);
  return git.stdout;
}

async function getArchive(): Promise<Buffer> {
  const response = await fetch(FORGE_TARBALL, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  if (!response.ok || !response.body || response.url !== FORGE_TARBALL) throw new Error('Cannot retrieve exact Forge registry artifact');
  const chunks: Buffer[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk: unknown = value;
    if (!(chunk instanceof Uint8Array)) throw new Error('Invalid Forge registry byte stream');
    size += chunk.byteLength;
    if (size > MAX_FORGE_ARCHIVE_BYTES) {
      await reader.cancel();
      throw new Error('Forge registry artifact exceeds the reviewed size bound');
    }
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function attest(): Promise<void> {
  const event = requireEnv('GITHUB_EVENT_NAME');
  const sha = requireEnv('GITHUB_SHA');
  const output: string[] = [];
  if (event === 'pull_request') {
    const base = requireEnv('FORGE_PR_BASE');
    const head = requireEnv('FORGE_PR_HEAD');
    assertForgeCheckout(sha, [base, head]);
    const baseVersion = assertForgeLock(readGitLock(base), true);
    assertForgeLock(readGitLock(head));
    output.push(`base=${base}`, `head=${head}`, `base-version=${baseVersion}`, `allowance=${FORGE_ALLOWANCE}`);
  } else if (event === 'push') {
    assertForgeCheckout(sha);
  } else {
    throw new Error('Unexpected event for the Forge license verification');
  }
  assertForgeLock(readGitLock(sha));
  assertForgeLock(readFileSync('pnpm-lock.yaml', 'utf8'));
  assertForgeArchive(await getArchive());
  if (output.length > 0) {
    // The Actions runner provides this path for attestation outputs.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    appendFileSync(requireEnv('GITHUB_OUTPUT'), `${output.join('\n')}\n`);
  }
  console.log('Verified the exact node-forge 1.4.4 artifact under BSD-3-Clause.');
}

async function main(): Promise<void> {
  const mode = process.argv[2];
  if (mode === 'attest') {
    await attest();
  } else if (mode === 'graph') {
    assertForgeGraph(requireEnv('FORGE_GRAPH'), requireEnv('FORGE_BASE_VERSION'));
    console.log('Verified dependency-review graph bindings for the Forge license allowance.');
  } else {
    throw new Error('Use attest or graph for the Forge license verification');
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Forge license verification failed');
  process.exitCode = 1;
});
