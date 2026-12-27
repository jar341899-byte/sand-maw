import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stageLabel,rankLabel} from '../src/hud-status.js';
const js=readFileSync(new URL('../src/ui.js',import.meta.url),'utf8');

test('death overrides movement phase in stage label',()=>{
  // Last-frame flags may still say boosting/diving when the player dies.
  assert.equal(stageLabel('dead',{alive:false,boosting:true}),'已死亡 · 对局结束');
  assert.equal(stageLabel('dead',{alive:true,diveState:'submerged',diveDepth:2}),'已死亡 · 对局结束');
  assert.equal(stageLabel('playing',{alive:false,drifting:true}),'已死亡 · 对局结束');
  assert.equal(stageLabel('won',{alive:true}),'沙海霸主 · 对局结束');
});

test('alive stage labels unchanged',()=>{
  assert.equal(stageLabel('playing',{alive:true}),'骑乘中');
  assert.equal(stageLabel('playing',{alive:true,boosting:true}),'冲刺');
  assert.equal(stageLabel('playing',{alive:true,drifting:true,boosting:true}),'漂移');
  assert.equal(stageLabel('playing',{alive:true,diveState:'submerged',diveDepth:1}),'沙下潜行 · 深 5m');
  assert.equal(stageLabel('paused',{alive:true}),'骑乘中');
});

test('rank label shows game over after death instead of — / N',()=>{
  assert.equal(rankLabel('dead',{alive:false},-1,17),'对局结束');
  assert.equal(rankLabel('playing',{alive:false},-1,17),'对局结束');
  assert.equal(rankLabel('won',{alive:true},0,1),'对局结束');
  assert.equal(rankLabel('playing',{alive:true},5,16),'#6 / 16');
  assert.equal(rankLabel('playing',{alive:true},-1,16),'— / 16');
});

test('ui wires stage/rank through hud-status helpers',()=>{
  assert.match(js,/el\.stage\.textContent=stageLabel\(mode,player\)/);
  assert.match(js,/el\.rankTotal\.textContent=rankLabel\(mode,player,index,worms\.length\)/);
});
