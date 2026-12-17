'use strict';
const CACHE_PREFIX = 'iron-duel-shell-';
const CACHE = CACHE_PREFIX + '0.12.8';
const POSE_CACHE = CACHE_PREFIX + '0.12.0-pose';
const SHELL = new URL('./', self.registration.scope).href;
const ROOT = new URL(SHELL);
const urls=paths=>paths.map(path=>new URL(path,SHELL).href);
const CORE = [SHELL,...urls(['manifest.webmanifest','pwa.js','icons/icon-192.png','icons/icon-512.png'])];
const ART = urls(['art/v1/arena.webp',...Array.from({length:9},(_,i)=>'art/v2/stock-'+i+'.webp')]);
const EDITOR = urls(['photo-pose.mjs?v=0123b','photo-pose-mapping.mjs','photo-pose-cutout.mjs?v=0123b']);
const staticFiles = new Set([...CORE.slice(1),...ART,...EDITOR]);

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
      key.startsWith(CACHE_PREFIX)&&key!==CACHE&&key!==POSE_CACHE);
    // Retain stock sprite sheets and the exact versioned editor across updates.
    for(const key of old.reverse()){
      const previous=await caches.open(key);
      await Promise.all([...ART,...EDITOR].map(async url=>{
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
      fetch(request,{signal:controller.signal}),
      new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('network deadline'));},ms);})
    ]);
  }finally{clearTimeout(timer);}
}
function offlinePage(){
 const html='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IRON DUEL</title><body style="font:18px system-ui;background:#100e15;color:#f5e6c8;margin:2rem"><h1>IRON DUEL</h1><p>Не удалось загрузить игру. Проверь интернет и попробуй снова.</p><a style="color:#ffc46b" href="./?fresh=1">Открыть игру заново</a></body></html>';
 return new Response(html,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
async function navigation(request,url){
 let saved;
 try{saved=await (await caches.open(CACHE)).match(SHELL);}catch{}
 // A launch from the home screen must not wait for a stalled connection.
 // Explicit version/recovery links can still request a fresh copy online.
 if(saved&&!url.searchParams.has('v')&&!url.searchParams.has('fresh'))return saved;
 try{
   const res=await withDeadline(request,saved?2500:8000);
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
   event.respondWith(navigation(request,url));
 }else if(staticFiles.has(url.href)){
   event.respondWith(cachedAsset(request,CACHE));
 }else if(url.pathname.startsWith(ROOT.pathname+'vendor/pose-v1/')&&!url.search){
   event.respondWith(cachedAsset(request,POSE_CACHE));
 }
});
