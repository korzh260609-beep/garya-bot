import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createBattle} from '../src/engine.mjs';
import {RoomSession,validateProfile} from '../src/room.mjs';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const b=createBattle();b.input(0,2);b.input(1,1);for(let i=0;i<50;i++)b.step();b.input(0,0,[{key:'punch',mask:0},{key:'punch',mask:0},{key:'kick',mask:0}]);b.input(1,0);for(let i=0;i<60;i++)b.step();assert.equal(b.snapshot().fighters[0].comboName,'ТРОЙКА');assert.equal(b.snapshot().fighters[1].hp,72);
assert.deepEqual(validateProfile({},0),{name:'VARG',avatar:null});
assert.deepEqual(validateProfile({},1),{name:'KRYOS',avatar:null});
assert.deepEqual(validateProfile({avatar:{image:'legacy-private-data',points:{}}},0),{name:'VARG',avatar:null});
const port=18787,origin='http://127.0.0.1:'+port,server=spawn(process.execPath,['local-server.mjs'],{cwd:new URL('../',import.meta.url),env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']});
const sockets=[];
async function until(test,ms=8000){let end=Date.now()+ms;while(Date.now()<end){let v=test();if(v)return v;await delay(15);}throw Error('timeout');}
async function api(path,body={}){const r=await fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json','Origin':origin},body:JSON.stringify(body)});assert.equal(r.status,200);return r.json();}
function connect(room,key){const ws=new WebSocket(origin.replace('http','ws')+'/ws/room/'+room),c={ws,list:[],state:null,seq:0,key};
 sockets.push(ws);ws.onopen=()=>c.send({t:'hello',key});ws.onmessage=e=>{const m=JSON.parse(e.data);c.list.push(m);if(m.t==='welcome')c.key=m.key;if(m.t==='profile')c.send({t:'loaded',slot:m.slot,rev:m.rev,ok:true});if(m.t==='state')c.state=m.state;};
 c.send=x=>ws.send(JSON.stringify(x));c.input=(mask,actions=[])=>c.send({t:'input',seq:++c.seq,mask,actions});c.find=t=>c.list.find(x=>x.t===t);c.latest=t=>c.list.findLast(x=>x.t===t);return c;
}
try{
 await new Promise((res,rej)=>{server.stdout.once('data',res);server.once('error',rej);server.once('exit',c=>rej(Error('server '+c)));});
 const r=await api('/api/rooms');
 let host=connect(r.room,r.key),guest=connect(r.room,null);
 await until(()=>host.find('welcome')&&guest.find('welcome'));assert.equal(host.find('welcome').slot,0);assert.equal(guest.find('welcome').slot,1);
 const trespass=connect(r.room,null);await until(()=>trespass.find('error'));assert.match(trespass.find('error').message,/занята/);
 const nameProfile={name:'TESTER',avatar:{image:'legacy-private-data',points:{}}};
 host.send({t:'ready',profile:nameProfile});guest.send({t:'ready',profile:{name:'FRIEND',avatar:null}});
 await until(()=>host.latest('phase')?.phase==='countdown'&&guest.latest('phase')?.phase==='countdown');
 await until(()=>host.state?.mode==='fight'&&guest.state?.mode==='fight');
 assert.equal(host.latest('roster').players[1].name,'FRIEND');
 host.input(2);guest.input(1);await delay(920);host.input(0);guest.input(0);
 await until(()=>host.state.fighters[1].x-host.state.fighters[0].x<65);
 host.input(0,[{key:'punch',mask:0},{key:'punch',mask:0},{key:'kick',mask:0}]);
 await until(()=>host.state.fighters[0].comboName==='ТРОЙКА');
 await until(()=>guest.state.fighters[1].hp===72);assert.equal(host.state.fighters[1].hp,72);
 host.send({t:'state',state:{fighters:[{hp:100},{hp:0}]}});await delay(180);assert.equal(guest.state.fighters[1].hp,72);
 guest.ws.close();await until(()=>host.latest('phase')?.phase==='paused');const k=guest.key;guest=connect(r.room,k);await until(()=>host.latest('phase')?.phase==='fight'&&guest.state?.fighters[1].hp===72);
 host.send({t:'leave'});await until(()=>guest.find('closed'));
 const a=await api('/api/match'),m=await api('/api/match');assert.ok(a.waiting);assert.ok(m.room);const match=await api('/api/match',{ticket:a.ticket});assert.equal(m.room,match.room);assert.notEqual(m.key,match.key);
 console.log('PASS: invite, seats, third-player rejection, profile, ready, countdown, both authoritative views, combo, forged-state rejection, reconnect, leave, matchmaking.');
 // Unit-test a whole match and a subsequent rematch without real-time waiting.
 let t=1000;const messages=[[],[]],room=new RoomSession({code:'a'.repeat(24),hostKey:'b'.repeat(32),guestKey:'c'.repeat(32),expires:900000},{clock:()=>t,schedule:()=>1,cancel:()=>{}});
 const ws=messages.map((out,i)=>({send:s=>out.push(JSON.parse(s)),close(){}}));
 for(let i=0;i<2;i++){room.connect(ws[i]);room.message(ws[i],JSON.stringify({t:'hello',key:(i?'c':'b').repeat(32)}));}
 for(let i=0;i<2;i++)room.message(ws[i],JSON.stringify({t:'ready',profile:{name:'P'+i,avatar:null}}));
 for(let i=0;i<2;i++)room.message(ws[i],JSON.stringify({t:'loaded',slot:1-i,rev:1,ok:true}));
 assert.equal(room.phase,'countdown');t+=3100;room.pump();
 for(let i=0;i<25000&&room.phase==='fight';i++){t+=17;room.pump();}
 assert.equal(room.phase,'finished');
 for(let i=0;i<2;i++)room.message(ws[i],JSON.stringify({t:'ready',profile:{name:'P'+i,avatar:null}}));
 for(let i=0;i<2;i++)room.message(ws[i],JSON.stringify({t:'loaded',slot:1-i,rev:2,ok:true}));
 assert.equal(room.phase,'countdown');t+=3100;room.pump();assert.equal(room.phase,'fight');
 assert.equal(room.battle.snapshot().round,1);assert.equal(room.battle.snapshot().fighters[0].hp,100);
 console.log('PASS: full match and rematch.');
}catch(e){console.error(e);process.exitCode=1;}finally{for(const ws of sockets)try{ws.close()}catch{};server.kill();}
