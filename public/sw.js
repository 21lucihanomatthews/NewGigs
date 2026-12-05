const CACHE_NAME = 'timegig-shell-v2';
const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

const recentDedupeKeys = new Set();

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
      .finally(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match('/').then((cached) => cached || caches.match(req)))
    );
    return;
  }

  if (PRECACHE_URLS.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    id: `push-${Date.now()}`,
    category: 'general',
    title: 'TimeGiG Update',
    body: 'You have a new activity update in TimeGiG.',
    url: '/',
    actionType: '',
    entityId: '',
    dedupeKey: '',
    createdAt: new Date().toISOString(),
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      try {
        const text = event.data.text();
        if (text) payload.body = text;
      } catch {
        // Use fallback payload
      }
    }
  }

  const dedupeTag = payload.dedupeKey || payload.id || `timegig-${Date.now()}`;
  if (recentDedupeKeys.has(dedupeTag)) {
    return;
  }
  recentDedupeKeys.add(dedupeTag);
  if (recentDedupeKeys.size > 100) {
    const first = recentDedupeKeys.values().next().value;
    if (first) recentDedupeKeys.delete(first);
  }

  const showPromise = self.registration.showNotification(payload.title || 'TimeGiG Update', {
    body: payload.body || '',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: dedupeTag,
    renotify: false,
    requireInteraction: false,
    vibrate: [160, 80, 160],
    data: {
      id: payload.id,
      category: payload.category,
      url: payload.url || '/',
      actionType: payload.actionType || '',
      entityId: payload.entityId || '',
      dedupeKey: payload.dedupeKey || dedupeTag,
      createdAt: payload.createdAt || new Date().toISOString(),
    },
  });

  const notifyClientsPromise = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((clientList) => {
      for (const client of clientList) {
        try {
          client.postMessage({
            type: 'TIMEGIG_PUSH_RECEIVED',
            payload,
          });
        } catch {
          // Ignore inactive client
        }
      }
    });

  event.waitUntil(Promise.all([showPromise, notifyClientsPromise]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = typeof data.url === 'string' && data.url ? data.url : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus().then((focused) => {
            try {
              (focused || client).postMessage({
                type: 'TIMEGIG_NOTIFICATION_CLICK',
                data,
              });
            } catch {
              // Ignore postMessage error
            }
            return focused;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          client.postMessage({ type: 'TIMEGIG_PUSH_SUB_CHANGED' });
        } catch {
          // Ignore
        }
      }
    })
  );
});
