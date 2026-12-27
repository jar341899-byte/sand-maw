import assert from 'node:assert/strict';
import { test } from 'node:test';
import {createGame,updateGame} from '../src/gameplay.js';

const step=1/60;
const start=(opts={})=>{const s=createGame(opts);s.status='playing';return s};
const finiteWorm=w=>[w.x,w.z,w.angle,w.speed,w.vx,w.vz,w.mass,w.energy,w.size,w.length,w.jumpHeight].every(Number.isFinite)&&w.body.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z));

test('a jump tap shorter than a fixed simulation tick is buffered exactly once',()=>{
  const s=start({aiCount:0,foodCount:0});
  updateGame(s,{x:1,z:0,jump:true},step/4);
  assert.equal(s.elapsed,0);
  updateGame(s,{x:1,z:0,jump:false},step*3/4);
  assert.ok(s.events.some(e=>e.type==='jump'&&e.id==='player'));
  const energy=s.player.energy;
  updateGame(s,{x:1,z:0,jump:false},step);
  assert.equal(s.player.energy,energy);
  assert.ok(!s.events.some(e=>e.type==='jump'));
});

test('ready, dead, won do not advance simulation; invalid dt is ignored',()=>{
  const s=createGame({seed:21});
  for(const status of ['ready','dead','won']){
    s.status=status;
    const sample=[s.elapsed,s.player.x,s.player.z,s.score,s.player.energy,s.rng];
    updateGame(s,{x:-1,z:1,boost:true,jump:true},.25);
    assert.deepEqual([s.elapsed,s.player.x,s.player.z,s.score,s.player.energy,s.rng],sample);
  }
  s.status='playing';
  for(const dt of [0,-1,NaN,Infinity])updateGame(s,{boost:true},dt);
  assert.equal(s.elapsed,0);
});

test('birth protection blocks body-contact predation; expired protection permits genuine player death',()=>{
  const s=start({seed:3,aiCount:1,foodCount:0});
  const p=s.player,a=s.worms[1];
  Object.assign(a,{x:-1.5,z:0,prevX:-1.5,prevZ:0,mass:80,size:1.6,angle:0,vx:12,vz:0,aiAngle:0,decisionTime:100,attackTime:0.6,invulnerable:0});
  a.body=Array.from({length:12},(_,i)=>({x:-1.5-i,z:0}));
  p.invulnerable=1;
  updateGame(s,{x:1,z:0},step);
  assert.equal(s.status,'playing');assert.ok(p.alive);
  Object.assign(a,{x:-1,z:0,prevX:-1,prevZ:0,vx:12,vz:0,angle:0,attackTime:.5});
  p.invulnerable=0;
  updateGame(s,{x:1,z:0},step);
  assert.equal(s.status,'dead');assert.equal(p.alive,false);
  assert.ok(s.events.some(e=>e.type==='death'&&e.id==='player'&&e.targetId===a.id));
  const elapsed=s.elapsed;
  updateGame(s,{x:0,z:1,jump:true},.25);
  assert.equal(s.elapsed,elapsed);
});

test('fuzzed input and 8 seeded arenas maintain finite states, unique IDs and legal energy',()=>{
 for(let seed=10;seed<18;seed++){
  const s=start({seed});
  for(let frame=0;frame<60*45&&s.status==='playing';frame++){
   updateGame(s,{x:Math.cos(frame/113),z:Math.sin(frame/67),boost:frame%140<70,jump:frame%101===0},step);
   assert.ok(finiteWorm(s.player),`nonfinite player seed=${seed} frame=${frame}`);
   assert.ok(s.player.energy>=0&&s.player.energy<=100,`player energy seed=${seed}`);
   if(frame%30===0){
    assert.ok(s.worms.every(finiteWorm));
    assert.ok(s.worms.every(w=>w.energy>=0&&w.energy<=100));
    assert.equal(new Set(s.worms.map(w=>w.id)).size,s.worms.length);
    assert.equal(new Set(s.food.map(f=>f.id)).size,s.food.length);
    assert.ok(s.worms.every(w=>Math.abs(w.x)<=s.worldSize/2&&Math.abs(w.z)<=s.worldSize/2));
    assert.ok(s.food.every(f=>Number.isFinite(f.x)&&Number.isFinite(f.z)&&f.value>0));
   }
  }
 }
});
