import {test} from 'node:test';
import assert from 'node:assert/strict';
import {QUALITY_KEY,loadQualityPreference,saveQualityPreference,resolveQualityPreference,SFX_KEY,loadSfxPreference,saveSfxPreference,sfxViewState} from '../src/prefs.js';
const mem=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v))};};
const q=s=>new URLSearchParams(s);
test('quality choice persists across reloads',()=>{
  const st=mem();
  assert.equal(resolveQualityPreference(q(''),st),'high');
  for(const v of ['medium','compat','ultra','high']){
    assert.equal(saveQualityPreference(v,st),true);
    assert.equal(resolveQualityPreference(q(''),st),v);
  }
});
test('invalid saved values are ignored',()=>{
  const st=mem();st.setItem(QUALITY_KEY,'bogus');
  assert.equal(loadQualityPreference(st),null);
  assert.equal(resolveQualityPreference(q(''),st),'high');
  assert.equal(saveQualityPreference('bogus',st),false);
  assert.equal(st.getItem(QUALITY_KEY),'bogus');
});
test('URL params override saved choice',()=>{
  const st=mem();saveQualityPreference('medium',st);
  assert.equal(resolveQualityPreference(q('compat=1'),st),'compat');
  assert.equal(resolveQualityPreference(q('quality=ultra'),st),'ultra');
  assert.equal(resolveQualityPreference(q('quality=nope'),st),'medium');
});
test('unavailable or throwing storage falls back to default',()=>{
  const bad={getItem(){throw new Error('denied');},setItem(){throw new Error('denied');}};
  assert.equal(resolveQualityPreference(q(''),bad),'high');
  assert.equal(saveQualityPreference('medium',bad),false);
  assert.equal(resolveQualityPreference(q(''),null),'high');
});
test('sfx preference defaults on and persists off/on',()=>{
  const st=mem();
  assert.equal(loadSfxPreference(st),true);
  assert.equal(saveSfxPreference(false,st),true);
  assert.equal(st.getItem(SFX_KEY),'0');
  assert.equal(loadSfxPreference(st),false);
  saveSfxPreference(true,st);
  assert.equal(loadSfxPreference(st),true);
});
test('sfx storage failure falls back to enabled',()=>{
  const bad={getItem(){throw new Error('x');},setItem(){throw new Error('x');}};
  assert.equal(loadSfxPreference(bad),true);
  assert.equal(saveSfxPreference(false,bad),false);
});
test('sfx view state: aria-pressed/label/text all derive from the real switch',()=>{
  assert.deepEqual(sfxViewState(true),{pressed:'true',label:'关闭音效',text:'SFX ON',muted:false});
  assert.deepEqual(sfxViewState(false),{pressed:'false',label:'开启音效',text:'SFX OFF',muted:true});
});
