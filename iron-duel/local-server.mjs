import http from 'node:http';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {RoomSession,ROOM_RE} from './src/room.mjs';
import {DirectorySession} from './src/directory.mjs';
const require=createRequire(import.meta.url), websocket=require('websocket-driver');
const rooms=new Map();
const directory=new DirectorySession(async meta=>{
 const room=new RoomSession(meta,{onClosed:()=>rooms.delete(meta.code)});
 rooms.set(meta.code,room);
});
const page=await fs.readFile(new URL('./public/index.html',import.meta.url));
const pwaTypes=new Map([
 ['/photo-pose-cutout.mjs','application/javascript; charset=utf-8'], ['/photo-pose.mjs','application/javascript; charset=utf-8'], ['/photo-pose-mapping.mjs','application/javascript; charset=utf-8'],
 ...Array.from({length:9},(_,i)=>['/art/v2/stock-'+i+'.webp','image/webp']),
 ['/manifest.webmanifest','application/manifest+json; charset=utf-8'], ['/pwa.js','application/javascript; charset=utf-8'],
 ['/art/v1/arena.webp','image/webp'],
 ['/sw.js','application/javascript; charset=utf-8'], ['/icons/icon-192.png','image/png'], ['/icons/icon-512.png','image/png']
]);
const pwaFiles=new Map(await Promise.all(Array.from(pwaTypes,async ([path,type])=>
 [path,{type,body:await fs.readFile(new URL('./public'+path,import.meta.url))}]
)));
const json=(res,s,d)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(d));};
const renderOrigin=process.env.RENDER_EXTERNAL_URL?new URL(process.env.RENDER_EXTERNAL_URL).origin:null;
const validOrigin=req=>!req.headers.origin||req.headers.origin===(renderOrigin||'http://'+req.headers.host);
const kinds={'/api/rooms':'create','/api/match':'match','/api/match/cancel':'cancel'};
const server=http.createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/art/v1/fighters.webp'){res.writeHead(410,{'Cache-Control':'no-store'});res.end();return;}
 if(req.method==='GET'&&path==='/healthz')return json(res,200,{ok:true});
 if(kinds[path]&&req.method==='POST'){
  if(!validOrigin(req))return json(res,403,{error:'Origin forbidden'});
  try{let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1024)return json(res,413,{error:'Too large'});}const data=JSON.parse(raw||'{}');const result=await directory.execute(kinds[path],data,req.socket.remoteAddress);json(res,result.status,result.body);}catch{json(res,400,{error:'Bad request'});}return;
 }
 if(req.method==='GET'&&/^\/vendor\/pose-v1\/(?:vision_bundle\.mjs|pose_landmarker_lite\.task|selfie_segmenter\.tflite|wasm\/vision_wasm_(?:nosimd_)?internal\.(?:js|wasm))$/.test(path)){
  let bytes;try{bytes=await fs.readFile(new URL('./public'+path,import.meta.url));}
  catch{return json(res,404,{error:'Local pose assets not installed'});}
  const type=path.endsWith('.wasm')?'application/wasm':/\.(?:task|tflite)$/.test(path)?'application/octet-stream':'application/javascript; charset=utf-8';
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'public, max-age=31536000, immutable'});res.end(bytes);return;
 }
 if(req.method==='GET'&&pwaFiles.has(path)){const {type,body}=pwaFiles.get(path);res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'});res.end(body);return;}
 if(req.method==='GET'&&(path==='/'||path==='/index.html')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(page);return;}
 json(res,404,{error:'Not found'});
});
server.on('upgrade',(req,socket,head)=>{
 const path=new URL(req.url,'http://localhost').pathname,code=path.split('/').pop();
 if(!validOrigin(req)||!path.startsWith('/ws/room/')||!ROOM_RE.test(code)||!rooms.has(code)||!websocket.isWebSocket(req)){socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');return;}
 const room=rooms.get(code),driver=websocket.http(req,{maxLength:760000});
 const ws={send:s=>driver.text(s),close:(code,reason)=>driver.close(reason,code)};
 driver.io.pipe(socket).pipe(driver.io);
 driver.on('message',e=>room.message(ws,e.data));
 driver.on('close',()=>room.disconnect(ws));
 driver.on('error',()=>room.disconnect(ws));
 socket.on('error',()=>room.disconnect(ws));socket.on('close',()=>room.disconnect(ws));
 driver.on('open',()=>room.connect(ws));driver.start();if(head.length)driver.io.write(head);
});
setInterval(()=>{for(const r of rooms.values())if(r.meta.expires<Date.now())r.close();},30000).unref();
const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT)||8787;
server.listen(port,host,()=>console.log('IRON DUEL: http://'+host+':'+port));
