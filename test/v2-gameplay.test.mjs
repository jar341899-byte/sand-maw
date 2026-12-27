import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGame,updateGame,GAME_CONFIG} from '../src/gameplay.js';
import {terrainHeight,terrainSlope} from '../src/terrain.js';
const game=()=>{const g=createGame({aiCount:0,foodCount:0,worldSize:450});g.status='playing';return g;};
const advance=(g,input,n)=>{for(let i=0;i<n;i++)updateGame(g,input,1/60);};
test('riding drift preserves speed and recovers on release',()=>{
  const g=game();advance(g,{steer:1,drift:true},60);
  assert.ok(Math.abs(g.player.driftAngle)>.60);assert.ok(Math.abs(g.player.driftAngle)<1.32);assert.ok(g.player.speed>GAME_CONFIG.baseSpeed*.8);
  assert.ok(Math.abs(g.player.tailSlip)>.25);
  advance(g,{steer:1,drift:true},90);assert.ok(Math.abs(g.player.driftAngle)<1.32);
  advance(g,{steer:0},75);assert.ok(Math.abs(g.player.driftAngle)<.15);
});
test('high speed crest launches independently from attack button and lands',()=>{
  const g=game();let highest=0,take=0,land=0;
  for(let i=0;i<540;i++){updateGame(g,{x:1,z:0,boost:true},1/60);highest=Math.max(highest,g.player.coastHeight);take+=g.events.filter(e=>e.type==='takeoff').length;land+=g.events.filter(e=>e.type==='land').length;assert.equal(g.player.jumpTime,0);if(g.events.some(e=>e.type==='takeoff'))assert.ok(g.player.attackTime>0);}
  assert.ok(take>0&&land>0);assert.ok(highest>.7);
});
test('shared terrain state and dive response',()=>{
 const g=game();advance(g,{x:1,z:0,dive:true},90);
 assert.equal(g.player.diving,true);assert.equal(g.player.airborne,false);
 assert.equal(g.player.groundY,terrainHeight(g.player.x,g.player.z));
 assert.ok(Number.isFinite(terrainSlope(g.player.x,g.player.z).x));assert.ok(g.player.speed<GAME_CONFIG.baseSpeed*.90);
});
test('grown worm turns more slowly at equal input',()=>{
 const a=game(),b=game();b.player.size=3;b.player.mass=100;
 advance(a,{steer:1},24);advance(b,{steer:1},24);
 assert.ok(Math.abs(b.player.angle)<Math.abs(a.player.angle)*.8);
});

test('food clusters deterministic and most spawned resources are concentrated',()=>{
 const a=createGame(),b=createGame();
 assert.deepEqual(a.foodClusters,b.foodClusters);assert.equal(a.foodClusters.length,10);assert.deepEqual(a.food,b.food);
 const inCluster=a.food.slice(28).filter(f=>a.foodClusters.some(c=>Math.hypot(f.x-c.x,f.z-c.z)<=8.01));
 assert.ok(inCluster.length>(a.food.length-28)*.65);
});
test('diving prevents predator/prey contact and release restores swallowing',()=>{
 const g=createGame({aiCount:1,foodCount:0});g.status='playing';
 const p=g.player,b=g.worms[1];p.mass=60;
 Object.assign(b,{x:1.5,z:0,mass:10,size:.8,invulnerable:0,angle:0,vx:0,vz:0});
 b.body=Array.from({length:12},(_,i)=>({x:1.5+i*.8,z:0}));
 updateGame(g,{x:1,z:0,dive:true},1/60);assert.ok(b.alive);
 updateGame(g,{x:1,z:0},1/60);assert.equal(b.alive,false);
});

test('dive spends energy and eventually resurfaces while held',()=>{
 const g=game();advance(g,{dive:true},120);assert.ok(g.player.energy<80);
 advance(g,{dive:true},420);assert.equal(g.player.diving,false);assert.ok(g.player.energy>=0);
});
