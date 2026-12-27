import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createDesertV3} from '../src/desert-v3.js';

test('submerged surface wake stays separate from trenches and bursts de-duplicate/reset',()=>{
 const scene=new THREE.Scene(), desert=createDesertV3({scene,terrainHeight:()=>0,worldSize:192});
 const hero={id:'player',size:2,x:0,z:0,angle:0,alive:true,diveState:'surface',diveProgress:0,diveDepth:0,body:[]};
 const g={player:hero,worms:[hero],status:'playing',elapsed:1,events:[]};
 const update=()=>{g.elapsed+=.06;hero.x+=.65;desert.update(g,null,.06)};
 update();update();update();assert.ok(desert.metrics().traceStamps>0);
 const before=desert.metrics().traceStamps;
 Object.assign(hero,{diveState:'entering',diveProgress:.22,diveDepth:.8});g.events=[{id:'player',type:'dive-enter',x:hero.x,z:hero.z}];
 update();assert.equal(desert.metrics().activeSwells,1);assert.equal(desert.metrics().sandBursts,1);assert.ok(desert.metrics().activeSpray>0);
 desert.update(g,null,.01);assert.equal(desert.metrics().sandBursts,1);
 g.events=[];Object.assign(hero,{diveState:'submerged',diveProgress:1,diveDepth:4});
 const trenches=desert.metrics().traceStamps;
 for(let i=0;i<18;i++)update();
 assert.ok(desert.metrics().wakeStamps>0);assert.equal(desert.metrics().traceStamps,trenches);
 const tile=desert.group.children.find(v=>v.name.startsWith('v3-physical-dune-tile'));
 const tracks=tile.material.onBeforeCompile;assert.equal(typeof tracks,'function');
 Object.assign(hero,{diveState:'emerging',diveProgress:.3,diveDepth:1.2});g.events=[{id:'player',type:'dive-surface',x:hero.x,z:hero.z}];
 update();assert.equal(desert.metrics().sandBursts,2);
 Object.assign(hero,{diveState:'surface',diveProgress:0,diveDepth:0});g.events=[{id:'player',type:'dive-exit',x:hero.x,z:hero.z}];
 update();assert.equal(desert.metrics().activeSwells,0);assert.equal(desert.metrics().sandBursts,3);
 desert.reset();assert.equal(desert.metrics().wakeStamps,0);assert.equal(desert.metrics().traceStamps,0);assert.equal(desert.metrics().sandBursts,0);assert.equal(desert.metrics().activeSwells,0);assert.equal(desert.metrics().dustBillboards,0);assert.equal(desert.metrics().activeSpray,0);
 desert.dispose();assert.equal(scene.children.length,0);
});
