/**
 * SERVICE WORKER - PULSECHAT PWA V2.3
 * Écrase automatiquement les anciens caches et sert toujours la dernière version en ligne
 * tout en conservant le mode hors-ligne.
 */

const CACHE_NAME = 'pulsechat-v6.25-adaptive-video-quality';
const STATIC_ASSETS = [
  './',
  './index.html',
  './login.html',
  './register.html',
  './css/style.css',
  './css/statuses-design.css',
  './css/settings.css',
  './css/pulse-emoji.css',
  './css/video-studio.css',
  './js/themes.js',
  './js/supabase-config.js',
  './js/presence.js',
  './js/profile.js',
  './js/users.js',
  './js/conversations.js',
  './js/group-chat.js',
  './js/messages.js',
  './js/offline.js',
  './js/notifications.js',
  './js/classic-emojis.js',
  './js/pulse-emoji.js',
  './js/calls.js',
  './js/safety.js',
  './js/settings.js',
  './js/conversation-preferences.js',
  './js/push-config.js',
  './js/media.js',
  './js/statuses-pages.js',
  './js/whatsapp-pro.js',
  './js/app.js',
  './js/video-studio.js',
  './assets/icons/logo.svg',
  './manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        STATIC_ASSETS.map((asset) =>
          fetch(new Request(asset, { cache: 'reload' }))
            .then((res) => {
              if (res && res.ok) {
                return cache.put(asset, res);
              }
            })
            .catch(() => {})
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.hostname.includes('supabase.co') || url.origin !== self.location.origin) return;

  // Réponse du cache immédiatement, avec actualisation réseau en arrière-plan.
  event.respondWith((async () => {
    const cached = await caches.match(event.request, { ignoreSearch: true });
    const refresh = fetch(event.request).then((response) => {
      if (response && response.status === 200) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => null);

    if (cached) {
      event.waitUntil(refresh.then(() => undefined));
      return cached;
    }
    return (await refresh) || caches.match('./index.html');
  })());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (_) {
    payload = { body: event.data ? event.data.text() : 'Vous avez reçu un nouveau message.' };
  }
  event.waitUntil(self.registration.showNotification(
    String(payload.title || 'PulseChat').slice(0, 80),
    {
      body: String(payload.body || 'Vous avez reçu un nouveau message.').slice(0, 180),
      icon: './assets/icons/logo.svg',
      badge: './assets/icons/logo.svg',
      tag: payload.tag || 'pulsechat-message',
      renotify: true,
      vibrate: [120, 60, 120],
      data: { url: payload.url || './', conversationId: payload.conversationId || null }
    }
  ));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin)) {
        await client.focus();
        if (event.notification.data?.conversationId) {
          client.postMessage({ type: 'PULSECHAT_OPEN_CONVERSATION', conversationId: event.notification.data.conversationId });
        }
        return;
      }
    }
    await self.clients.openWindow(event.notification.data?.url || './');
  })());
});
