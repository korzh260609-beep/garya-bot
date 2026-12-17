'use strict';
if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) {
  const worker=navigator.serviceWorker;
  const wasControlled=!!worker.controller;
  if(wasControlled)worker.addEventListener('controllerchange',()=>{
    const ready=document.querySelector('#start')?.textContent.trim()==='НАЧАТЬ БОЙ';
    if(ready&&document.querySelector('#avatarEditor')?.hidden&&document.querySelector('#netPanel')?.hidden)location.reload();
  },{once:true});
  // This script is deferred. Do not wait for artwork or models to load.
  worker.register('./sw.js?v=01210',{updateViaCache:'none'})
    .then(registration=>{
      const update=()=>registration.update().catch(()=>{ /* The cached game still works offline. */ });
      if(wasControlled&&navigator.onLine)void update();
      window.addEventListener('online',update);
    })
    .catch(error=>console.warn('IRON DUEL: offline setup failed',error));
}
