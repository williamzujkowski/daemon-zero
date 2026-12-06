/* global release:readonly */
/** Serve only a complete, verified export. The browser activates updates when its old clients close. */
const worker = globalThis;
const scope = new worker.URL(worker.registration.scope);
const cachePrefix = `daemon-zero-offline:${scope.href}:`;
const cacheName = cachePrefix + release.version;
const assets = new Map(release.assets.map(([path, digest]) => [new worker.URL(path, scope).href, digest]));

async function matchesDigest(response, expected) {
  if (!response?.ok) return false;
  const digest = await worker.crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('') === expected;
}

async function olderCaches() {
  return (await worker.caches.keys()).filter((key) => key.startsWith(cachePrefix) && key !== cacheName);
}

async function verifyNetwork(url, digest, cache) {
  const response = await worker.fetch(url, { cache, mode: 'same-origin', redirect: 'error' });
  if (!await matchesDigest(response, digest)) throw new Error('Web export files do not match the published release');
  return response;
}

async function lookupAsset(url, digest, previous) {
  for (const cacheName of previous) {
    const cached = await worker.caches.match(url, { cacheName });
    if (cached && await matchesDigest(cached, digest)) return cached;
  }
  // The initial document may already have populated the ordinary HTTP cache.
  return verifyNetwork(url, digest, 'force-cache');
}

async function installRelease() {
  const previous = await olderCaches();
  const cache = await worker.caches.open(cacheName);
  try {
    const shell = await verifyNetwork(scope.href, release.shell, 'no-cache');
    for (const [url, digest] of assets) await cache.put(url, await lookupAsset(url, digest, previous));
    await cache.put(scope.href, shell);
  } catch (error) {
    await worker.caches.delete(cacheName);
    throw error;
  }
}

async function cachedOrOnline(key, request) {
  const cached = await worker.caches.match(key, { cacheName }).catch(() => undefined);
  return cached ?? worker.fetch(request);
}

worker.addEventListener('install', (event) => event.waitUntil(installRelease()));
worker.addEventListener('activate', (event) => {
  event.waitUntil(olderCaches().then((keys) => Promise.all(keys.map((key) => worker.caches.delete(key)))));
});
worker.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new worker.URL(request.url);
  if (url.origin !== scope.origin) return;
  const shell = url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html';
  if (request.mode === 'navigate' && shell && url.searchParams.get('fresh') !== '1') {
    event.respondWith(cachedOrOnline(scope.href, request));
  } else if (assets.has(url.href)) {
    event.respondWith(cachedOrOnline(url.href, request));
  }
});
