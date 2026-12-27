import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {
  TRACE_FADE_START, TRACE_LIFE, TRACE_LANE_COLORS, TRACE_OPACITY,
  tracePlan, stampRate, poolRetentionSeconds, traceAlpha, traceDecayFactor,
} from '../src/trail-groove.js';
import {createDesertV3} from '../src/desert-v3.js';

test('grooves stay legible for tens of seconds, then fade smoothly to zero', () => {
  assert.ok(TRACE_FADE_START >= 30, 'fully legible for at least 30s');
  assert.ok(TRACE_LIFE > TRACE_FADE_START && TRACE_LIFE <= 60);
  assert.equal(traceAlpha(0), 1);
  assert.equal(traceAlpha(TRACE_FADE_START), 1);
  const mid = traceAlpha((TRACE_FADE_START + TRACE_LIFE) / 2);
  assert.ok(mid > 0.3 && mid < 0.7, 'mid-fade is partial, not a pop');
  assert.equal(traceAlpha(TRACE_LIFE), 0);
  assert.equal(traceAlpha(TRACE_LIFE + 30), 0);
  // Monotonic, no jumps bigger than the smoothstep slope allows.
  let prev = 1;
  for (let age = TRACE_FADE_START; age <= TRACE_LIFE; age += 0.5) {
    const a = traceAlpha(age);
    assert.ok(a <= prev && prev - a < 0.12, `smooth at ${age}s`);
    prev = a;
  }
  // In-place texel decay composes to the same alpha curve.
  let v = 255;
  for (let age = TRACE_FADE_START; age < TRACE_LIFE; age += 1) {
    v *= traceDecayFactor(age, age + 1);
  }
  assert.ok(v < 2, 'decayed texel ends near zero');
  assert.equal(traceDecayFactor(0, TRACE_FADE_START), 1, 'no decay while fresh');
});

test('decal pool cannot recycle before grooves expire, on any tier', () => {
  for (const q of ['medium', 'low', 'ultra']) {
    const rate = stampRate(q); // player + 6 AI at cruise speed
    const hold = poolRetentionSeconds(q, rate);
    assert.ok(hold >= TRACE_LIFE, `${q}: pool holds ${hold.toFixed(1)}s >= life ${TRACE_LIFE}s`);
    assert.ok(tracePlan(q).cap >= 1200, `${q}: grooves never vanish on low tiers`);
  }
  // Player boosting (34 u/s) with AI cruising: pool still outlasts fade start.
  const boostRate = 34 / tracePlan('medium').ownStep + 6 * 20 / tracePlan('medium').aiStep;
  assert.ok(poolRetentionSeconds('medium', boostRate) >= TRACE_FADE_START);
  assert.ok(tracePlan('ultra').cap < tracePlan('medium').cap, 'low tiers degrade by count');
});

test('groove centre is much darker than sand and shoulders', () => {
  const lum = c => {
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  };
  const centre = lum(TRACE_LANE_COLORS[2]);
  const shoulder = lum(TRACE_LANE_COLORS[1]);
  assert.ok(centre < 0.3, `centre luminance ${centre.toFixed(2)} reads as a dark trough`);
  assert.ok(shoulder > centre * 2, 'light berms frame the dark centre at crossings');
  assert.ok(TRACE_OPACITY >= 0.6, 'opacity keeps the trough legible over bright sand');
});

test('both render paths share the retention plan', () => {
  const visual = readFileSync(new URL('../src/visual.js', import.meta.url), 'utf8');
  const desert = readFileSync(new URL('../src/desert-v3.js', import.meta.url), 'utf8');
  assert.match(visual, /from '\.\/trail-groove\.js'/);
  assert.match(visual, /traceAlpha\(age\)/);
  assert.match(visual, /aTraceAlpha/);
  assert.match(visual, /tracePlan\(quality\)/);
  assert.match(desert, /from '\.\/trail-groove\.js'/);
  assert.match(desert, /decayGrooves/);
  assert.match(desert, /traceDecayFactor/);
});

test('high-tier atlas grooves fade out and retire after TRACE_LIFE', () => {
  const scene = new THREE.Scene();
  const desert = createDesertV3({scene, terrainHeight: () => 0, worldSize: 192});
  const hero = {id: 'player', size: 2, x: 0, z: 0, angle: 0, alive: true,
    diveState: 'surface', diveProgress: 0, diveDepth: 0, body: []};
  const g = {player: hero, worms: [hero], status: 'playing', elapsed: 1, events: []};
  for (let i = 0; i < 10; i++) { g.elapsed += 0.06; hero.x += 0.65; desert.update(g, null, 0.06); }
  const stamped = desert.metrics().grooveTexels;
  assert.ok(stamped > 0, 'worm passage stamps groove texels');
  // Park the worm far away and let time pass: grooves must survive the
  // fade-start window, then be retired once past TRACE_LIFE.
  hero.x = 500; hero.z = 500;
  g.elapsed += TRACE_FADE_START - 5;
  desert.update(g, null, 0.06);
  assert.equal(desert.metrics().grooveTexels, stamped, 'still legible before fade window ends');
  g.elapsed += TRACE_LIFE;
  desert.update(g, null, 0.06);
  assert.equal(desert.metrics().grooveTexels, 0, 'expired grooves are retired, not permanent');
  assert.ok(desert.metrics().fadedTexels >= stamped);
  desert.reset();
  assert.equal(desert.metrics().grooveTexels, 0);
  assert.equal(desert.metrics().fadedTexels, 0);
  desert.dispose();
});
