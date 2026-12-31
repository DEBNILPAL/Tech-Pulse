/**
 * Tech Pulse Service Worker (Created by Debnil Pal)
 * - Caches app shell for fast offline-ready PWA installs on Phone & PC
 * - Receives 30-min background Web Push notifications even when app is closed
 * - Opens the exact newspaper / article URL when a notification is clicked
 */

const CACHE_NAME = 'tech-pulse-v3';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/assets/css/style.css',
  '/assets/css/colors/default.css',
  '/assets/css/newsroom.css',
  '/assets/js/app.js',
  '/assets/lib/bootstrap/dist/css/bootstrap.min.css',
  '/assets/lib/components-font-awesome/css/font-awesome.min.css',
  '/assets/images/favicons/android-icon-192x192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('/index.html')))
  );
});

self.addEventListener('push', (event) => {
  let data = {
    title: 'Tech Pulse · News Briefing',
    body: 'Fresh AI, Cyber, Quantum, Chips, Layoffs & Economy headlines are live.',
    url: '/',
    tag: 'tech-pulse-digest',
  };

  try {
    if (event.data) {
      data = { ...data, ...event.data.json() };
    }
  } catch {
    if (event.data) data.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/assets/images/favicons/android-icon-192x192.png',
      badge: '/assets/images/favicons/android-icon-96x96.png',
      tag: data.tag || 'tech-pulse-digest',
      renotify: true,
      timestamp: Date.now(),
      vibrate: [200, 100, 200],
      data: { url: data.url || '/' },
      actions: [
        { action: 'open', title: 'Read Story' },
        { action: 'app', title: 'Open App' },
      ],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.action === 'app'
    ? '/'
    : ((event.notification.data && event.notification.data.url) || '/');

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      if (/^https?:\/\//i.test(targetUrl) && !targetUrl.startsWith(self.location.origin)) {
        return clients.openWindow(targetUrl);
      }
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});

// Keep background push notifications alive if the browser rotates the push token
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    fetch('/api/push/vapid-key')
      .then((r) => r.json())
      .then((keyData) => {
        if (!keyData.publicKey) return null;
        const padding = '='.repeat((4 - (keyData.publicKey.length % 4)) % 4);
        const base64 = (keyData.publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
        const raw = atob(base64);
        const key = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) key[i] = raw.charCodeAt(i);
        return self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
      })
      .then((sub) => {
        if (!sub) return null;
        return fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: sub }),
        });
      })
      .catch(() => {})
  );
});
