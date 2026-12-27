import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createGame,resetGame,updateGame,GAME_CONFIG} from '../src/gameplay.js';
const start=(opts={})=>{const g=createGame(opts);g.status='playing';return g;};
const advance=(g,seconds,input={x:1,z:0})=>{for(let i=0;i<Math.round(seconds*60);i++)updateGame(g,input,1/60);};
test('state contains 18 living AI, body segments and ready state',()=>{
  const g=createGame();
  assert.equal(g.status,'ready');assert.equal(g.worms.length,19);assert.equal(g.player,g.worms[0]);
  assert.ok(g.worms.every(w=>w.body.length>=10&&w.alive));
  assert.equal(g.food.length,GAME_CONFIG.foodCount);
  const x=g.player.x;updateGame(g,{x:1,z:0},0.2);assert.equal(g.player.x,x);
});
test('deterministic replay and frame split',()=>{
  const a=start({seed:97,aiCount:4,foodCount:40}),b=start({seed:97,aiCount:4,foodCount:40});
  for(let i=0;i<120;i++){const input={x:Math.cos(i/90),z:Math.sin(i/90),jump:i===15,boost:i>30&&i<80};updateGame(a,input,1/30);updateGame(b,input,1/60);updateGame(b,input,1/60);}
  const summarize=g=>g.worms.map(({x,z,mass,angle,energy,alive})=>({x,z,mass,angle,energy,alive}));
  assert.deepEqual(summarize(a),summarize(b));assert.equal(a.elapsed,b.elapsed);assert.equal(a.score,b.score);
});
test('food grows player and adds score',()=>{
  const g=start({aiCount:0,foodCount:0});
  g.food.push({id:55,x:0.5,z:0,value:5,kind:'crystal'});
  updateGame(g,{x:1,z:0},1/60);
  assert.equal(g.player.mass,25);assert.ok(g.player.size>1);assert.ok(g.score>0);assert.ok(g.events.some(e=>e.type==='eat'&&e.targetId===55));
});
test('jump consumes energy, breaks surface and returns safely',()=>{
  const g=start({aiCount:0,foodCount:0});
  updateGame(g,{x:1,z:0,jump:true},1/60);
  assert.equal(g.player.burrowing,false);assert.ok(g.player.attackTime>0);assert.ok(g.player.energy<100);assert.ok(g.events.some(e=>e.type==='jump'));
  advance(g,0.30);assert.ok(g.player.jumpHeight>0);
  advance(g,1);assert.equal(g.player.jumpHeight,0);assert.equal(g.player.burrowing,true);
});
test('boost changes speed, depletes energy, no negative energy and recharges',()=>{
  const g=start({aiCount:0,foodCount:0,worldSize:500});
  advance(g,1,{x:1,z:0,boost:true});assert.ok(g.player.speed>GAME_CONFIG.baseSpeed*1.3);assert.ok(g.player.energy<90);
  advance(g,5,{x:1,z:0,boost:true});assert.ok(g.player.energy>=0);
  const e=g.player.energy;advance(g,1,{x:1,z:0,boost:false});assert.ok(g.player.energy>e);
});
test('larger attacker consumes prey only during attack; AI respawns',()=>{
  const g=start({aiCount:1,foodCount:0});
  const p=g.player,b=g.worms[1];
  p.mass=15;
  Object.assign(b,{x:1.6,z:0,mass:9,size:0.8,invulnerable:0,angle:0,vx:0,vz:0});
  b.body=Array.from({length:12},(_,i)=>({x:1.6+i*0.7,z:0}));
  updateGame(g,{x:1,z:0},1/60);assert.ok(b.alive);
  updateGame(g,{x:1,z:0,jump:true},1/60);
  assert.equal(b.alive,false);assert.ok(p.mass>15);assert.ok(g.events.some(e=>e.type==='death'&&e.id===b.id));
  advance(g,3.5);assert.ok(g.worms[1].alive);
});
test('stronger prey cannot be swallowed by a smaller attacker',()=>{
  const g=start({aiCount:1,foodCount:0});
  const p=g.player,b=g.worms[1];
  Object.assign(b,{x:1.5,z:0,mass:90,size:1.5,invulnerable:0,angle:0,vx:0,vz:0});
  b.body=Array.from({length:12},(_,i)=>({x:1.5+i*0.9,z:0}));
  updateGame(g,{x:1,z:0,jump:true},1/60);
  assert.ok(b.alive);assert.equal(p.mass,20);
});
test('inertia prevents instant reversal, boundaries clamp and no NaN in long simulation',()=>{
  const g=start({seed:123,aiCount:18,foodCount:250});
  const before=g.player.angle;updateGame(g,{x:-1,z:0},1/60);assert.ok(Math.abs(g.player.angle-before)<0.1);
  for(let i=0;i<3600&&g.status==='playing';i++){
    updateGame(g,{x:Math.cos(i/140),z:Math.sin(i/140),boost:i%180<45,jump:i%150===0},1/60);
    assert.ok(g.worms.every(w=>Number.isFinite(w.x)&&Number.isFinite(w.z)&&Number.isFinite(w.speed)&&w.body.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z))));
    assert.ok(g.worms.every(w=>Math.abs(w.x)<=g.worldSize/2&&Math.abs(w.z)<=g.worldSize/2));
  }
  assert.equal(g.worms.length,19);
  const fresh=resetGame({seed:123});assert.equal(fresh.status,'ready');assert.equal(fresh.player.mass,20);
});

test('dominant size allows ordinary head-on swallowing, with no jump',()=>{
  const g=start({aiCount:1,foodCount:0});
  const p=g.player,b=g.worms[1];
  p.mass=50;
  Object.assign(b,{x:1.5,z:0,mass:10,size:0.8,invulnerable:0,angle:0,vx:0,vz:0});
  b.body=Array.from({length:12},(_,i)=>({x:1.5+i*0.8,z:0}));
  updateGame(g,{x:1,z:0},1/60);
  assert.equal(b.alive,false);assert.equal(p.attackTime,0);assert.ok(p.mass>50);
});
