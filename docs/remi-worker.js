const BUILD_REVISION = "d31b199c4cd134b5c4c7";
const APP_FILES = ["assets/AssetManifest.bin", "assets/AssetManifest.bin.json", "assets/assets/fonts/AtkinsonHyperlegible_400Regular.ttf", "assets/assets/fonts/AtkinsonHyperlegible_700Bold.ttf", "assets/assets/fonts/Lato_400Regular.ttf", "assets/assets/fonts/Lato_700Bold.ttf", "assets/assets/fonts/Lora_500Medium.ttf", "assets/assets/fonts/Lora_600SemiBold.ttf", "assets/assets/icon/icon.png", "assets/assets/icon/orbit.png", "assets/assets/icon/signal.png", "assets/assets/sounds/daystead_dawn.wav", "assets/assets/sounds/daystead_keys.wav", "assets/assets/sounds/daystead_melody.wav", "assets/FontManifest.json", "assets/fonts/fallback/Roboto-Regular.ttf", "assets/fonts/MaterialIcons-Regular.otf", "assets/NOTICES", "assets/shaders/ink_sparkle.frag", "assets/shaders/stretch_effect.frag", "canvaskit/canvaskit.js", "canvaskit/canvaskit.wasm", "drift_worker.js", "flutter.js", "flutter_bootstrap.js", "icons/remi-180.png", "icons/remi-192.png", "icons/remi-512.png", "index.html", "main.dart.js", "manifest.json", "offline.js", "privacy.html", "remi-alarm.js", "remi-install.js", "remi-lock.js", "remi-push.js", "sqlite3.wasm", "version.json"];

const CACHE_PREFIX = 'remi-offline-';
const CACHE = CACHE_PREFIX + BUILD_REVISION;
const appFiles = new Set(APP_FILES.map((path) => new URL(path, self.registration.scope).href));
const home = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', (event) => {
  // A new build takes control after the previous build's windows close.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(
    [...appFiles].map((url) => new Request(url, { cache: 'reload' }))
  )));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Sent by offline.js while the page starts.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'remi-update') return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (windows.filter((client) => client.url.startsWith(self.registration.scope)).length <= 1) await self.skipWaiting();
  })());
});

// Closed-app reminders sent by the REMI reminder server (server/remi-push).
self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = { body: event.data ? event.data.text() : '' };
  }
  // iOS requires every push to show a notification.
  event.waitUntil(self.registration.showNotification(message.title || 'REMI', {
    body: message.body || '',
    tag: message.tag || undefined,
    icon: new URL('icons/remi-192.png', self.registration.scope).href,
    badge: new URL('icons/remi-192.png', self.registration.scope).href,
    data: { target: message.data || '' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.target || '';
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope)) {
        client.postMessage({ type: 'remi-open', target });
        return client.focus();
      }
    }
    const url = new URL('./', self.registration.scope);
    if (target) url.searchParams.set('remi_n', target);
    return self.clients.openWindow(url.href);
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const path = new URL(request.url);
  path.search = '';
  path.hash = '';
  const isAppNavigation = request.mode === 'navigate' &&
    (path.href === self.registration.scope || path.href === home);
  if (!isAppNavigation && !appFiles.has(path.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(isAppNavigation ? home : path.href);
    return saved ?? fetch(request);
  })());
});
