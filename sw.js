/* Service worker: офлайн-оболочка приложения.
 * API Пермэнергосбыта и почтовые ссылки не кэшируем — только сеть.
 * Ассеты локального OCR с CDN кэшируем надолго в отдельном кэше.
 */

const VERSION = 'counter-v42';
const APP_CACHE = `${VERSION}-app`;
const OCR_CACHE = 'counter-ocr-v1';
const OCR_CDN_HOSTS = new Set(['cdn.jsdelivr.net', 'tessdata.projectnaptha.com']);

const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './lib/state.js',
  './lib/permenergosbyt.js',
  './lib/email.js',
  './lib/ocr.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.svg',
];

self.addEventListener('install', (event) => {
  const requests = APP_SHELL.map((path) => new Request(new URL(path, self.location.href), { cache: 'reload' }));
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(requests))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== APP_CACHE && key !== OCR_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(APP_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached || caches.match('./index.html') || caches.match('./');
        })
    );
    return;
  }

  if (OCR_CDN_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && (response.ok || response.type === 'opaque')) {
            const copy = response.clone();
            caches.open(OCR_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      })
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(APP_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      })
    );
    return;
  }

  // Cross-origin запросы (включая lk.permenergosbyt.ru) — только сеть.
});
