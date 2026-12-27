import assert from 'node:assert/strict';import {test} from 'node:test';import{createGame,updateGame}from'../src/gameplay.js';
const dt=1/60,deg=180/Math.PI;
const start=o=>{const s=createGame(o);s.status='playing';return s;};

test('V2 natural crest route in actual default seed: pure surge, no attack jump, lands',()=>{
 const s=start({seed:14261226});let events=[],peak=0,airtime=0;
 for(let i=0;i<360&&s.status==='playing';i++){
  updateGame(s,{steer:i<60?-1:0,boost:true},dt);
  for(const e of s.events.filter(e=>e.id===s.player.id))if(['takeoff','land','jump'].includes(e.type))events.push({type:e.type,t:s.elapsed,attackTime:s.player.attackTime});
  if(s.player.airborne){peak=Math.max(peak,s.player.jumpHeight);airtime+=dt;}
 }
 assert.ok(events.some(e=>e.type==='takeoff'&&e.attackTime>0),'automatic takeoff and attack window');
 assert.ok(events.some(e=>e.type==='land'),'natural landing');
 assert.ok(!events.some(e=>e.type==='jump'),'not a direct jump button replay');
 assert.ok(peak>.5&&airtime>.2,`airtime=${airtime} peak=${peak}`);
});

test('V2 drift uses meaningful inertia but sustained steering does not slide backward',()=>{
 const s=start({aiCount:0,foodCount:0});let max=0,maxNormal=0,steps=[];
 const plain=start({aiCount:0,foodCount:0});
 for(let i=0;i<180;i++){
  updateGame(s,{steer:1,drift:true},dt);max=Math.max(max,Math.abs(s.player.driftAngle*deg));
  updateGame(plain,{steer:1},dt);maxNormal=Math.max(maxNormal,Math.abs(plain.player.driftAngle*deg));
  steps.push(s.player.speed);
 }
 assert.ok(max>=20&&max>maxNormal+10,`drift max=${max}; normal=${maxNormal}`);
 assert.ok(max<90,`backward slide ${max}`);
 assert.ok(Math.min(...steps)>8,'drift preserves motion');
 for(let i=0;i<60;i++)updateGame(s,{},dt);
 assert.ok(Math.abs(s.player.driftAngle*deg)<10&&!s.player.drifting,'release stabilizes heading');
});

function placeAttacker(s){const p=s.player,a=s.worms[1];p.invulnerable=0;Object.assign(a,{x:p.x-1.2,z:p.z,prevX:p.x-1.2,prevZ:p.z,mass:80,size:1.6,angle:0,vx:20,vz:0,aiAngle:0,decisionTime:100,attackTime:.55,invulnerable:0,diving:false});a.body=Array.from({length:12},(_,i)=>({x:a.x-i,z:a.z}));return a;}

test('V2 diving protects from same-level predation; surfacing restores risk',()=>{
 const s=start({seed:3,aiCount:1,foodCount:0});s.elapsed=40;placeAttacker(s);
 updateGame(s,{dive:true},dt);assert.ok(s.player.diving&&s.player.alive&&s.status==='playing','buried prey should survive');
 placeAttacker(s);updateGame(s,{},dt);assert.equal(s.status,'dead');assert.ok(s.events.some(e=>e.type==='death'&&e.id==='player'));
});

test('V2 dive cannot remain permanently energy-free',()=>{
 const s=start({aiCount:0,foodCount:0,worldSize:1000});let spent=false,surfaced=false;
 for(let i=0;i<60*11;i++){
  updateGame(s,{dive:true},dt);
  spent ||= s.player.energy<1;
  surfaced ||= spent&&!s.player.diving;
  assert.ok(s.player.energy>=0&&s.player.energy<=100);
 }
 assert.ok(spent&&surfaced,'depleted dive must surface');
 for(let i=0;i<60*2;i++)updateGame(s,{},dt);
 assert.ok(!s.player.diving&&s.player.energy>15,'release restores resources');
});
