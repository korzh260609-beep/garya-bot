'use strict';
const CACHE_PREFIX = 'iron-duel-shell-';
const CACHE = CACHE_PREFIX + '0.12.5';
const POSE_CACHE = CACHE_PREFIX + '0.12.0-pose';
const SHELL = new URL('./', self.registration.scope).href;
const FILES = [SHELL, ...['manifest.webmanifest', 'pwa.js', 'photo-pose.mjs?v=0123b', 'photo-pose-mapping.mjs', 'photo-pose-cutout.mjs?v=0123b', 'icons/icon-192.png', 'icons/icon-512.png', 'art/v1/arena.webp', ...Array.from({length:9},(_,i)=>'art/v2/stock-'+i+'.webp')]
  .map(path => new URL(path, SHELL).href)];
const staticFiles = new Set(FILES.slice(1));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(url => new Request(url, {cache: new URL(url).pathname.includes('/art/') ? 'default' : 'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE && key !== POSE_CACHE) await caches.delete(key);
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
  if (url.pathname === root.pathname + 'art/v1/fighters.webp') {
    event.respondWith(new Response(null,{status:410,headers:{'Cache-Control':'no-store'}}));
  } else if (request.mode === 'navigate' && (url.pathname === root.pathname || url.pathname === root.pathname + 'index.html')) {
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
  } else if (url.pathname.startsWith(root.pathname + 'vendor/pose-v1/') && !url.search) {
    // These larger files are optional and are cached only when the photo editor requests them.
    event.respondWith((async () => {
      const cache = await caches.open(POSE_CACHE);
      const cached=await cache.match(request);
      if(cached)return cached;
      const response=await fetch(request);
      if(response.ok) {
        try { await cache.put(request,response.clone()); }
        catch { /* A full cache must not break photo editing. */ }
      }
      return response;
    })());
  }
});
