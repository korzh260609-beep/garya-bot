// Generated from IRON DUEL 0.9 combat simulation; 0.10 PvP uses equal human hitboxes.
export const TICK_MS=1000/60;
export const CONTROL_BITS={left:1,right:2,jump:4,down:8,block:16};
export const ATTACK_KEYS=new Set(['punch','kick','special']);
export function controls(mask){return {left:!!(mask&1),right:!!(mask&2),jump:!!(mask&4),down:!!(mask&8),block:!!(mask&16)};}
export function createBattle(){
 const W=640,F=280,P=[],fx=[];
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),rand=(a,b)=>a+Math.random()*(b-a);
 const audio=()=>{};
 let player,enemy,tick=1,clock=60,round=1,mode='ready',wait=0,notice='',winner=null,hitStop=0,draws=0;
 const flags=[0,0],pending=[[],[]],jumpPending=[false,false];
 let first=0;
function fighter(x,i){return{x,y:F,vy:0,i,hp:100,energy:100,face:i?-1:1,act:'idle',a:0,dur:0,hit:false,stun:0,flash:0,move:0,guard:false,crouch:false,wins:0,ai:0,walk:0,land:0,duck:0,chain:0,chainUntil:0,jumpDelay:0,jumpHeld:false,px:x,py:F,vx:0,knock:0,recoil:0,recoilMax:0,hitKind:'',fall:0,ko:0,walkPose:0,walkDir:0,guardPose:0,renderLean:0,inputQueue:[],comboPath:[],linkUntil:0,attackConnected:false,attackInfo:null,attackSerial:0,comboName:'',comboUntil:0,counterUntil:0,repeatType:'',repeatCount:0,repeatAt:-1000,aiComboTried:false}}
const MOVES={
 punch:{dur:19,contact:8,damage:8,reach:[61,80],tipY:[-101,-104],stop:2,knock:2.5},
 kick:{dur:29,contact:12,damage:13,reach:[72,92],tipY:[-85,-91],stop:3,knock:3.6},
 special:{dur:33,contact:15,damage:16,stop:3,knock:3.5},
 uppercut:{dur:25,contact:10,damage:14,reach:[46,64],tipY:[-118,-128],stop:3,knock:2.5},
 sweep:{dur:30,contact:13,damage:10,reach:[57,79],tipY:[-13,-15],stop:3,knock:3.2},
 grab:{dur:32,contact:13,damage:14,reach:[37,40],tipY:[-80,-80],stop:2,knock:2.2},
 airkick:{dur:29,contact:12,damage:13,reach:[72,92],tipY:[-85,-91],stop:3,knock:3.2}
};
const smooth=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
// Legal strings are shared by player and NPC. Only confirmed hits allow recovery cancels.
const COMBOS=[
 {path:['punch','punch','kick'],name:'ТРОЙКА'},
 {path:['punch','kick','uppercut'],name:'ВЗЛЁТ'},
 {path:['kick','sweep'],name:'ПОДСЕЧКА'}
];
const samePath=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const isPrefix=(a,b)=>a.length<=b.length&&a.every((v,i)=>v===b[i]);
const completeCombo=path=>COMBOS.find(c=>samePath(path,c.path));
const canExtend=path=>COMBOS.some(c=>path.length<c.path.length&&isPrefix(path,c.path));
const nextMoves=path=>[...new Set(COMBOS.filter(c=>path.length<c.path.length&&isPrefix(path,c.path)).map(c=>c.path[path.length]))];
const HITSTUN={punch:18,kick:21,uppercut:15,sweep:24,grab:20,airkick:14,special:12};
function clearChain(f){f.comboPath=[];f.linkUntil=0;f.attackConnected=false;}
function enqueue(f,type){
 if(!MOVES[type]||f.hp<=0||f.inputQueue.length>=3)return false;
 f.inputQueue.push({type,expires:tick+58});return true;
}
function cleanQueue(f){while(f.inputQueue.length&&f.inputQueue[0].expires<tick)f.inputQueue.shift();}
function typeFromInput(f,opp,k,control){
 const forward=f.face===1?control.right:control.left;
 if(k==='special')return 'special';
 if(k==='kick')return control.jump||f.y<F?'airkick':control.down?'sweep':'kick';
 return control.jump&&f.y===F?'uppercut':forward&&Math.abs(opp.x-f.x)<51&&f.y===F?'grab':'punch';
}
function linkAllowed(f,opp,type){
 if(!f.a||!f.attackConnected||tick>f.linkUntil||f.stun>0)return false;
 const elapsed=f.dur-f.a;
 return elapsed>=MOVES[f.act].contact+3&&nextMoves(f.comboPath).includes(type)&&opp.stun>=MOVES[type].contact-1;
}
function attack(f,type,linked=false,counter=false){
 if(!MOVES[type]||(!linked&&f.a>0)||f.stun>0||f.guard||f.hp<=0)return false;
 if(type==='special'&&f.energy<35)return false;
 const path=linked?[...f.comboPath,type]:[type];
 if(!linked)clearChain(f);
 f.repeatCount=(f.repeatType===type&&tick-f.repeatAt<105)?f.repeatCount+1:1;
 f.repeatType=type;f.repeatAt=tick;
 const repeat=linked?1:Math.max(.70,1-(f.repeatCount-1)*.12);
 f.attackInfo={serial:++f.attackSerial,path,linked,counter,repeat};
 f.attackConnected=false;f.aiComboTried=false;
 f.act=type;f.dur=MOVES[type].dur;f.a=f.dur;f.hit=false;f.vx=0;f.move=0;
 if(counter)f.counterUntil=0;
 if(type==='special')f.energy-=35;
 audio(type==='special'?450:170,.07);
 return true;
}
function startQueued(f,opp,control){
 cleanQueue(f);const item=f.inputQueue[0];if(!item||f.stun||f.hp<=0)return false;
 let type=item.type;
 if(type==='uppercut'&&f.y<F)type='punch';
 if(type==='sweep'&&f.y<F)type='airkick';
 if(type==='grab'&&(f.y<F||Math.abs(opp.x-f.x)>52))type='punch';
 const linked=linkAllowed(f,opp,type),counter=type==='punch'&&f.counterUntil>=tick&&f.counterUntil>0&&!f.a;
 if(f.a&&!linked)return false;
 if(f.guard&&!counter)return false;
 if(type==='special'&&f.energy<35){f.inputQueue.shift();return false;}
 if(counter)f.guard=false;
 if(type==='airkick'&&f.y===F&&!f.a){jump(f);f.vy=-5.4;}
 if(type==='uppercut'||type==='airkick')f.jumpDelay=0;
 if(attack(f,type,linked,counter)){f.inputQueue.shift();f.crouch=false;return true;}
 return false;
}
function confirmedHit(attacker,info,at,blocked){
 if(!info||attacker.attackSerial!==info.serial)return;
 if(blocked){clearChain(attacker);return;}
 attacker.attackConnected=true;
 attacker.comboPath=info.path.slice();
 attacker.chain=info.path.length;attacker.chainUntil=tick+68;
 attacker.linkUntil=canExtend(info.path)?tick+21:0;
 const completed=completeCombo(info.path);
 if(completed||info.counter){
   attacker.comboName=completed?completed.name:'КОНТРАТАКА';
   attacker.comboUntil=tick+87;
 }
}
function damageValue(n,info){
 if(!info)return n;
 const depth=info.path.length,scale=depth===1?1:depth===2?.90:.82;
 return Math.max(1,Math.round(n*info.repeat*scale)+(completeCombo(info.path)?2:0)+(info.counter?2:0));
}
function hurtbox(f){
 // Body bounds in arena units, anchored to the sprite's feet.
 const crouched=f.crouch||f.duck>=4;
 return {left:f.x-15,right:f.x+15,top:f.y-(crouched?98:(122)),bottom:f.y-3};
}
function strike(f,opp){
 const m=MOVES[f.act],d=(opp.x-f.x)*f.face,box=hurtbox(opp),info=f.attackInfo;
 if(f.act==='special'){P.push({x:f.x+f.face*37,y:f.y-87,d:f.face,owner:f.i,info});return true;}
 const originalRange={punch:65,kick:83,uppercut:62,sweep:82,grab:50,airkick:83}[f.act];
 if(d<0||d>Math.min(originalRange,m.reach[0]+14))return false;
 if((f.act==='sweep'||f.act==='grab')&&(f.y!==F||opp.y!==F))return false;
 if(f.act==='grab'&&d>50)return false;
 const x=f.x+f.face*Math.min(d,m.reach[0]), y=f.y+m.tipY[0];
 const top=y-8, bottom=y+(f.act==='uppercut'?40:10);
 if(f.act!=='grab'&&(bottom<box.top||top>box.bottom))return false;
 if(f.act==='punch'&&opp.crouch)return false;
 const guarded=damage(opp,m.damage,f.face,f.act,clamp(x,box.left,box.right),clamp(y,box.top+2,box.bottom-2),info);
 if(!guarded&&f.act==='uppercut'&&opp.hp>0){opp.vy=-5.4;opp.y=Math.min(opp.y,F-1);}
 if(!guarded&&f.act==='sweep'&&opp.hp>0){opp.stun=24;opp.fall=24;}
 if(f.act==='grab'&&opp.hp>0){opp.stun=20;opp.knock=f.face*4.2;}
 return !guarded;
}
function damage(f,n,dir,at,contactX=f.x,contactY=f.y-75,info=null){
 if(f.hp<=0)return false;
 const blocked=f.guard&&dir===-f.face&&at!=='grab',attacker=f.i?player:enemy,m=MOVES[at]||MOVES.punch;
 confirmedHit(attacker,info,at,blocked);
 const power=damageValue(n,info),amt=blocked?Math.ceil(power*.2):power;
 f.hp=Math.max(0,f.hp-amt);f.flash=blocked?4:6;
 const finisher=!!(info&&completeCombo(info.path));
 f.stun=blocked?4:finisher&&at!=='sweep'?14:HITSTUN[at]||12;
 f.hitKind=at;f.recoil=f.recoilMax=blocked?5:(at==='kick'||at==='airkick'||at==='uppercut'?16:12);
 // Linked launchers keep both fighters within real contact distance, finishers push away.
 const knockScale=info&&info.linked&&!finisher?.62:1;
 f.knock=dir*(blocked?.9:m.knock*knockScale);f.vx=0;f.move=0;
 if(blocked){f.counterUntil=tick+30;}
 else{f.a=0;f.act='idle';f.guard=false;f.counterUntil=0;clearChain(f);}
 if(f.hp<=0){f.guard=false;f.ko=1;f.a=0;f.inputQueue.length=0;}
 hitStop=Math.max(hitStop,blocked?1:m.stop);
 for(let i=0;i<8;i++)fx.push({x:contactX,y:contactY,dx:rand(-2.2,2.2)+dir,dy:rand(-2.8,1.8),life:rand(7,14),c:blocked?'#b1d7ed':i%3?'#f8c777':'#fff2ce'});
 audio(blocked?250:80,.11);return blocked;
}
function jump(f){if(f.y===F&&f.a===0&&f.stun===0){f.vy=-9.8;f.guard=false;f.crouch=false;f.land=0}}
function updateF(f,opp,control){
 const wasAir=f.y<F,oldX=f.x;
 if(!f.a&&!f.recoil&&f.hp>0)f.face=opp.x>=f.x?1:-1;
 if(f.stun>0)f.stun--;
 cleanQueue(f);
 f.guard=!!control.block&&f.y===F&&f.a===0&&(!f.stun||f.guard)&&f.hp>0;
 f.crouch=!!control.down&&f.y===F&&f.a===0&&!f.guard&&!f.stun;
 f.move=0;f.energy=Math.min(100,f.energy+.13);
 let want=0;
 const started=startQueued(f,opp,control);
 if(!started&&!f.stun&&!f.a&&!f.guard&&f.hp>0){
   if(control.jump&&!f.jumpHeld&&f.y===F)f.jumpDelay=6;
   if(f.jumpDelay>0&&--f.jumpDelay===0)jump(f);
   if(!f.crouch)want=((control.right?1:0)-(control.left?1:0))*(f.y<F?2.2:2.35);
 }
 f.jumpHeld=!!control.jump;
 if(f.guard||f.stun)f.jumpDelay=0;
 if(!f.a&&!f.stun&&!f.guard&&f.hp>0){
   f.vx+=clamp(want-f.vx,-.68,.68);
 }else f.vx=0;
 if(Math.abs(f.vx)<.05)f.vx=0;
 f.x+=f.vx;
 f.move=Math.abs(f.vx)>.12?Math.sign(f.vx):0;
 if(f.a>0){
   f.a--;const elapsed=f.dur-f.a,m=MOVES[f.act];
   if(f.act==='grab'&&elapsed>=5&&elapsed<=10&&Math.abs(opp.x-f.x)>37)f.x+=f.face*1.1;
   if(f.attackInfo?.linked&&elapsed>=2&&elapsed<m.contact&&Math.abs(opp.x-f.x)>43)f.x+=f.face*.85;
   if(!f.hit&&elapsed>=m.contact){
     f.hit=true;
     if(!strike(f,opp))clearChain(f);
   }
   if(!f.a)f.act='idle';
 }
 updatePhysical(f);
 f.x=clamp(f.x,27,W-27);updateMotion(f,wasAir,Math.abs(f.x-oldX));
}
function updatePhysical(f){
 if(Math.abs(f.knock)>.08){f.x+=f.knock;f.knock*=.77;}else f.knock=0;
 if(f.y<F||f.vy<0){f.y+=f.vy;f.vy+=.48;if(f.y>=F){f.y=F;f.vy=0;}}
 f.x=clamp(f.x,27,W-27);
}
function updateMotion(f,wasAir,distance){
 if(f.flash>0)f.flash--;
 if(f.recoil>0)f.recoil--;
 if(f.fall>0)f.fall--;
 if(f.ko>0)f.ko=Math.min(32,f.ko+1);
 if(f.y<F){f.land=0;f.duck=0;}
 else{
   if(wasAir)f.land=8;else if(f.land>0)f.land--;
   f.duck=clamp(f.duck+(f.crouch?1:-1),0,6);
 }
 if(f.move&&!f.a&&!f.stun&&f.y===F&&distance>.1){
   f.walk=(f.walk+distance/5.5)%8;f.walkDir=f.move;
   f.walkPose=Math.min(1,f.walkPose+.25);
 }else{
   f.walkPose=Math.max(0,f.walkPose-.25);
   if(f.walkPose===0)f.walk=0;
 }
 f.guardPose=clamp(f.guardPose+(f.guard?1:-1),0,4);
}
function separate(){
 const d=enemy.x-player.x;
 if(Math.abs(d)<34&&Math.abs(enemy.y-player.y)<65){
   const sign=d>=0?1:-1,over=34-Math.abs(d);
   if(sign>0){let l=Math.min(over/2,player.x-27),r=Math.min(over-l,W-27-enemy.x);l=Math.min(over-r,player.x-27);player.x-=l;enemy.x+=r}
   else{let l=Math.min(over/2,enemy.x-27),r=Math.min(over-l,W-27-player.x);l=Math.min(over-r,enemy.x-27);enemy.x-=l;player.x+=r}
 }
}

 function resetRound(full=false){
   const wins=full?[0,0]:[player.wins,enemy.wins];
   if(full){round=1;tick=1;draws=0;}
   player=fighter(190,0);enemy=fighter(450,1);
   player.wins=wins[0];enemy.wins=wins[1];P.length=fx.length=0;clock=60;hitStop=0;wait=0;notice='';winner=null;mode='fight';
   clearInput(0);clearInput(1);
 }
 function clearInput(i){flags[i]=0;jumpPending[i]=false;pending[i].length=0;const f=i?enemy:player;if(f){f.inputQueue.length=0;f.jumpHeld=false;f.jumpDelay=0;}}
 function input(i,mask,actions=[]){
   if(mode!=='fight'||(i!==0&&i!==1))return;
   if((mask&4)&&!(flags[i]&4))jumpPending[i]=true;flags[i]=mask&31;
   for(const action of actions){if(pending[i].length>=3)break;if(ATTACK_KEYS.has(action.key))pending[i].push({key:action.key,mask:action.mask&31});}
 }
 function finish(){
   mode='between';wait=150;
   winner=player.hp>enemy.hp?0:enemy.hp>player.hp?1:null;
   if(winner===null){draws++;notice='НИЧЬЯ';}else{(winner?enemy:player).wins++;notice='ROUND '+(winner+1)+' WINS';}
   clearInput(0);clearInput(1);
 }
 function step(){
   for(const f of [player,enemy]){f.px=f.x;f.py=f.y;}
   if(hitStop>0){hitStop--;return;}
   tick++;
   if(mode==='fight'){
     clock=Math.max(0,clock-1/60);
     // A press is resolved with server-owned position and facing.
     for(const i of [0,1]){
       let f=i?enemy:player,o=i?player:enemy;
       for(const a of pending[i])enqueue(f,typeFromInput(f,o,a.key,controls(a.mask)));
       pending[i].length=0;
     }
     // Alternate first update every simulation tick to reduce side-order bias.
     const c0=controls(flags[0]|(jumpPending[0]?4:0)),c1=controls(flags[1]|(jumpPending[1]?4:0));jumpPending.fill(false);
     if(first===0){updateF(player,enemy,c0);updateF(enemy,player,c1);}
     else{updateF(enemy,player,c1);updateF(player,enemy,c0);}
     first^=1;separate();
     for(let j=P.length-1;j>=0;j--){
       const q=P[j],t=q.owner?player:enemy,b=hurtbox(t),old=q.x;q.x+=q.d*6;
       if(Math.max(old,q.x)+10>=b.left&&Math.min(old,q.x)-10<=b.right&&q.y>=b.top&&q.y<=b.bottom&&!(t.crouch&&q.y<t.y-56)){
         damage(t,16,q.d,'special',clamp(q.x,b.left,b.right),q.y,q.info);P.splice(j,1);
       }else if(q.x<-20||q.x>W+20)P.splice(j,1);
     }
     if(!player.hp||!enemy.hp||!clock)finish();
   }else if(mode==='between'){
     for(const f of [player,enemy]){let air=f.y<F;if(f.a>0&&!--f.a)f.act='idle';f.move=0;updatePhysical(f);updateMotion(f,air,0);}
     if(--wait<=0){
       if(player.wins>=2||enemy.wins>=2||round>=5){
         mode='end';winner=player.wins>enemy.wins?0:enemy.wins>player.wins?1:null;notice=winner===null?'НИЧЬЯ':'MATCH '+(winner+1)+' WINS';
       }else{round++;resetRound(false);}
     }
   }
   for(let j=fx.length-1;j>=0;j--){let p=fx[j];p.x+=p.dx;p.y+=p.dy;p.dy+=.12;if(--p.life<=0)fx.splice(j,1);}
 }
 // Only rendering fields are sent; input queues/internal combat metadata never leave server.
 const view=f=>({
   x:f.x,y:f.y,vy:f.vy,i:f.i,hp:f.hp,energy:f.energy,face:f.face,act:f.act,a:f.a,dur:f.dur,
   stun:f.stun,flash:f.flash,move:f.move,guard:f.guard,crouch:f.crouch,wins:f.wins,walk:f.walk,land:f.land,duck:f.duck,
   chain:f.chain,chainUntil:f.chainUntil,recoil:f.recoil,recoilMax:f.recoilMax,fall:f.fall,ko:f.ko,walkPose:f.walkPose,walkDir:f.walkDir,
   guardPose:f.guardPose,comboName:f.comboName,comboUntil:f.comboUntil,counterUntil:f.counterUntil,attackSerial:f.attackSerial
 });
 function snapshot(){return {tick,clock,round,mode,wait,notice,winner,fighters:[view(player),view(enemy)],projectiles:P.map(q=>({x:q.x,y:q.y,d:q.d,owner:q.owner})),fx:fx.map(p=>({x:p.x,y:p.y,c:p.c}))};}
 resetRound(true);
 return {step,input,clearInput,snapshot,get mode(){return mode;}};
}
