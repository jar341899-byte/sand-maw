import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QUALITY_TIERS, signaturePlan, dustEmitterAllowed } from '../src/quality-degrade.js';
import { dustPlan } from '../src/dust-emission.js';
import { traceAlpha, TRACE_LIFE, poolRetentionSeconds, stampRate } from '../src/trail-groove.js';
import { ANGULAR_ACCEL, ANGULAR_DECEL, MAX_SEGMENT_BEND } from '../src/steering.js';

const plans = QUALITY_TIERS.map((q) => signaturePlan(q));
const cruise = { speed: 20, driftAngle: 0 };
const hardDrift = { speed: 30, driftAngle: 0.6, drifting: true };

test('signature effects never vanish on any tier, compat included', () => {
  for (const p of plans) {
    assert.ok(p.dust.scale > 0 && p.dust.drawCap > 0 && p.dust.pointSize > 0, `${p.tier} dust`);
    assert.ok(p.groove.cap > 0 && p.groove.ownStep > 0 && p.groove.opacity > 0, `${p.tier} groove`);
    assert.ok(p.glow.visible && p.glow.opacity > 0 && p.glow.scale > 0, `${p.tier} glow`);
    // Even the thinnest tier emits at least one puff per tick when drifting.
    assert.ok(dustPlan(hardDrift, p.tier === 'compat' ? 'ultra' : p.tier).puffs >= 1, `${p.tier} puffs`);
  }
});

test('degradation is monotonic down the tiers', () => {
  const series = [
    plans.map((p) => p.dust.scale),
    plans.map((p) => p.dust.drawCap),
    plans.map((p) => p.dust.emitterRange),
    plans.map((p) => p.dust.pointSize),
    plans.map((p) => p.groove.cap),
    plans.map((p) => p.groove.opacity),
    plans.map((p) => p.glow.opacity),
    plans.map((p) => p.glow.scale),
  ];
  for (const s of series) {
    for (let i = 1; i < s.length; i++) assert.ok(s[i] <= s[i - 1], `${s} not non-increasing`);
  }
  // Groove steps coarsen (never finer) as tiers drop.
  for (const key of ['ownStep', 'aiStep']) {
    const s = plans.map((p) => p.groove[key]);
    for (let i = 1; i < s.length; i++) assert.ok(s[i] >= s[i - 1], `${key} ${s}`);
  }
  // And the lowest tier is genuinely thinner than the top.
  assert.ok(plans.at(-1).dust.scale < plans[0].dust.scale);
  assert.ok(plans.at(-1).groove.cap < plans[0].groove.cap);
});

test('player always throws sand; rivals thin by intensity, never to zero for hard turns', () => {
  for (const q of QUALITY_TIERS) {
    assert.ok(dustEmitterAllowed(q, cruise, { isPlayer: true, distance: 10 }), `${q} player cruise`);
    assert.ok(dustEmitterAllowed(q, hardDrift, { isPlayer: false, distance: 10 }), `${q} rival drift`);
    assert.ok(!dustEmitterAllowed(q, hardDrift, { isPlayer: false, distance: 999 }), `${q} range gate`);
  }
  // Cruising rivals are the thinning target on low tiers only.
  assert.ok(dustEmitterAllowed('high', cruise, { distance: 10 }));
  assert.ok(!dustEmitterAllowed('ultra', cruise, { distance: 10 }));
  assert.ok(!dustEmitterAllowed('compat', cruise, { distance: 10 }));
});

test('groove retention holds on every tier', () => {
  for (const q of ['high', 'medium', 'low', 'ultra']) {
    assert.ok(poolRetentionSeconds(q, stampRate(q)) >= TRACE_LIFE, `${q} pool outlives trace life`);
  }
  // Compat ring: player + ~6 rivals at cruise stamp slower than cap/life.
  const p = signaturePlan('compat').groove;
  const rate = 20 / p.ownStep + 6 * 20 / p.aiStep;
  assert.ok(p.cap / rate >= TRACE_LIFE, 'compat groove ring outlives trace life');
  assert.equal(traceAlpha(34), 1);
  assert.equal(traceAlpha(TRACE_LIFE), 0);
});

test('chain motion parameters are identical on every tier', () => {
  for (const p of plans) {
    assert.equal(p.chain.angularAccel, ANGULAR_ACCEL);
    assert.equal(p.chain.angularDecel, ANGULAR_DECEL);
    assert.equal(p.chain.maxSegmentBend, MAX_SEGMENT_BEND);
  }
});

test('visual and compat paths are wired to the degradation contract', () => {
  const visual = readFileSync(new URL('../src/visual.js', import.meta.url), 'utf8');
  const compat = readFileSync(new URL('../src/compat.js', import.meta.url), 'utf8');
  assert.match(visual, /dustEmitterAllowed\(quality,w/);
  assert.match(visual, /signaturePlan\(quality\)\.dust\.drawCap/);
  assert.match(visual, /signaturePlan\(quality\)\.dust\.pointSize/);
  // Switching to ultra must not clear/hide the dust layer (high tier hiding
  // the point system in favour of desert-v3 volume dust is fine).
  assert.doesNotMatch(visual, /quality==='ultra'\)\{for\(const p of particles\)p\.life=0/);
  assert.doesNotMatch(visual, /quality==='ultra'&&\(w\.id!==state\.player/);
  assert.match(compat, /updateGrooves\(state\)/);
  assert.match(compat, /dustEmitterAllowed\('compat',w/);
  assert.match(compat, /traceAlpha\(time-m\.born\)/);
});
