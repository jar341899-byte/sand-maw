import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPICE, chainPoint, spiceSize, spicePulse, haloPlan, pickupBurst, hudPopScale, HUD_POP_MS } from '../src/spice-glow.js';
import { createGame, updateGame } from '../src/gameplay.js';

const src = name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

test('chain points form an arc string inside the cluster radius', () => {
  const c = { x: 10, z: -4 };
  const pts = [0, 0.25, 0.5, 0.75, 1].map(u => chainPoint(c, 0.7, u));
  for (const p of pts) assert.ok(Math.hypot(p.x - c.x, p.z - c.z) <= 8.01);
  // Ends are far apart (a string, not a blob) and the centre bows sideways.
  assert.ok(Math.hypot(pts[4].x - pts[0].x, pts[4].z - pts[0].z) > 11);
  // S-curve: quarter points bow to opposite sides of the chord.
  const side = p => {
    const ax = pts[4].x - pts[0].x, az = pts[4].z - pts[0].z;
    return (ax * (p.z - pts[0].z) - az * (p.x - pts[0].x)) / Math.hypot(ax, az);
  };
  assert.ok(Math.abs(side(pts[1])) > 1.2 && Math.abs(side(pts[3])) > 1.2);
  assert.ok(side(pts[1]) * side(pts[3]) < 0, 'opposite bows');
  // Worst-case jitter still stays inside the cluster radius.
  for (const u of [0, 0.5, 1]) for (const j of [-1, 1]) {
    const p = chainPoint(c, 2.1, u, j, j);
    assert.ok(Math.hypot(p.x - c.x, p.z - c.z) <= 8.01, `u=${u} j=${j}`);
  }
});

test('spawned food mostly strings along cluster chains', () => {
  const g = createGame({ seed: 97, aiCount: 0, foodCount: 280 });
  assert.equal(g.foodClusters.length, SPICE.clusterCount);
  assert.ok(g.foodClusters.every(c => Number.isFinite(c.angle)));
  const inCluster = g.food.slice(28).filter(f =>
    g.foodClusters.some(c => Math.hypot(f.x - c.x, f.z - c.z) <= 8.01));
  assert.ok(inCluster.length > (g.food.length - 28) * 0.65);
});

test('glow is emissive-led and halo survives every quality tier', () => {
  assert.ok(SPICE.emissiveIntensity >= 1.0, 'readable on shadow faces');
  for (const q of ['high', 'medium', 'low', 'ultra']) {
    const h = haloPlan(q);
    assert.equal(h.visible, true, q);
    assert.ok(h.opacity >= 0.4 && h.scale >= 2, q);
  }
  assert.ok(haloPlan('ultra').scale < haloPlan('high').scale);
  // Crystal bigger than spice; pulse breathes within ±20%.
  assert.ok(spiceSize(5, 'crystal') > spiceSize(2, 'spice'));
  assert.ok(spiceSize(2, 'spice') >= 0.14);
  for (let t = 0; t < 4; t += 0.37) {
    const p = spicePulse(t, 1.3);
    assert.ok(p > 0.8 && p < 1.2);
  }
});

test('pickup burst scales with orb value and HUD pop settles', () => {
  assert.ok(pickupBurst(5, 'crystal').count > pickupBurst(2, 'spice').count);
  assert.ok(pickupBurst(2, 'spice').count >= 10);
  assert.equal(hudPopScale(0), 1);
  assert.ok(hudPopScale(HUD_POP_MS * 0.35) > 1.15);
  assert.equal(hudPopScale(HUD_POP_MS), 1);
  assert.equal(hudPopScale(HUD_POP_MS * 3), 1);
});

test('eat event carries orb position for the burst', () => {
  const g = createGame({ aiCount: 0, foodCount: 0 });
  g.status = 'playing';
  g.food.push({ id: 77, x: 0.5, z: 0.25, value: 2, kind: 'spice' });
  updateGame(g, {}, 1 / 60);
  const eat = g.events.find(e => e.type === 'eat');
  assert.ok(eat, 'eat event fired');
  assert.equal(eat.x, 0.5);
  assert.equal(eat.z, 0.25);
  assert.equal(g.food.length, 0, 'orb disappears instantly');
});

test('all render/UI paths wire the shared spice parameters', () => {
  assert.match(src('gameplay.js'), /chainPoint\(center,center\.angle/);
  assert.match(src('visual.js'), /emissiveIntensity:SPICE\.emissiveIntensity/);
  assert.match(src('visual.js'), /haloPlan\(quality\)/);
  assert.match(src('visual.js'), /pickupBurst\(e\.value,e\.kind\)/);
  assert.match(src('compat.js'), /signaturePlan\('compat'\)\.glow/); // task 18: compat halo via degradation contract
  assert.match(src('ui.js'), /classList\.add\('sm-pop'\)/);
  assert.match(src('ui.css'), /@keyframes sm-pop/);
});
