import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bakeDuneHorizon,CINEMA_SUN} from '../src/cinematic-lighting.js';
import {terrainHeight} from '../src/terrain.js';

function decode(atlas,x,z){
 const ix=Math.floor((x/atlas.extent+.5)*atlas.n),iz=Math.floor((z/atlas.extent+.5)*atlas.n),k=(iz*atlas.n+ix)*4;
 const v=atlas.bytes[k]*256+atlas.bytes[k+1];
 return v/65535*32-16;
}

test('directional occlusion has no painted shadow on a flat plane',()=>{
 const a=bakeDuneHorizon(()=>0,192,128);
 assert.equal(a.metrics.shadowedGroundFraction,0);
 assert.ok(decode(a,0,0)<0);
});

test('heightfield blocker is visible from behind at ground, cleared above it',()=>{
 const a=bakeDuneHorizon((x,z)=>x>-24&&x<-11?7:0,192,384);
 assert.ok(decode(a,0,0)>2);
 assert.ok(decode(a,0,0)<6);
 assert.ok(decode(a,-40,0)<0);
});

test('actual desert has physically meaningful bounded directional shadow coverage',()=>{
 const a=bakeDuneHorizon(terrainHeight,192);
 const b=bakeDuneHorizon(terrainHeight,192);
 assert.equal(a.bytes.length,384*384*4);
 assert.deepEqual(a.bytes,b.bytes);
 assert.ok(a.metrics.shadowedGroundFraction>.04&&a.metrics.shadowedGroundFraction<.25);
 assert.ok(a.metrics.maxBlockerRise>1&&a.metrics.maxBlockerRise<4);
 assert.ok(CINEMA_SUN.y>0&&a.metrics.raySamples>=20);
});
