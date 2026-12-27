import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {billboardBounds,overlaps,selectVisibleLabels} from '../src/label-layout.js';
const rect=(left,top,w=54,h=16)=>({left,top,right:left+w,bottom:top+h});
const candidate=(id,bounds,distance=20,danger=false)=>({id,bounds,distance,danger});
const ids=items=>items.map(x=>x.id);
function assertSeparated(items,gap=5){
  for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++)assert.equal(overlaps(items[i].bounds,items[j].bounds,gap),false);
}
test('near-identical nearby labels: keep threat, suppress lower priority and keep separated tag',()=>{
  const rows=[candidate('MAW11',rect(300,180),10),candidate('MAW12',rect(312,184),12,true),candidate('MAW13',rect(415,180),18)];
  const visible=selectVisibleLabels(rows,1363,936);
  assert.deepEqual(ids(visible),['MAW12','MAW13']);assertSeparated(visible);
});
test('when threats are equal, nearest wins, exact ties are deterministic, stable bonus avoids flicker',()=>{
  const bounds=rect(100,100);const rows=[candidate('b',bounds,8),candidate('a',bounds,8)];
  assert.deepEqual(ids(selectVisibleLabels(rows,400,600)),['a']);
  assert.deepEqual(ids(selectVisibleLabels([...rows].reverse(),400,600)),['a']);
  assert.deepEqual(ids(selectVisibleLabels([candidate('b',bounds,8.2),candidate('a',bounds,8)],400,600,{previous:new Set(['b'])})),['b']);
  assert.deepEqual(ids(selectVisibleLabels([candidate('b',bounds,9.2),candidate('a',bounds,8)],400,600,{previous:new Set(['b'])})),['a']);
});
test('narrow viewport clips offscreen labels instead of showing partial text',()=>{
  const visible=selectVisibleLabels([candidate('left',rect(3,40)),candidate('right',rect(150,40)),candidate('bottom',rect(80,380)),candidate('top',rect(60,-3)),candidate('safe',rect(72,65))],190,400);
  assert.deepEqual(ids(visible),['safe']);
});
test('separated tags remain normally visible and input is not mutated',()=>{
  const rows=[candidate('a',rect(12,12)),candidate('b',rect(71,12)),candidate('c',rect(71,33))];
  const original=structuredClone(rows);const selected=selectVisibleLabels(rows,280,160);
  assert.deepEqual(ids(selected),['a','b','c']);assert.deepEqual(rows,original);assertSeparated(selected);
});
test('projection agrees with actual perspective camera billboard corners in desktop and portrait',()=>{
  for(const [width,height] of [[1363,936],[390,844],[844,390]]){
    const camera=new THREE.PerspectiveCamera(width<height?64:58,width/height,.12,450);
    camera.position.set(2,3,-5);camera.lookAt(9,1,7);camera.rotateZ(.14);camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    const pos=new THREE.Vector3(7,2,3).applyMatrix4(camera.matrixWorldInverse);
    const b=billboardBounds(pos,3,.75,camera.projectionMatrix.elements,width,height,camera.near,camera.far);
    const corners=[];
    for(const dx of [-1.5,1.5])for(const dy of [-.375,.375]){
      const v=pos.clone().add(new THREE.Vector3(dx,dy,0)).applyMatrix4(camera.projectionMatrix);
      corners.push({x:(v.x+1)*width/2,y:(1-v.y)*height/2});
    }
    assert.ok(Math.abs(b.left-Math.min(...corners.map(c=>c.x)))<1e-8);
    assert.ok(Math.abs(b.right-Math.max(...corners.map(c=>c.x)))<1e-8);
    assert.ok(Math.abs(b.top-Math.min(...corners.map(c=>c.y)))<1e-8);
    assert.ok(Math.abs(b.bottom-Math.max(...corners.map(c=>c.y)))<1e-8);
    assert.equal(billboardBounds({x:0,y:0,z:1},3,.75,camera.projectionMatrix.elements,width,height,.12,450),null);
  }
});
test('moving labels remain non-overlapping throughout desktop and narrow re-layout',()=>{
  for(const [width,height] of [[1363,936],[390,844]]){
    let previous=new Set();
    for(let t=0;t<240;t++){
      const rows=Array.from({length:16},(_,i)=>candidate(String(i),rect(width/2+Math.sin(t/37+i)*110-40,height/2+Math.cos(t/42+i)*55,60,18),12+i+(Math.sin(t/10+i)),i%4===0));
      const accepted=selectVisibleLabels(rows,width,height,{previous});assertSeparated(accepted);
      for(const {bounds:b} of accepted)assert.ok(b.left>=5&&b.top>=5&&b.right<=width-5&&b.bottom<=height-5);
      previous=new Set(ids(accepted));
    }
  }
});
