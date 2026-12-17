'use strict';
if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) {
  const worker=navigator.serviceWorker;
  const wasControlled=!!worker.controller;
  let reloadPending=false;
  const reloadAtMenu=()=>{
    if(!reloadPending||document.visibilityState==='hidden')return;
    if(document.querySelector('#start')?.textContent.trim()==='НАЧАТЬ БОЙ'&&
      ['avatarEditor','guide','netPanel'].every(id=>document.getElementById(id)?.hidden)&&
      !document.querySelector('#start')?.disabled)location.reload();
  };
  worker.addEventListener('controllerchange',()=>{
    if(wasControlled){reloadPending=true;reloadAtMenu();}
  });
  // Deferred: do not wait for artwork. Checking from an existing icon does not
  // interrupt a fight or editor, including on return from the background.
  worker.register('./sw.js?v=01213',{updateViaCache:'none'})
    .then(registration=>{
      let lastCheck=-Infinity;
      const update=()=>{
        const now=performance.now();
        if(!navigator.onLine||now-lastCheck<10000)return;
        lastCheck=now;
        registration.update().catch(()=>{ /* The cached game still works offline. */ });
      };
      if(wasControlled)update();
      window.addEventListener('online',update);
      document.addEventListener('visibilitychange',()=>{
        if(document.visibilityState==='visible'){reloadAtMenu();update();}
      });
      window.addEventListener('pageshow',event=>{if(event.persisted){reloadAtMenu();update();}});
    })
    .catch(error=>console.warn('IRON DUEL: offline setup failed',error));
}
