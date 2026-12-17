import {DurableObject} from 'cloudflare:workers';
import release from '../public/release.json';
import {RoomSession,ROOM_RE} from './room.mjs';
import {DirectorySession,json} from './directory.mjs';
export class DuelRoom extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.session=null;this.meta=null;ctx.blockConcurrencyWhile(async()=>{this.meta=await ctx.storage.get('meta');});}
 async alarm(){this.session?.close('Время комнаты истекло.');this.meta=null;await this.ctx.storage.delete('meta');}
 async fetch(req){
  const u=new URL(req.url);
  if(u.pathname==='/init'&&req.method==='POST'){
   if(this.meta)return json({error:'already exists'},409);
   this.meta=await req.json();await this.ctx.storage.put('meta',this.meta);await this.ctx.storage.setAlarm(this.meta.expires);return json({ok:true});
  }
  if(!this.meta||this.meta.expires<Date.now())return json({error:'Комната не существует или истекла.'},404);
  if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'WebSocket required'},426);
  if(!this.session)this.session=new RoomSession(this.meta,{onClosed:()=>{
   this.meta=null;this.ctx.waitUntil(Promise.all([this.ctx.storage.delete('meta'),this.ctx.storage.deleteAlarm()]));
  }});
  const [client,server]=Object.values(new WebSocketPair());server.accept();
  const socket={send:s=>server.send(s),close:(code,reason)=>server.close(code,reason)};
  server.addEventListener('message',e=>this.session?.message(socket,e.data));
  server.addEventListener('close',()=>this.session?.disconnect(socket));
  server.addEventListener('error',()=>this.session?.disconnect(socket));
  this.session.connect(socket);
  return new Response(null,{status:101,webSocket:client});
 }
}
export class Directory extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.session=new DirectorySession(async meta=>{
  const stub=env.ROOMS.get(env.ROOMS.idFromName(meta.code));
  const result=await stub.fetch('https://internal/init',{method:'POST',body:JSON.stringify(meta)});
  if(!result.ok)throw Error('Room creation failed');
 });}
 async fetch(req){
  try{const data=await req.json();const r=await this.session.execute(data.kind,data.data,data.ip);return json(r.body,r.status);}
  catch{return json({error:'Не удалось создать комнату. Повтори позже.'},503);}
 }
}
export default {async fetch(req,env){
 const u=new URL(req.url),path=u.pathname;
 if(path==='/release.json'&&req.method==='GET')return json(release);
 if((path==='/update'||path==='/update.html')&&req.method==='GET'){
  const page=await env.ASSETS.fetch(req);
  if(!page.ok)return page;
  const html=(await page.text()).replace('__IRON_DUEL_RELEASE__',release.version);
  return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
 }
 if(path==='/art/v1/fighters.webp')return new Response(null,{status:410,headers:{'Cache-Control':'no-store'}});
 if(path.startsWith('/api/')||path.startsWith('/ws/')){
  if(req.headers.get('Origin')!==u.origin)return json({error:'Недопустимый источник.'},403);
 }
 const kinds={'/api/rooms':'create','/api/match':'match','/api/match/cancel':'cancel'};
 if(kinds[path]){
  if(req.method!=='POST')return json({error:'Method not allowed'},405);
  let data;try{const raw=await req.text();if(raw.length>1024)return json({error:'Request too large'},413);data=JSON.parse(raw||'{}');if(!data||typeof data!=='object')throw Error();}catch{return json({error:'Неверный запрос.'},400);}
  return env.DIRECTORY.get(env.DIRECTORY.idFromName('global')).fetch('https://internal/request',{method:'POST',body:JSON.stringify({kind:kinds[path],data,ip:req.headers.get('CF-Connecting-IP')||'unknown'})});
 }
 if(path.startsWith('/ws/room/')){
  const code=path.split('/').pop();if(!ROOM_RE.test(code))return json({error:'Неверная ссылка.'},404);
  return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
 }
 if(path.startsWith('/api/')||path.startsWith('/ws/'))return json({error:'Not found'},404);
 return env.ASSETS.fetch(req);
}};
