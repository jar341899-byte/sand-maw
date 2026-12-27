import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RIPPLE, FOG_DENSITY, HEIGHT_TINT, rippleWavelength, rippleFade, fogFactor, heightTint} from '../src/dune-detail.js';
import {terrainHeight, terrainSlope} from '../src/terrain.js';

test('large undulation: terrain relief and slope give real dune scale', () => {
  let mn = Infinity, mx = -Infinity, maxSlope = 0;
  for (let x = -96; x <= 96; x += 2) for (let z = -96; z <= 96; z += 2) {
    const h = terrainHeight(x, z);
    mn = Math.min(mn, h); mx = Math.max(mx, h);
    const s = terrainSlope(x, z);
    maxSlope = Math.max(maxSlope, Math.hypot(s.x, s.z));
  }
  assert.ok(mx - mn >= 8, `relief ${mx - mn} units`);
  assert.ok(maxSlope >= 0.45 && maxSlope <= 0.85, `max slope ${maxSlope} (~24-40deg faces)`);
});

test('wind ripples: near-field wavelength and strength per tier', () => {
  for (const tier of ['high', 'medium', 'low']) {
    const plan = RIPPLE[tier];
    const wl = rippleWavelength(plan);
    assert.ok(wl >= 0.8 && wl <= 3.0, `${tier} wavelength ${wl}`);
    assert.ok(plan.crestAmp >= 0.1, `${tier} crest amplitude visible`);
    assert.ok(plan.fadeFar > plan.fadeNear && plan.fadeFar >= 70, `${tier} fade range`);
    assert.equal(rippleFade(plan, plan.fadeNear), 1);
    assert.equal(rippleFade(plan, plan.fadeFar), 0);
    const mid = rippleFade(plan, (plan.fadeNear + plan.fadeFar) / 2);
    assert.ok(mid > 0.3 && mid < 0.7, `${tier} mid-fade partial`);
  }
  // High tier carries the detail in the normal map too.
  assert.ok(RIPPLE.high.normalScale >= 0.45 && RIPPLE.high.normalScale <= 0.8);
  assert.ok(RIPPLE.high.tileUnits >= 10 && RIPPLE.high.tileUnits <= 16);
  assert.ok(RIPPLE.high.valleyAmp > 0, 'troughs shaded, not just crests lit');
});

test('haze layers distant dunes without washing the mid-field', () => {
  for (const density of [FOG_DENSITY.film, FOG_DENSITY.standard]) {
    assert.ok(fogFactor(density, 30) < 0.06, 'near field essentially clear');
    const mid = fogFactor(density, 100);
    assert.ok(mid > 0.25 && mid < 0.55, `100u fog ${mid}: layered, not washed`);
    assert.ok(fogFactor(density, 200) > 0.75, 'horizon hazes out');
    assert.ok(fogFactor(density, 60) < fogFactor(density, 120));
  }
  assert.ok(FOG_DENSITY.film < FOG_DENSITY.standard);
});

test('height tint separates crests from troughs', () => {
  assert.ok(heightTint(HEIGHT_TINT.highY) > 1.05);
  assert.ok(heightTint(HEIGHT_TINT.lowY) < 0.95);
  assert.ok(Math.abs(heightTint((HEIGHT_TINT.lowY + HEIGHT_TINT.highY) / 2) - 1) < 1e-9);
  assert.equal(heightTint(100), heightTint(HEIGHT_TINT.highY), 'clamped above');
  assert.equal(heightTint(-100), heightTint(HEIGHT_TINT.lowY), 'clamped below');
});

test('both render paths wire the shared dune-detail plan', () => {
  const desert = readFileSync(new URL('../src/desert-v3.js', import.meta.url), 'utf8');
  const visual = readFileSync(new URL('../src/visual.js', import.meta.url), 'utf8');
  assert.match(desert, /from '\.\/dune-detail\.js'/);
  assert.match(desert, /RIPPLE\.high\.normalScale/);
  assert.match(desert, /RIPPLE\.high\.tileUnits/);
  assert.match(desert, /HEIGHT_TINT/);
  assert.match(visual, /from '\.\/dune-detail\.js'/);
  assert.match(visual, /FOG_DENSITY\.film/);
  assert.match(visual, /RIPPLE\.medium\.fadeFar/);
  assert.match(visual, /RIPPLE\.low\.fadeFar/);
});
