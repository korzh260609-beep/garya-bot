'use strict';
if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol)) {
  const current='0.12.24', worker=navigator.serviceWorker, wasControlled=!!worker.controller;
  const control=document.getElementById('updateGame'), status=document.getElementById('updateStatus');
  let checking=false,lastCheck=-Infinity,next=null,reloadPending=false,attempted=false;
  function menuReady(){
    const start=document.getElementById('start');
    return document.visibilityState!=='hidden'&&start&&!start.disabled&&
      ['НАЧАТЬ БОЙ','НОВЫЙ МАТЧ'].includes(start.textContent.trim())&&
      ['avatarEditor','guide','netPanel'].every(id=>document.getElementById(id)?.hidden!==false);
  }
  function applyIfReady(manual=false){
    if(!next)return;
    if(!menuReady()){status.textContent='Версия '+next+' готова. Обновлю в меню после боя или редактирования.';return;}
    if(attempted)return;
    try{
      const prior=Number(sessionStorage.getItem('iron-duel-update-'+next)||0);
      if(!manual&&Date.now()-prior<45000){
        status.textContent='Доступна '+next+'. Нажми «Проверить обновление», чтобы повторить.';
        return;
      }
      sessionStorage.setItem('iron-duel-update-'+next,String(Date.now()));
    }catch{ /* The URL also guards against a reload loop with storage disabled. */ }
    const u=new URL(location.href);
    if(!manual&&u.searchParams.get('v')===next&&u.searchParams.has('fresh')){
      status.textContent='Не удалось открыть '+next+'. Нажми «Проверить обновление», чтобы повторить.';
      return;
    }
    u.searchParams.set('v',next);u.searchParams.set('fresh',String(Date.now()));
    attempted=true;status.textContent='Открываю версию '+next+'…';
    location.replace(u.href);
  }
  function atMenu(){
    if(next){applyIfReady();return;}
    if(reloadPending&&menuReady()&&!new URL(location.href).searchParams.has('fresh'))location.reload();
  }
  worker.addEventListener('controllerchange',()=>{
    if(wasControlled){reloadPending=true;atMenu();}
  });
  function newer(version){
    if(typeof version!=='string'||!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version))return false;
    const a=version.split('.').map(Number),b=current.split('.').map(Number);
    for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];
    return false;
  }
  async function check(manual=false){
    const now=performance.now();
    if(checking||document.visibilityState==='hidden'||(!manual&&(!navigator.onLine||now-lastCheck<6500)))return;
    checking=true;lastCheck=now;
    if(manual)status.textContent='Проверяю…';
    const signal=new AbortController(), timer=setTimeout(()=>signal.abort(),12000);
    try{
      const u=new URL('./release.json',location.href);u.searchParams.set('_',String(Date.now()));
      const r=await fetch(u,{cache:'no-store',signal:signal.signal});
      if(!r.ok)throw Error('release unavailable');
      const {version}=await r.json();
      if(newer(version)){next=version;applyIfReady(manual);}
      else if(manual)status.textContent='Уже установлена версия 0.8.1.';
    }catch{
      if(manual)status.textContent='Не удалось связаться с сайтом. Сохранённая копия не изменена.';
    }finally{checking=false;clearTimeout(timer);}
  }
  control?.addEventListener('click',()=>void check(true));
  function resumed(){atMenu();void check();}
  window.addEventListener('online',resumed);
  window.addEventListener('focus',resumed);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')resumed();});
  window.addEventListener('pageshow',resumed);
  setInterval(()=>void check(),25000);
  setInterval(()=>{if(next&&!attempted&&menuReady())applyIfReady();},1500);
  worker.register('./sw.js?v=01224',{updateViaCache:'none'})
    .catch(error=>console.warn('IRON DUEL: offline setup failed',error));
  void check();
}
