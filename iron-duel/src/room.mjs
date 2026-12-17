import {createBattle,TICK_MS,ATTACK_KEYS} from './engine.mjs';
export const ROOM_RE=/^[a-f0-9]{24}$/;
export const KEY_RE=/^[a-f0-9]{32}$/;
export const MAX_AVATAR_CHARS=750000;
export const MAX_MESSAGE_CHARS=MAX_AVATAR_CHARS+3000;
export const JOINTS=['ls','rs','le','re','lw','rw','lh','rh','lk','rk','la','ra','lt','rt'];
export const randomKey=()=>crypto.randomUUID().replaceAll('-','');
const defaultName=i=>i?'KRYOS':'VARG';
const defaultProfile=i=>({name:defaultName(i),avatar:null});
const now=()=>Date.now();
function safeName(value,fallback){
 return typeof value==='string'?(value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,20)||fallback):fallback;
}
export function validateProfile(v,slot){
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Неверные данные бойца.');
 const name=safeName(v.name,defaultName(slot));
 if(v.avatar==null)return {name,avatar:null};
 const a=v.avatar;
 if(typeof a!=='object'||typeof a.image!=='string'||a.image.length>MAX_AVATAR_CHARS||
 !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(a.image))throw Error('Аватар должен быть PNG допустимого размера.');
 let header;try{header=atob(a.image.slice(22,70));}catch{throw Error('Неверный PNG.');}
 if(header.length<24||header.charCodeAt(0)!==137||header.slice(1,4)!=='PNG'||header.slice(12,16)!=='IHDR')throw Error('Неверный PNG.');
 const int=(k)=>((header.charCodeAt(k)*16777216)+(header.charCodeAt(k+1)<<16)+(header.charCodeAt(k+2)<<8)+header.charCodeAt(k+3));
 const w=int(16),h=int(20);
 if(w<25||h<60||w>512||h>512)throw Error('Размер изображения аватара не поддерживается.');
 const points={};
 if(!a.points||typeof a.points!=='object')throw Error('Нет точек суставов.');
 for(const k of JOINTS){
  const p=a.points[k];if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>=w||p.y>=h)throw Error('Точки суставов вне изображения.');
  points[k]={x:Math.round(p.x*100)/100,y:Math.round(p.y*100)/100};
 }
 return {name,avatar:{image:a.image,points,width:w,height:h}};
}
function seat(i,key){
 return {i,key:key||null,socket:null,profile:defaultProfile(i),rev:0,ready:false,loadedRev:-1,
  disconnectedAt:0,lastInput:0,lastSeq:-1,rateAt:0,msgs:0,actions:0,readyAt:0};
}
// Transport-neutral room: used by Cloudflare Durable Objects and the local test server.
export class RoomSession {
 constructor(meta,{onClosed=()=>{},clock=now,schedule=setTimeout,cancel=clearTimeout}={}){
  this.meta=meta;this.clock=clock;this.schedule=schedule;this.cancel=cancel;this.onClosed=onClosed;
  this.slots=[seat(0,meta.hostKey),seat(1,meta.guestKey)];
  this.connections=new Map();this.phase='lobby';this.battle=null;this.timer=null;
  this.lastActivity=this.clock();this.until=0;this.lastStep=0;this.acc=0;this.lastSnapshot=0;
  this.closed=false;this.matchStarted=0;
 }
 send(ws,obj){if(!ws)return;try{ws.send(JSON.stringify(obj));}catch{this.disconnect(ws);}}
 broadcast(obj){for(const s of this.slots)if(s.socket)this.send(s.socket,obj);}
 err(ws,message){this.send(ws,{t:'error',message});}
 roster(){
  return {t:'roster',phase:this.phase,players:this.slots.map(s=>({name:s.profile.name,connected:!!s.socket,ready:s.ready,custom:!!s.profile.avatar})),until:this.until};
 }
 profileTo(ws,s){this.send(ws,{t:'profile',slot:s.i,rev:s.rev,profile:s.profile});}
 sendState(ws){if(this.battle)this.send(ws,{t:'state',phase:this.phase,state:this.battle.snapshot()});}
 connected(){return this.slots.every(s=>!!s.socket);}
 connect(ws){
  if(this.closed||this.clock()>this.meta.expires){try{ws.close(4004,'Room expired')}catch{};return false;}
  if(this.connections.size>=4){try{ws.close(4003,'Room full')}catch{};return false;}
  this.connections.set(ws,{seat:null,deadline:this.clock()+6000});this.ensurePump();
  return true;
 }
 hello(ws,msg){
  const c=this.connections.get(ws);if(!c||c.seat!==null)return;
  const key=typeof msg.key==='string'&&KEY_RE.test(msg.key)?msg.key:null;
  let s=key?this.slots.find(a=>a.key===key):null;
  if(!s&&!key&&!this.meta.guestKey&&!this.slots[1].key){s=this.slots[1];s.key=randomKey();}
  if(!s||s.socket){this.err(ws,'Комната занята или ссылка больше не действительна.');try{ws.close(4003,'Seat unavailable')}catch{};this.connections.delete(ws);return;}
  c.seat=s.i;s.socket=ws;s.disconnectedAt=0;s.lastInput=this.clock();s.lastSeq=-1;s.loadedRev=-1;s.rateAt=this.clock();s.msgs=s.actions=0;
  this.lastActivity=this.clock();
  this.send(ws,{t:'welcome',version:1,room:this.meta.code,slot:s.i,key:s.key,phase:this.phase,until:this.until});
  this.profileTo(ws,this.slots[1-s.i]);this.send(ws,this.roster());this.sendState(ws);
  this.broadcast(this.roster());
  if(this.phase==='paused'&&this.connected()&&this.battle){
   this.phase='fight';this.until=0;this.lastStep=this.clock();this.acc=0;this.broadcast({t:'phase',phase:'fight'});this.broadcast(this.roster());
  }
 }
 message(ws,raw){
  const c=this.connections.get(ws);if(!c)return;
  if(typeof raw!=='string'||raw.length>MAX_MESSAGE_CHARS){this.err(ws,'Слишком большой или неверный пакет.');try{ws.close(4009,'Message limit')}catch{};this.disconnect(ws);return;}
  let msg;try{msg=JSON.parse(raw);}catch{return;}
  if(!msg||typeof msg!=='object'||Array.isArray(msg))return;
  if(c.seat===null){if(msg.t==='hello'&&raw.length<1000)this.hello(ws,msg);return;}
  const s=this.slots[c.seat],other=this.slots[1-s.i];if(s.socket!==ws)return;
  const time=this.clock();
  if(time-s.rateAt>=1000){s.rateAt=time;s.msgs=0;s.actions=0;}
  if(++s.msgs>100){try{ws.close(4008,'Rate limit')}catch{};this.disconnect(ws);return;}
  switch(msg.t){
   case 'ping': if(raw.length<256)this.send(ws,{t:'pong',id:typeof msg.id==='number'?msg.id:0});break;
   case 'ready': {
    if(!['lobby','finished'].includes(this.phase))return;
    if(s.readyAt&&time-s.readyAt<1000){this.err(ws,'Подожди секунду и снова нажми «Готов».');return;}
    try{s.profile=validateProfile(msg.profile,s.i);}catch(e){this.err(ws,e.message);return;}
    s.readyAt=time;s.ready=true;s.rev++;other.loadedRev=-1;this.lastActivity=time;
    this.profileTo(other.socket,s);this.broadcast(this.roster());this.checkStart();break;
   }
   case 'unready': {
    if(!['lobby','finished','countdown'].includes(this.phase))return;
    s.ready=false;this.lastActivity=time;
    if(this.phase==='countdown'){this.phase='lobby';this.until=0;this.broadcast({t:'phase',phase:'lobby'});}
    this.broadcast(this.roster());break;
   }
   case 'loaded': {
    if(msg.slot!==other.i||msg.rev!==other.rev)return;
    if(msg.ok!==true){
     if(['lobby','finished','countdown'].includes(this.phase)){
      other.ready=false;s.ready=false;this.phase='lobby';this.until=0;
      this.broadcast({t:'error',message:'Аватар не удалось открыть у соперника. Попробуйте обычного бойца или другое фото.'});
      this.broadcast(this.roster());
     }
     return;
    }
    s.loadedRev=other.rev;this.checkStart();break;
   }
   case 'input': {
    if(this.phase!=='fight'||!this.battle||raw.length>1000)return;
    if(!Number.isSafeInteger(msg.seq)||msg.seq<=s.lastSeq||!Number.isInteger(msg.mask)||msg.mask<0||msg.mask>31||!Array.isArray(msg.actions)||msg.actions.length>3)return;
    const actions=[];for(const a of msg.actions)if(a&&ATTACK_KEYS.has(a.key)&&Number.isInteger(a.mask)&&a.mask>=0&&a.mask<=31)actions.push({key:a.key,mask:a.mask});
    if(s.actions+actions.length>15){actions.length=0;}else s.actions+=actions.length;
    s.lastSeq=msg.seq;s.lastInput=time;this.battle.input(s.i,msg.mask,actions);break;
   }
   case 'leave': this.leave(s);break;
  }
 }
 checkStart(){
  if(!['lobby','finished'].includes(this.phase)||!this.connected()||!this.slots.every(s=>s.ready&&s.loadedRev===this.slots[1-s.i].rev))return;
  this.phase='countdown';this.until=this.clock()+3000;this.lastActivity=this.clock();
  this.broadcast({t:'phase',phase:'countdown',until:this.until});this.broadcast(this.roster());this.ensurePump();
 }
 startMatch(){
  this.battle=createBattle();this.phase='fight';this.until=0;this.matchStarted=this.clock();this.lastStep=this.clock();this.acc=0;this.lastSnapshot=0;
  for(const s of this.slots){s.lastInput=this.clock();s.lastSeq=-1;}
  this.broadcast({t:'phase',phase:'fight'});this.broadcast(this.roster());this.broadcast({t:'state',phase:'fight',state:this.battle.snapshot()});
 }
 finishMatch(){
  this.phase='finished';this.until=0;this.lastActivity=this.clock();
  for(const s of this.slots)s.ready=false;
  this.broadcast({t:'phase',phase:'finished'});this.broadcast(this.roster());
 }
 disconnect(ws){
  const c=this.connections.get(ws);if(!c)return;this.connections.delete(ws);
  if(c.seat===null){this.ensurePump();return;}
  const s=this.slots[c.seat];if(s.socket!==ws)return;
  s.socket=null;s.disconnectedAt=this.clock();s.ready=false;this.battle?.clearInput(s.i);
  if(this.phase==='fight'){
    this.phase='paused';this.battle?.clearInput(1-s.i);
    this.until=this.clock()+20000;this.broadcast({t:'phase',phase:'paused',until:this.until});
  }else if(this.phase==='countdown'){
    this.phase='lobby';this.until=0;for(const a of this.slots)a.ready=false;this.broadcast({t:'phase',phase:'lobby'});
  }
  this.lastActivity=this.clock();this.broadcast(this.roster());this.ensurePump();
 }
 leave(s){
  const ws=s.socket;if(ws){this.connections.delete(ws);s.socket=null;try{ws.close(1000,'Left room')}catch{};}
  if(s.i===0||this.meta.guestKey||['fight','paused','countdown','finished'].includes(this.phase)){
   this.close('Соперник вышел из комнаты.');
  }else{this.slots[1]=seat(1,null);this.slots[0].ready=false;this.slots[0].loadedRev=-1;this.lastActivity=this.clock();this.profileTo(this.slots[0].socket,this.slots[1]);this.broadcast(this.roster());}
 }
 close(message='Комната закрыта.'){
  if(this.closed)return;this.closed=true;this.phase='closed';
  if(this.timer!==null){this.cancel(this.timer);this.timer=null;}
  for(const ws of [...this.connections.keys()]){this.send(ws,{t:'closed',message});try{ws.close(1000,'Room closed')}catch{};}
  this.connections.clear();this.slots=[seat(0,null),seat(1,null)];this.battle=null;
  try{this.onClosed()}catch{}
 }
 ensurePump(){
  if(this.closed||this.timer!==null)return;
  const delay=this.phase==='fight'?16:250;
  this.timer=this.schedule(()=>{this.timer=null;this.pump();},delay);
 }
 pump(){
  if(this.closed)return;
  const time=this.clock();
  if(time>this.meta.expires){this.close('Время комнаты истекло. Создайте новую.');return;}
  for(const [ws,c] of this.connections)if(c.seat===null&&time>c.deadline){this.connections.delete(ws);try{ws.close(4002,'Hello timeout')}catch{};}
  if(this.phase==='paused'&&time>=this.until){this.close('Соперник не восстановил соединение.');return;}
  for(const s of this.slots){
   if(!s.socket&&s.disconnectedAt&&time-s.disconnectedAt>20000){
    if(s.i===0||this.meta.guestKey||this.phase==='paused'){this.close('Соперник отключился.');return;}
    this.slots[1]=seat(1,null);this.slots[0].ready=false;this.slots[0].loadedRev=-1;
    this.profileTo(this.slots[0].socket,this.slots[1]);this.broadcast(this.roster());
   }
  }
  if(['lobby','finished'].includes(this.phase)&&time-this.lastActivity>120000){this.close('Комната закрыта из-за бездействия.');return;}
  if(this.phase==='countdown'&&time>=this.until){if(this.connected())this.startMatch();else{this.phase='lobby';this.until=0;}}
  if(this.phase==='fight'&&this.battle){
   // A stale connection cannot hold movement or block forever.
   for(const s of this.slots)if(time-s.lastInput>1500)this.battle.clearInput(s.i);
   this.acc+=Math.max(0,Math.min(100,time-this.lastStep));this.lastStep=time;
   while(this.acc>=TICK_MS){this.battle.step();this.acc-=TICK_MS;}
   if(time-this.lastSnapshot>=48||this.battle.mode==='end'){
    this.lastSnapshot=time;this.broadcast({t:'state',phase:this.battle.mode==='end'?'finished':'fight',state:this.battle.snapshot()});
   }
   if(this.battle.mode==='end')this.finishMatch();
   else if(time-this.matchStarted>420000){this.close('Лимит времени матча истёк. Создайте новую комнату.');return;}
  }
  // Release an entire closed room; never keep an active timer after all seats expire.
  if(this.connections.size||this.slots.some(s=>s.disconnectedAt)||this.phase==='paused')this.ensurePump();
 }
}
