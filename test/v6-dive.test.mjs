import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame,updateGame} from '../src/gameplay.js';
const dt=1/60;
const game=(options={})=>{const s=createGame({aiCount:0,foodCount:0,worldSize:1000,...options});s.status='playing';return s;};
const step=(s,input,n=1)=>{const events=[];for(let i=0;i<n;i++){updateGame(s,input,dt);events.push(...s.events);}return events;};
test('dive has genuine continuous world depth, independent tail delay and exit',()=>{
 const s=game(),p=s.player;const x=p.x,z=p.z;
 let events=step(s,{dive:true},18);assert.equal(p.diveState,'entering');
 assert.ok(p.diveDepth>.4&&p.diveDepth<(p.size*2+2.8));assert.ok(p.body[0].diveDepth>p.body.at(-1).diveDepth);
 events.push(...step(s,{dive:true},110));assert.equal(p.diveState,'submerged');
 assert.ok(p.diveDepth>p.size+2);assert.ok(p.body.every(q=>q.diveDepth>p.size));
 assert.ok(Math.hypot(p.x-x,p.z-z)>15);assert.ok(p.energy<80);assert.ok(p.body.every(q=>Number.isFinite(q.diveDepth)));
 events.push(...step(s,{},12));assert.equal(p.diveState,'emerging');assert.ok(p.body.at(-1).diveDepth>p.diveDepth);
 events.push(...step(s,{},140));assert.equal(p.diveState,'surface');assert.equal(p.diveDepth,0);assert.ok(p.body.every(q=>q.diveDepth<.05));
 assert.deepEqual(events.filter(e=>e.type.startsWith('dive-')).map(e=>e.type),['dive-enter','dive-deep','dive-surface','dive-exit']);
});
test('dive lockout requires release; no jump, boost or free energy while submerged',()=>{
 const s=game(),p=s.player;step(s,{dive:true},50);
 const e=p.energy;step(s,{dive:true,boost:true,jump:true,drift:true},60);
 assert.ok(p.energy<e-10);assert.equal(p.boosting,false);assert.equal(p.drifting,false);assert.equal(p.airborne,false);assert.equal(p.jumpTime,0);assert.equal(p.attackTime,0);
 step(s,{dive:true},900);assert.ok(p.diveLocked);assert.equal(p.diveState,'surface');assert.equal(p.diveDepth,0);assert.equal(p.diving,false);
 step(s,{},2);assert.equal(p.diveLocked,false);step(s,{dive:true},45);assert.equal(p.diveState,'submerged');
});
test('no phantom surface food collection while diving; surface collection works',()=>{
 const s=game(),p=s.player;
 step(s,{dive:true},45);const mass=p.mass;
 s.food.push({id:1,x:p.x+.2,z:p.z,value:5,kind:'crystal'});
 step(s,{dive:true});assert.equal(p.mass,mass);assert.equal(s.food.length,1);
 step(s,{},60);s.food.push({id:2,x:p.x+.2,z:p.z,value:5,kind:'crystal'});
 step(s,{});assert.equal(p.mass,mass+5);
});
test('dive input waits for crest/jump landing; jump held cannot trigger unexpectedly on emergence',()=>{
 const s=game(),p=s.player;step(s,{jump:true},10);assert.ok(p.airborne);
 step(s,{dive:true},10);assert.equal(p.diveDepth,0);assert.equal(p.diving,false);
 step(s,{dive:true},90);assert.ok(p.diveDepth>p.size);
 step(s,{jump:true},80);assert.equal(p.diveState,'surface');assert.equal(p.jumpTime,0);
 step(s,{});step(s,{jump:true});assert.ok(p.jumpTime>0);
});
