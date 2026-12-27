import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createToastState,showToastState,clearToastState,tickToastState,TOAST_EMERGE_MS,TOAST_DEFAULT_MS} from '../src/toast.js';
const js=readFileSync(new URL('../src/ui.js',import.meta.url),'utf8');
test('surfacing toast expires quickly and never outlives the emerge phase',()=>{
  const t=createToastState();
  showToastState(t,'正在浮出沙面','jump',1000,{tag:'dive-surface',duration:TOAST_EMERGE_MS});
  tickToastState(t,1300,{diveState:'emerging'});assert.equal(t.visible,true);
  tickToastState(t,1350,{diveState:'surface'});assert.equal(t.visible,false);assert.equal(t.message,'');
  showToastState(t,'正在浮出沙面','jump',2000,{tag:'dive-surface',duration:TOAST_EMERGE_MS});
  tickToastState(t,2000+TOAST_EMERGE_MS+1,{diveState:'emerging'});assert.equal(t.visible,false);
});
test('default toasts keep 1.6s lifetime and clear resets everything',()=>{
  const t=createToastState();showToastState(t,'破沙而出','jump',0);
  tickToastState(t,TOAST_DEFAULT_MS-1,{diveState:'surface'});assert.equal(t.visible,true);
  tickToastState(t,TOAST_DEFAULT_MS+1,{diveState:'surface'});assert.equal(t.visible,false);
  showToastState(t,'x','eat',0);clearToastState(t);assert.equal(t.visible,false);assert.equal(t.message,'');assert.equal(t.tag,'');assert.equal(t.until,0);
});
test('ui clears toast on mode change, death, restart (new player) and dive-exit',()=>{
  assert.match(js,/if\(changed\) \{ resetInput\(\); clearToast\(\); \}/);
  assert.match(js,/event\.type==='death'\) \{audio\.sound\('death'\); clearToast\(\);\}/);
  assert.match(js,/toastPlayer !== player/);
  assert.match(js,/event\.type==='dive-exit'/);
  assert.match(js,/tag:'dive-surface'/);
});
