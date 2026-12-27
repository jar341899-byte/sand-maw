import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const js=readFileSync(new URL('../src/ui.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/ui.css',import.meta.url),'utf8');
test('menu instructions are split into unbreakable segments (no orphan CJK chars)',()=>{
  const segs=js.match(/<span class="sm-seg">[^<]+<\/span>/g)||[];
  assert.ok(segs.length>=10);
  assert.ok(!js.includes("A/D 转向 · SPACE"));
  assert.match(css,/\.sm-seg\s*\{[^}]*white-space:nowrap/);
  assert.match(css,/\.sm-menu-copy[^{]*\{[^}]*text-wrap:balance/);
});
test('SURGE sub-label never wraps on touch layouts',()=>{
  assert.match(js,/<small><span class="sm-key-hint">SPACE · <\/span>双击跃击<\/small>/);
  assert.match(css,/\.sm-key-hint\s*\{display:none;\}/);
  assert.match(css,/\.sm-boost small\s*\{[^}]*white-space:nowrap/);
  assert.match(css,/\.sm-action b,\.sm-action small\s*\{[^}]*white-space:nowrap/);
});
test('view label keeps its own space and the C badge cannot overlay it',()=>{
  assert.match(css,/\.sm-view-btn>span\s*\{[^}]*flex:0 0 auto[^}]*white-space:nowrap/);
  assert.match(css,/\.sm-view-btn>kbd\s*\{[^}]*position:static/);
  assert.match(css,/\.sm-view-btn>kbd\s*\{display:none;\}/);
  assert.match(css,/\.sm-joystick>span\s*\{[^}]*white-space:nowrap/);
});
