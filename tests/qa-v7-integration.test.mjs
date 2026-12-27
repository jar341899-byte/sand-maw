import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createGame,updateGame} from '../src/gameplay.js';
import {terrainHeight} from '../src/terrain.js';
import {createWormV3} from '../src/worm-v3.js';
import {createRiderV3} from '../src/rider-v3.js';
import {installRiderReadability} from '../src/rider-readability.js';
import {createCinematicLighting} from '../src/cinematic-lighting.js';
import {billboardBounds,selectVisibleLabels,overlaps} from '../src/label-layout.js';

// Joint regression: all new rendering work must remain observational. Run the
// same real deterministic game twice, exercise the V7 rendering modules on one,
// and compare simulation after a whole dive/drift/return-to-surface sequence.
test('SM-005 rendering improvements jointly preserve deterministic controls and submersion',()=>{
  const opts={seed:14261226,aiCount:0,foodCount:0,worldSize:1000};
  const observed=createGame(opts),control=createGame(opts);
  observed.status=control.status='playing';
  const rider=createRiderV3(),worm=createWormV3(observed.player,{quality:'high',own:true});
  const scene=new THREE.Group(),mount=new THREE.Group();scene.add(mount,worm.group);mount.add(rider.group);
  const lighting=createCinematicLighting(terrainHeight);
  const camera=new THREE.PerspectiveCamera(64,390/844,.12,450);
  camera.updateProjectionMatrix();
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  let bank=0,buried=false,surfaced=false,labelsChecked=0,contactsChecked=0;
  try{
    assert.ok(installRiderReadability(rider.group)>0);
    lighting.attach(scene);
    assert.ok(!worm.mesh.material.customProgramCacheKey().includes('rider-bounce'), 'rider light must not modify worm material');
    for(let i=0;i<430;i++) {
      const input=i<60?{}:i<110?{steer:1,drift:true}:i<280?{dive:true}:{};
      updateGame(observed,input,1/60);updateGame(control,input,1/60);
      if(i%15!==0)continue;
      const w=observed.player,body=w.body,r=w.size||1,target=Math.max(1.25,r*1.6);
      const previous=JSON.stringify(observed);
      // Mount at the sampled physical path position, not at an imaginary head.
      let cursor=1,travel=0,f=1;
      for(;cursor<body.length-1;cursor++){
        const len=Math.hypot(body[cursor].x-body[cursor-1].x,body[cursor].z-body[cursor-1].z);
        if(travel+len>=target){f=clamp((target-travel)/Math.max(.001,len),0,1);break;}travel+=len;
      }
      const a=body[cursor-1],b=body[Math.min(cursor,body.length-1)],x=THREE.MathUtils.lerp(a.x,b.x,f),z=THREE.MathUtils.lerp(a.z,b.z,f);
      const ground=terrainHeight(x,z),depth=THREE.MathUtils.lerp(a.diveDepth||0,b.diveDepth||0,f),lift=Math.min(.18,r*.13)*(1-.4*Math.min(1,Math.abs(bank)/.65));
      const y=ground+r*1.01+lift-depth+Math.max(0,w.jumpHeight||0)*Math.pow(1-(cursor-1+f)/Math.max(1,body.length-1),1.55);
      bank=THREE.MathUtils.lerp(bank,clamp((w.driftAngle||w.tailSlip||0)*(w.drifting?.66:.45),-.78,.78),.28);
      mount.position.set(x,y,z);mount.rotation.set(0,-Math.atan2(a.z-b.z,a.x-b.x),0,'YXZ');mount.rotateX(bank);
      rider.update({time:i/60,bank,drifting:w.drifting,airborne:w.airborne,boosting:w.boosting,diving:w.diving});
      worm.update(w,terrainHeight,1/60);
      if(y+1.85>ground){rider.anchorToWorm(worm.mesh);contactsChecked+=rider.getRiderMetrics().hookContacts.filter(h=>h.anchored).length;}
      // Reproduce overlapping candidate labels with the current perspective.
      const labelCandidates=[0,.09,.8].map((dx,id)=>({id:String(id),distance:10+id,danger:id===1,bounds:billboardBounds({x:dx,y:.1,z:-9},1,.3,camera.projectionMatrix.elements,390,844,camera.near,camera.far)}));
      const selected=selectVisibleLabels(labelCandidates,390,844);
      for(let j=0;j<selected.length;j++)for(let k=j+1;k<selected.length;k++)assert.ok(!overlaps(selected[j].bounds,selected[k].bounds,5));
      assert.ok(selected.some(l=>l.id==='1'));labelsChecked++;
      if(w.diveState==='submerged'&&depth>3){
        const g=worm.mesh.geometry,idx=g.index.array,pos=g.attributes.position;
        // Active surface vertices must remain below terrain after the material change.
        let max=-Infinity;
        for(let j=0;j<g.drawRange.count;j+=11){const q=idx[j];max=Math.max(max,pos.getY(q)-terrainHeight(pos.getX(q),pos.getZ(q)));}
        if(max<-.5)buried=true;
      }
      if(buried&&w.diveState==='surface')surfaced=true;
      assert.equal(JSON.stringify(observed),previous,'visual update changed gameplay state');
      assert.deepEqual(observed,control,'visualized and control simulation diverged');
    }
    assert.ok(buried&&surfaced,'full submersion and recovery witnessed');
    assert.ok(labelsChecked>20&&contactsChecked>15,'joint visual interactions exercised');
  }finally{rider.dispose();worm.dispose();lighting.dispose();}
});
