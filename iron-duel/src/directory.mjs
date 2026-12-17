import {randomKey,KEY_RE} from './room.mjs';
const now=()=>Date.now();
export function json(obj,status=200){return new Response(JSON.stringify(obj),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});}
export class DirectorySession {
 constructor(createRoom,{clock=now}={}){
  this.createRoom=createRoom;this.clock=clock;this.entries=new Map();this.rates=new Map();this.tail=Promise.resolve();
 }
 execute(kind,data={},ip='unknown'){
  const job=this.tail.then(()=>this.handle(kind,data,ip));this.tail=job.catch(()=>{});return job;
 }
 allowed(ip,kind){
  const time=this.clock();for(const [k,v] of this.rates)if(time-v.at>60000)this.rates.delete(k);
  let r=this.rates.get(ip);if(!r){r={at:time,create:0,poll:0};this.rates.set(ip,r);}
  return kind==='create'?++r.create<=8:++r.poll<=90;
 }
 async newRoom(guest=false){
  const time=this.clock(),meta={code:randomKey().slice(0,24),hostKey:randomKey(),guestKey:guest?randomKey():null,created:time,expires:time+15*60*1000};
  await this.createRoom(meta);return meta;
 }
 async handle(kind,data,ip){
  const time=this.clock();
  if(!this.allowed(ip,kind==='create'?'create':'poll'))return {status:429,body:{error:'Слишком много запросов. Повтори позже.'}};
  for(const [k,v] of this.entries)if(time-v.last>15000&&!v.result||time-v.last>90000)this.entries.delete(k);
  if(kind==='create'){
   const r=await this.newRoom();return {status:200,body:{room:r.code,key:r.hostKey}};
  }
  const ticket=typeof data.ticket==='string'&&KEY_RE.test(data.ticket)?data.ticket:null;
  if(kind==='cancel'){if(ticket)this.entries.delete(ticket);return {status:200,body:{ok:true}};}
  let me=ticket?this.entries.get(ticket):null;
  if(ticket&&!me)return {status:410,body:{error:'Поиск истёк. Начни заново.'}};
  if(!me){
   if(this.entries.size>=100)return {status:503,body:{error:'Очередь заполнена. Повтори позже.'}};
   me={ticket:randomKey(),last:time,created:time,result:null};this.entries.set(me.ticket,me);
  }
  me.last=time;
  if(me.result)return {status:200,body:{ticket:me.ticket,...me.result}};
  const other=[...this.entries.values()].find(x=>x.ticket!==me.ticket&&!x.result&&time-x.last<15000);
  if(other){
   const r=await this.newRoom(true);
   other.result={room:r.code,key:r.hostKey};me.result={room:r.code,key:r.guestKey};
   return {status:200,body:{ticket:me.ticket,...me.result}};
  }
  return {status:200,body:{ticket:me.ticket,waiting:true}};
 }
}
