import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createRiderV3,wormSurfaceAt} from '../src/rider-v3.js';
import {createGame,updateGame} from '../src/gameplay.js';
import {createWormV3} from '../src/worm-v3.js';
import {terrainHeight} from '../src/terrain.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
test('hook anchor follows actual top triangle and rejects off-mesh coordinates',()=>{
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute([0,2,0, 1,3,0, 0,2,1,0,0,0,1,0,0,0,0,1],3));
 g.setIndex([0,1,2,3,4,5]);g.setDrawRange(0,6);
 assert.ok(Math.abs(wormSurfaceAt(g,.2,.2)-2.2)<1e-6);
 assert.equal(wormSurfaceAt(g,1,1),null);g.dispose();
});
test('both grip-anchored hooks follow the living worm skin through straight riding, drift, and emerge',()=>{
 const state=createGame({seed:14261226,aiCount:0,foodCount:0,worldSize:1000});
 state.status='playing';
 const rider=createRiderV3(),skin=createWormV3(state.player,{quality:'high',own:true});
 const mount=new THREE.Group();mount.add(rider.group);
 let bank=0,anchored=0,sampled=0,maxError=0,minReach=2,maxReach=0,feet=0,feetAnchored=0,minFootScale=2,maxFootScale=0,maxFootError=0;
 try{
  for(let frame=0;frame<360;frame++){
   const t=frame/60,input=frame<90?{}:frame<180?{steer:1,drift:true}:frame<240?{dive:true}:frame<300?{}:{steer:-1,drift:true};
   updateGame(state,input,1/60);
   if(frame%3!==0)continue;
   const w=state.player,body=w.body,r=w.size||1,dTarget=Math.max(1.25,r*1.6);
   let i=1,d=0,f=1;
   for(;i<body.length-1;i++){
     const seg=Math.hypot(body[i].x-body[i-1].x,body[i].z-body[i-1].z);
     if(d+seg>=dTarget){f=clamp((dTarget-d)/Math.max(.001,seg),0,1);break;}d+=seg;
   }
   const a=body[Math.max(0,i-1)],b=body[Math.min(i,body.length-1)];
   const x=mix(a.x,b.x,f),z=mix(a.z,b.z,f),depth=mix(a.diveDepth||0,b.diveDepth||0,f),ground=terrainHeight(x,z);
   const lift=Math.min(.18,r*.13)*(1-.4*Math.min(1,Math.abs(bank)/.65));
   const y=ground+r*1.01+lift-depth+Math.max(0,w.jumpHeight||0)*Math.pow(1-(i-1+f)/Math.max(1,body.length-1),1.55);
   bank=mix(bank,clamp((w.driftAngle||w.tailSlip||0)*(w.drifting?.66:.45),-.78,.78),.28);
   mount.position.set(x,y,z);mount.rotation.set(0,-Math.atan2(a.z-b.z,a.x-b.x),0,'YXZ');mount.rotateX(bank);
   rider.update({time:t,bank,drifting:w.drifting,airborne:w.airborne,boosting:w.boosting,diving:w.diving});
   skin.update(w,terrainHeight,1/60);
   if(y+1.85<=ground)continue;
   rider.anchorToWorm(skin.mesh);
   const contactStats=rider.getRiderMetrics();
   for(const foot of contactStats.footContacts){
     feet++;if(!foot.anchored)continue;feetAnchored++;
     const [px,py,pz]=foot.sole,surface=wormSurfaceAt(skin.mesh.geometry,px,pz);
     assert.ok(surface!==null,'anchored boot sole projects onto current skin');
     assert.ok(Math.abs(py-surface-.025)<1e-4);
     maxFootError=Math.max(maxFootError,Math.abs(py-surface-.025));
     minFootScale=Math.min(minFootScale,foot.scale);maxFootScale=Math.max(maxFootScale,foot.scale);
   }
   for(const hook of contactStats.hookContacts){
     sampled++;if(!hook.anchored)continue;anchored++;
     const [px,py,pz]=hook.tip,surface=wormSurfaceAt(skin.mesh.geometry,px,pz);
     assert.ok(surface!==null,'anchored tip projects to actual current worm mesh');
     assert.ok(Math.abs(py-surface-.010)<1e-4,'hook remains seated to shell surface');
     assert.ok(hook.error<1e-5,'tip reached selected point');
     maxError=Math.max(maxError,Math.abs(py-surface-.010));
     minReach=Math.min(minReach,hook.reach);maxReach=Math.max(maxReach,hook.reach);
   }
  }
  console.log('dynamic grip contact', {anchored,sampled,maxError,minReach,maxReach,feet,feetAnchored,minFootScale,maxFootScale,maxFootError});
  assert.ok(anchored/sampled>.97,'both hooks keep reliable contact across surface motion');
  assert.ok(feetAnchored/feet>.98,'both boots plant through ordinary motion');
 }finally{rider.dispose();skin.dispose();}
});
