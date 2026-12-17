import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import vm from 'node:vm';

const origin = 'http://127.0.0.1:18790';
const base = origin + '/';
const server = spawn(process.execPath, ['local-server.mjs'], {
  cwd: new URL('../', import.meta.url),
  env: {...process.env, HOST:'127.0.0.1', PORT:'18790', RENDER_EXTERNAL_URL:''},
  stdio:['ignore','pipe','inherit']
});
try {
  await new Promise((resolve,reject)=>{
    server.stdout.once('data',resolve);
    server.once('error',reject);
    server.once('exit',code=>reject(new Error('server exited: '+code)));
  });
  const page = await fetch(base);
  assert.equal(page.headers.get('cache-control'),'no-store');
  const html = await page.text();
  assert.match(html, /IRON DUEL 0\.12\.16/);
  assert.ok(html.length < 150000);
  assert.match(html,/addEventListener\('load',scheduleBattleArt/);
  assert.doesNotMatch(html, /GARY|fighters\.webp/);
  assert.match(html, /VARG/);
  const removed=await fetch(base+'art/v1/fighters.webp');
  assert.equal(removed.status,410);
  assert.equal(removed.headers.get('cache-control'),'no-store');
  assert.match(html, /Архив бойца \(JSON\)/);
  // Loading a user's saved pack must not activate it in the main menu or first bout.
  assert.match(html, /const activeFighters=\[null,null\]/);
  assert.match(html, /const pack=!NET.active\?activeFighters\[f.i\]\?\.frames:null/);
  const restore=html.split('async function restoreLocalFighters(){')[1].split('function selectCurrentAvatar(){')[0];
  assert.match(restore, /avatarSlots\[slot\]=/);
  assert.doesNotMatch(restore, /activeFighters\[/);

  assert.match(html, /<option value="idle">Боевая стойка<\/option>/);
  assert.doesNotMatch(html, /avAutoPoints|createPhotoRig|photo-pose\.mjs|netShareAvatar/);
  assert.match(html,/Выбрать одно фото/);
  assert.match(html,/Фото прочитано/);
  assert.match(html,/avOneThumb/);
  assert.equal((await fetch(base+"person-mask.mjs?v=01216")).status,200);
  assert.match(html,/Собрать покадрово из нескольких фото/);
  assert.equal((await fetch(base+"one-photo.mjs?v=01216")).status,200);
  assert.match(html,/Импорт JSON \(не для фотографий\)/);
  assert.match(html,/input.type='file';/);
  assert.doesNotMatch(html,/input\.accept|accept="image\//);
  assert.match(html,/Кадр готов/);

  assert.equal((await fetch(base+"photo-frames.mjs?v=01216")).status,200);
  assert.match(html, /function netOwnProfile\(\)\{return \{name:NET.slot\?'KRYOS':'VARG',avatar:null\};\}/);
  assert.doesNotMatch(html, /data:image\/webp;base64,/);
  assert.match(html, /rel="manifest" href="\.\/manifest.webmanifest"/);
  assert.match(html, /<script defer src="\.\/pwa\.js\?v=01216"/);
  const rm = await fetch(base+'manifest.webmanifest');
  assert.equal(rm.status,200);
  assert.match(rm.headers.get('content-type'), /^application\/manifest\+json/);
  const manifest = await rm.json();
  assert.equal(manifest.display,'standalone');
  assert.equal(new URL(manifest.start_url,base).href,base);
  assert.equal('orientation' in manifest,false);
  for(const icon of manifest.icons) {
    const ri=await fetch(new URL(icon.src,base));
    assert.equal(ri.status,200);
    assert.equal(ri.headers.get('content-type'),'image/png');
    const b=Buffer.from(await ri.arrayBuffer());
    assert.deepEqual([b.readUInt32BE(16),b.readUInt32BE(20)],icon.sizes.split('x').map(Number));
  }

  const updater=await fetch(base+'update');
  assert.equal(updater.status,200);
  assert.equal(updater.headers.get('cache-control'),'no-store');
  const repair=await updater.text();
  assert.match(repair,/Обновление IRON DUEL/);
  assert.match(repair,/name="iron-duel-release" content="0\.12\.16"/);
  assert.match(repair,/navigator.serviceWorker.register/);
  assert.match(repair,/controller\?\.scriptURL===workerUrl.href/);
  assert.doesNotMatch(repair,/unregister\(|deleteDatabase\(|localStorage\.clear\(|caches\.delete\(/);
  const script=repair.match(/<script>([\s\S]+)<\/script>/)[1];
  assert.doesNotThrow(()=>new vm.Script(script));

  const swUrl=base+'sw.js';
  const rsw=await fetch(swUrl);
  assert.equal(rsw.status,200);
  assert.equal(rsw.headers.get('cache-control'),'no-cache');
  const source=await rsw.text();
  assert.equal(source,await readFile(new URL('../public/sw.js',import.meta.url),'utf8'));
  const listeners=new Map(), state=new Map([['iron-duel-shell-old',new Map()],['iron-duel-shell-0.12.0-pose',new Map()],['other-app',new Map()]]);
  const old=state.get('iron-duel-shell-old');
  old.set(base+'icons/icon-192.png',await fetch(base+'icons/icon-192.png'));
  old.set(base+'art/v2/stock-8.webp',await fetch(base+'art/v2/stock-8.webp'));
  let network=true, forcedStatus=0, slow=false, newer=false, fetched=0, claimed=false, tookOver=false;
  const get=async (request,opts)=>{
    if(!network)throw new TypeError('offline');
    fetched++;
    if(slow)return new Promise(()=>{});
    if(forcedStatus)return new Response('temporary error',{status:forcedStatus});
    if(newer){
      assert.equal(opts?.cache,'no-store');
      return new Response('<title>IRON DUEL next release</title>',{headers:{'Content-Type':'text/html'}});
    }
    return fetch(request instanceof Request ? request : request.url);
  };
  const urlOf=r=>typeof r==='string'?r:r.url;
  const caches={
    keys:async()=>[...state.keys()],
    delete:async key=>state.delete(key),
    open:async key=>{
      if(!state.has(key))state.set(key,new Map());
      const cache=state.get(key);
      return {
        async addAll(requests){
          const results=await Promise.all(requests.map(async r=>{
            assert.equal(r.cache,r.url.includes('/art/')?'default':'reload');
            assert.ok(!/art\/|icons\/|manifest\.webmanifest/.test(new URL(r.url).pathname),'decorative assets are not required at install');
            const response=await get(r);
            assert.equal(response.status,200);
            return [r.url,response];
          }));
          for(const [key,value] of results)cache.set(key,value);
        },
        async match(r){return cache.get(urlOf(r))?.clone();},
        async put(r,response){cache.set(urlOf(r),response);}
      };
    }
  };
  vm.runInNewContext(source,{
    self:{navigator:{get onLine(){return network;}},skipWaiting:async()=>{tookOver=true;},registration:{scope:base},clients:{claim:async()=>{claimed=true;}},addEventListener:(key,fn)=>listeners.set(key,fn)},
    caches,fetch:get,Request,Response,URL,AbortController,setTimeout,clearTimeout
  });
  const phase=async name=>{let pending;listeners.get(name)({waitUntil:p=>pending=p});await pending;};
  await phase('install');
  await phase('activate');
  assert.equal(claimed,true);
  assert.equal(tookOver,true);
  assert.equal(state.has('iron-duel-shell-old'),false);
  assert.equal(state.has('iron-duel-shell-0.12.0-pose'),false);
  assert.equal(state.has('other-app'),true);
  function swRequest(path,method='GET',mode='navigate'){
    let pending;
    const url = new URL(path,base).href;
    const request={url,method,mode};
    listeners.get('fetch')({request,respondWith:p=>pending=p});
    return pending;
  }
  assert.equal(swRequest('/release.json','GET','cors'),undefined);
  const published=await fetch(base+'release.json');
  assert.equal(published.headers.get('cache-control'),'no-store');
  assert.deepEqual(await published.json(),{version:'0.12.16'});
  assert.equal(swRequest('/api/rooms','POST','cors'),undefined);
  assert.equal(swRequest('/api/match','GET','cors'),undefined);
  assert.equal(swRequest('/ws/room/test','GET','cors'),undefined);
  assert.equal(swRequest('https://example.com/','GET','navigate'),undefined);
  const onlineCount=fetched;
  // Simulate a newer release on the origin while this worker's cache is older:
  // the normal icon, not just a special refresh URL, must show the release.
  newer=true;
  for(const p of ['/','/?room=example','/index.html']){
    assert.match(await (await swRequest(p)).text(),/IRON DUEL next release/);
  }
  assert.equal(fetched,onlineCount+3);
  newer=false;slow=true;
  const started=Date.now();
  assert.match(await (await swRequest('/')).text(),/IRON DUEL 0\.12\.16/);
  assert.ok(Date.now()-started<3300,'warm launch falls back on a bounded wait');
  slow=false;forcedStatus=503;
  assert.match(await (await swRequest('/?v=notyet')).text(),/IRON DUEL 0\.12\.16/);
  forcedStatus=0;
  assert.equal((await swRequest('/art/v1/arena.webp','GET','no-cors')).headers.get('content-type'),'image/webp');
  network=false;
  const count=fetched;
  for(const p of ['/','/index.html'])assert.match(await (await swRequest(p)).text(),/НАЧАТЬ БОЙ/);
  assert.equal((await swRequest('/icons/icon-192.png','GET','no-cors')).status,200);
  const gone=await swRequest('/art/v1/fighters.webp','GET','no-cors');
  assert.equal(gone.status,410);
  const stock=await swRequest('/art/v2/stock-8.webp','GET','no-cors');
  assert.equal(stock.headers.get('content-type'),'image/webp');
  const ra=await swRequest('/art/v1/arena.webp','GET','no-cors');
  assert.equal(ra.headers.get('content-type'),'image/webp');
  assert.equal(fetched,count);
  console.log('PASS: PWA manifest and icons, cache installation, offline game shell, backend requests unaffected.');
}finally{
  server.kill();
}
