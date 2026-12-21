/* TECNO LIGHT 2.1.0-dev.1: offline cache for the public UI only.
 * No model weights, downloads, private data, speech, or external resources.
 * Bump SHELL_VERSION any time the list or contents of shell assets changes.
 */
const SCOPE = new URL(self.registration.scope);
const SHELL_VERSION = '2026-12-21-tecno-21-dev1';
const CACHE_PREFIX = 'tecno-light-202-shell:' + SCOPE.href + ':';
const CACHE_NAME = CACHE_PREFIX + SHELL_VERSION;
const INDEX = new URL('index.html', SCOPE).href;
const RELEASE_INDEX = new URL('index.html?v=2.1.0-dev.1', SCOPE).href;
const STATIC_ASSETS = [
  'index.html',
  'index.html?v=2.1.0-dev.1',
  'style.css',
  'style.css?v=2.1.0-dev.1',
  'main.js',
  'main.js?v=2.1.0-dev.1',
  'engine.mjs',
  'hybrid-engine.mjs',
  'hybrid-engine.mjs?v=2.1.0-dev.1',
  'cpu-engine.mjs',
  'cpu-engine.mjs?v=2.1.0-dev.1',
  'cpu-catalog.mjs',
  'cpu-catalog.mjs?v=2.1.0-dev.1',
  'cpu-worker.mjs',
  'cpu-worker.mjs?v=2.1.0-dev.1',
  'model-worker.mjs',
  'voice.mjs',
  'voice.mjs?v=2.1.0-dev.1',
  'orion.mjs',
  'orion.mjs?v=2.1.0-dev.1',
  'orion-worker.mjs',
  'orion-worker.mjs?v=2.1.0-dev.1',
  'memory.mjs',
  'memory.mjs?v=2.1.0-dev.1',
  'vault.mjs',
  'turn.mjs',
  'turn.mjs?v=2.1.0-dev.1',
  'apple-shortcut.mjs',
  'apple-shortcut.mjs?v=2.1.0-dev.1',
  'local-tools.mjs',
  'local-tools.mjs?v=2.1.0-dev.1',
  'pwa.mjs',
  'maestrus.mjs',
  'maestrus.mjs?v=2.1.0-dev.1',
  'essential-voice.mjs',
  'essential-voice.mjs?v=2.1.0-dev.1',
  'recovery.mjs',
  'recovery.mjs?v=2.1.0-dev.1',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png'
].map(path => new URL(path, SCOPE).href);
const ASSET_SET = new Set(STATIC_ASSETS);

function publicAssetRequest(url) {
  return new Request(url, {
    credentials: 'omit',
    mode: 'same-origin',
    cache: 'reload',
    redirect: 'error'
  });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      // Atomic addAll: do not activate a partial shell.
      await cache.addAll(STATIC_ASSETS.map(publicAssetRequest));
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    // Do not skipWaiting: tabs finish current version before update.
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Authorization') ||
      request.headers.has('Range')) return;
  const url = new URL(request.url);
  if (url.origin !== SCOPE.origin) return;
  let target;
  if (request.mode === 'navigate') {
    if (url.href !== SCOPE.href && url.href !== INDEX && url.href !== RELEASE_INDEX) return;
    target = url.href === RELEASE_INDEX ? RELEASE_INDEX : INDEX;
  } else {
    if (!ASSET_SET.has(url.href)) return;
    target = url.href;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(target);
    if (cached) return cached;
    // Cache eviction recovery, without storing runtime responses.
    return fetch(publicAssetRequest(target));
  })());
});
