import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createGame,updateGame,GAME_CONFIG} from '../src/gameplay.js';
import {
  ANGULAR_ACCEL,MAX_SEGMENT_BEND,CUTOFF_MIN_HEADING_RATE,
  stepHeading,limitBend,cutoffEligible,headSweptHitsBody,segmentSegmentDistSq,angleDiff,
} from '../src/steering.js';

const game=()=>{const g=createGame({aiCount:0,foodCount:0,worldSize:450});g.status='playing';return g;};
const advance=(g,input,n)=>{for(let i=0;i<n;i++)updateGame(g,input,1/60);};

test('heading rate winds up with angular inertia instead of snapping to lock',()=>{
  const dt=1/60,lock=GAME_CONFIG.turnRate;
  const first=stepHeading(0,0,lock,dt);
  assert.ok(first.headingRate>0&&first.headingRate<=ANGULAR_ACCEL*dt+1e-9);
  assert.ok(first.headingRate<lock/4); // first frame is far from full lock
  let angle=0,rate=0,frames=0;
  while(rate<lock-1e-9&&frames<120){({angle,headingRate:rate}=stepHeading(angle,rate,lock,dt));frames++;}
  assert.ok(frames>=6&&frames<=18,`full lock in ${frames} frames (~0.1-0.3s)`);
  // Symmetric unwind: held 60 frames then released, total angle matches the
  // old instant-lock model (60 frames at full rate) once the rate settles.
  let a2=0,r2=0;
  for(let i=0;i<60;i++)({angle:a2,headingRate:r2}=stepHeading(a2,r2,lock,dt));
  for(let i=0;i<60&&r2>0;i++)({angle:a2,headingRate:r2}=stepHeading(a2,r2,0,dt));
  assert.ok(Math.abs(a2-lock*1)<0.05,`total angle ${a2} vs ${lock}`);
  let r=rate;for(let i=0;i<30;i++)r=stepHeading(0,r,-lock,dt).headingRate;
  assert.ok(r<-lock/2);
  // Target steering never overshoots and leaves no residual spin.
  const arrived=stepHeading(0,lock,lock,dt,0.01);
  assert.ok(Math.abs(arrived.angle)<=0.01+1e-9);assert.ok(arrived.headingRate<=0.01/dt);
  // Bigger worms (accelScale<1) wind up slower.
  assert.ok(stepHeading(0,0,lock,dt,Infinity,0.5).headingRate<first.headingRate);
});

test('sharp turn keeps segment spacing and bends within the curvature cap',()=>{
  const g=game();
  advance(g,{steer:1,drift:true},150); // sustained hard drift turn
  const body=g.player.body;
  assert.ok(Math.abs(g.player.headingRate)>1);
  for(let i=1;i<body.length;i++){
    const spacing=Math.hypot(body[i].x-body[i-1].x,body[i].z-body[i-1].z);
    assert.ok(spacing>0.5&&spacing<1.3,`segment ${i} spacing ${spacing}`);
    if(i>1){
      const prev=Math.atan2(body[i-1].z-body[i-2].z,body[i-1].x-body[i-2].x);
      const dir=Math.atan2(body[i].z-body[i-1].z,body[i].x-body[i-1].x);
      assert.ok(Math.abs(angleDiff(dir,prev))<=MAX_SEGMENT_BEND+1e-6,`segment ${i} fold`);
    }
  }
  // The chain really curves (S/arc), it does not translate as a rigid bar:
  // tail direction differs clearly from head direction mid-turn.
  assert.ok(Math.abs(g.player.tailSlip)>0.25);
  // limitBend clamps folds but passes normal bends through.
  assert.ok(Math.abs(limitBend(0,2.5)-MAX_SEGMENT_BEND)<1e-9);
  assert.equal(limitBend(0,0.1),0.1);
});

test('cut-off eligibility needs size advantage plus a hard turn or drift',()=>{
  const prey={mass:10};
  assert.equal(cutoffEligible({mass:20,headingRate:CUTOFF_MIN_HEADING_RATE},prey),true);
  assert.equal(cutoffEligible({mass:20,drifting:true,headingRate:0},prey),true);
  assert.equal(cutoffEligible({mass:20,headingRate:0.5},prey),false); // cruising
  assert.equal(cutoffEligible({mass:12,drifting:true},prey),false);  // too small
});

test('swept head path hits the flank, not the neck, and cannot tunnel',()=>{
  // Attacker body runs along +x; prey head sweeps across it between frames.
  const body=Array.from({length:12},(_,i)=>({x:i*0.94,z:0,diveDepth:0}));
  assert.equal(headSweptHitsBody(6,-2,6,2,body,0.9),true);   // crosses flank
  assert.equal(headSweptHitsBody(6,-2,6,-1.2,body,0.9),false); // stops short
  assert.equal(headSweptHitsBody(0.5,-2,0.5,2,body,0.9),false); // head/neck skipped
  const submerged=body.map(p=>({...p,diveDepth:5}));
  assert.equal(headSweptHitsBody(6,-2,6,2,submerged,0.9,undefined,1.1),false);
  assert.equal(segmentSegmentDistSq(0,-1,0,1,-1,0,1,0),0); // crossing segments
});

test('in game: drifting across a smaller rival path cuts it off',()=>{
  const g=createGame({aiCount:1,foodCount:0,worldSize:450});g.status='playing';
  const p=g.player,b=g.worms[1];
  p.mass=60;p.size=1.6;
  // Rival head just ahead-left of the player's flank, moving into it; the
  // player's mouth is far from the rival body, so only a cut-off can kill.
  Object.assign(b,{x:p.x+4,z:p.z+1.2,mass:10,size:.8,invulnerable:0,angle:-Math.PI/2,vx:0,vz:-16,headingRate:0});
  b.body=Array.from({length:12},(_,i)=>({x:b.x,z:b.z+i*.8,diveDepth:0}));
  p.body=Array.from({length:20},(_,i)=>({x:p.x-i*.94,z:p.z,diveDepth:0}));
  g.elapsed=60;
  // Not turning hard yet: no cut-off on the first frames of contact.
  updateGame(g,{x:1,z:0},1/60);
  assert.ok(b.alive);
  // Now drift-turn hard across its path until the flank blocks the head.
  let died=false;
  for(let i=0;i<90&&b.alive;i++){updateGame(g,{steer:1,drift:true},1/60);}
  died=!b.alive;
  assert.ok(died,'cut-off should kill the smaller rival');
  assert.ok(g.events.some(e=>e.type==='death'&&e.id===b.id)||died);
});

test('gameplay wires steering inertia, bend limit and cut-off',()=>{
  const src=readFileSync(new URL('../src/gameplay.js',import.meta.url),'utf8');
  assert.match(src,/from '\.\/steering\.js'/);
  assert.match(src,/stepHeading\(/);
  assert.match(src,/limitBend\(/);
  assert.match(src,/cutoffEligible\(/);
  assert.match(src,/headSweptHitsBody\(/);
  assert.match(src,/headingRate:0/);
});
