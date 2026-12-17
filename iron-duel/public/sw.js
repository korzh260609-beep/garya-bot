'use strict';
const CACHE_PREFIX = 'iron-duel-shell-';
const CACHE = CACHE_PREFIX + '0.11.1';
const SHELL = new URL('./', self.registration.scope).href;
const FILES = [SHELL, ...['manifest.webmanifest', 'pwa.js', 'icons/icon-192.png', 'icons/icon-512.png', 'art/v1/arena.webp', 'art/v1/fighters.webp']
  .map(path => new URL(path, SHELL).href)];
const staticFiles = new Set(FILES.slice(1));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(url => new Request(url, {cache: new URL(url).pathname.includes('/art/v1/') ? 'default' : 'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const root = new URL(SHELL);
  if (url.origin !== root.origin) return;
  if (request.mode === 'navigate' && (url.pathname === root.pathname || url.pathname === root.pathname + 'index.html')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response.status < 500) return response;
        return (await cache.match(SHELL)) || response;
      } catch {
        return (await cache.match(SHELL)) || Response.error();
      }
    })());
  } else if (staticFiles.has(url.href)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});
