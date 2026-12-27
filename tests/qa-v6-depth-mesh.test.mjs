import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame,updateGame} from '../src/gameplay.js';
import {createWormV3} from '../src/worm-v3.js';
import {terrainHeight} from '../src/terrain.js';

test('actual production cinematic mesh follows head-to-tail depth, disappears under terrain and emerges',()=>{
  const state=createGame({seed:14261226,aiCount:0,foodCount:0,worldSize:1000});
  state.status='playing';
  const hero=state.player, visual=createWormV3(hero,{quality:'high',own:true});
  const step=(input,n)=>{for(let i=0;i<n;i++)updateGame(state,input,1/60);visual.update(hero,terrainHeight,1/60);};
  const heights=()=>{
    const g=visual.mesh.geometry,p=g.attributes.position,index=g.index.array;
    let count=0;
    for(let i=0;i<g.drawRange.count;i++)count=Math.max(count,index[i]+1);
    const values=[];
    for(let i=0;i<count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const h=y-terrainHeight(x,z);assert.ok(Number.isFinite(h));values.push(h);
    }
    return values;
  };
  try{
    step({},30);
    assert.ok(Math.max(...heights())>.5,'surface mesh visible above actual terrain');
    step({dive:true},20);
    const entering=heights();
    assert.ok(Math.max(...entering.slice(0,visual.metrics().sides+1))<0,'head has physically descended');
    assert.ok(Math.max(...entering)>.1,'following body still above sand during entry');
    step({dive:true},150);
    assert.equal(hero.diveState,'submerged');
    assert.ok(Math.max(...heights())<-.8,'every active mesh vertex clears even a displaced trench');
    step({},180);
    assert.equal(hero.diveState,'surface');
    assert.ok(Math.max(...heights())>.5,'visible geometry restored when surfacing');
  } finally {visual.dispose();}
});
