'use strict';
const CACHE_PREFIX = 'iron-duel-shell-';
const CACHE = CACHE_PREFIX + '0.12.16';
const CUTOUT_CACHE='iron-duel-person-cutout-v1';
const SHELL = new URL('./', self.registration.scope).href;
const ROOT = new URL(SHELL);
const urls=paths=>paths.map(path=>new URL(path,SHELL).href);
const CORE = [SHELL,...urls(['pwa.js?v=01216','photo-frames.mjs?v=01216','one-photo.mjs?v=01216'])];
const OPTIONAL = urls(['manifest.webmanifest','icons/icon-192.png','icons/icon-512.png']);
const ART = urls(['art/v1/arena.webp',...Array.from({length:9},(_,i)=>'art/v2/stock-'+i+'.webp')]);
const staticFiles = new Set([...CORE.slice(1),...OPTIONAL,...ART]);

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    // Only the files required to display the game must load before activation.
    await cache.addAll(CORE.map(url=>new Request(url,{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE), old=(await caches.keys()).filter(key=>
      key.startsWith(CACHE_PREFIX)&&key!==CACHE);
    // Retain already loaded decorative assets across updates.
    for(const key of old.reverse()){
      const previous=await caches.open(key);
      await Promise.all([...OPTIONAL,...ART].map(async url=>{
        try{if(!await cache.match(url)){const saved=await previous.match(url);if(saved)await cache.put(url,saved);}}
        catch{ /* Storage is optional; the main menu still starts. */ }
      }));
      await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
async function withDeadline(request,ms){
  const controller=new AbortController();let timer;
  try{
    return await Promise.race([
      fetch(request,{signal:controller.signal,cache:'no-store'}),
      new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('network deadline'));},ms);})
    ]);
  }finally{clearTimeout(timer);}
}
function offlinePage(){
 const html='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IRON DUEL</title><body style="font:18px system-ui;background:#100e15;color:#f5e6c8;margin:2rem"><h1>IRON DUEL</h1><p>Не удалось загрузить игру. Проверь интернет и попробуй снова.</p><a style="color:#ffc46b" href="./?fresh=1">Открыть игру заново</a></body></html>';
 return new Response(html,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
async function navigation(request){
 let saved;
 try{saved=await (await caches.open(CACHE)).match(SHELL);}catch{}
 // Both the installed icon and ordinary tabs ask the origin first. When a
 // working connection cannot be established, use the last installed shell.
 if(saved&&self.navigator?.onLine===false)return saved;
 try{
   const forceLive=new URL(request.url).searchParams.has('fresh');
   const res=await withDeadline(request,forceLive?15000:saved?2500:8000);
   return res.ok?res:(saved||offlinePage());
 }catch{return saved||offlinePage();}
}
async function cachedAsset(request,cacheName){
 let cache;
 try{cache=await caches.open(cacheName);const saved=await cache.match(request);if(saved)return saved;}catch{}
 const res=await fetch(request);
 if(cache&&res.ok){try{await cache.put(request,res.clone());}catch{}}
 return res;
}
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET')return;
 const url=new URL(request.url);
 if(url.origin!==ROOT.origin)return;
 if(url.pathname===ROOT.pathname+'art/v1/fighters.webp'){
   event.respondWith(new Response(null,{status:410,headers:{'Cache-Control':'no-store'}}));
 }else if(request.mode==='navigate'&&(url.pathname===ROOT.pathname||url.pathname===ROOT.pathname+'index.html')){
   event.respondWith(navigation(request));
 }else if(url.pathname.startsWith(ROOT.pathname+'vendor/cutout-v1/')||url.pathname===ROOT.pathname+'person-mask.mjs'){
   event.respondWith(cachedAsset(request,CUTOUT_CACHE));
 }else if(staticFiles.has(url.href)){
   event.respondWith(cachedAsset(request,CACHE));
 }
});
