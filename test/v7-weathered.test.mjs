import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame,updateGame} from '../src/gameplay.js';
import {terrainHeight} from '../src/terrain.js';
import {createWormV3} from '../src/worm-v3.js';

const stats=(bytes,stride=4,channel=0)=>{
  let n=0,sum=0,squared=0,min=Infinity,max=-Infinity;
  for(let i=channel;i<bytes.length;i+=stride){const x=bytes[i];assert.ok(Number.isFinite(x));n++;sum+=x;squared+=x*x;min=Math.min(min,x);max=Math.max(max,x);}
  return {mean:sum/n,std:Math.sqrt(Math.max(0,squared/n-(sum/n)**2)),min,max};
};

test('SM-003 dry weathered hide uses measured PBR variation and bounded organic annuli',()=>{
  const game=createGame({seed:14261226,aiCount:0,foodCount:0,worldSize:1000});game.status='playing';
  for(let i=0;i<150;i++)updateGame(game,{},1/60);
  const w=game.player,view=createWormV3(w,{quality:'high',own:true});
  try{
    view.update(w,terrainHeight,1/60);
    const m=view.mesh.material,g=view.mesh.geometry,p=g.attributes.position,c=g.attributes.color;
    assert.ok(m.isMeshPhysicalMaterial);assert.ok(m.specularIntensity<=.5);assert.equal(m.clearcoat,0);assert.equal(m.metalness,0);assert.ok(m.roughness>=.98);
    const pigment=stats(m.map.image.data),rough=stats(m.roughnessMap.image.data),normal=stats(m.normalMap.image.data);
    assert.ok(pigment.std>20,'fallback albedo has multi-scale pigment and fractures');
    assert.ok(rough.mean>235 && rough.min>=190 && rough.std>6,'dry roughness field remains spatially varied');
    assert.ok(normal.std>10,'normal field retains relief detail');
    const vertexCount=(g.drawRange.count/(view.metrics().sides*6)+1)*(view.metrics().sides+1);
    const active=c.array.slice(0,vertexCount*3),colors=stats(active,3);
    assert.ok(colors.std>.11 && colors.min>.3 && colors.max<1.4,'large-scale pigmentation does not repeat every three rings');
    const span=new Float32Array(p.array.slice(0,vertexCount*3));
    assert.ok(span.every(Number.isFinite));
    assert.ok(view.metrics().triangles<=20_000,'starter worm triangle budget unchanged');
    // Position and pigment stay intrinsic to the same path; repeated updates
    // must not shimmer, change identity or drift the silhouette.
    view.update(w,terrainHeight,1/60);
    assert.deepEqual(p.array.slice(0,vertexCount*3),span);
    assert.deepEqual(c.array.slice(0,vertexCount*3),active);
  }finally{view.dispose();}
});
