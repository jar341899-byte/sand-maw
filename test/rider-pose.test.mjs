import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BANK_MAX, FOOT_STANCE, PITCH_MAX,
  bankTarget, stepBank, footLift, footHeight, crouch, pitchTarget, armPose,
} from '../src/rider-pose.js';

test('bank: leans in plain turns too, clamped, sign matches drift', () => {
  assert.equal(bankTarget(0, 0, false), 0);
  // Drift slip banks the old way; stronger while drifting.
  assert.ok(bankTarget(0.5, 0, false) > 0);
  assert.ok(bankTarget(0.5, 0, true) > bankTarget(0.5, 0, false));
  assert.ok(bankTarget(-0.5, 0, true) < 0);
  // Plain steering turn (headingRate>0, velocity lagging) leans the same
  // way as the negative driftAngle it produces.
  assert.ok(bankTarget(0, 1.5, false) < 0);
  assert.ok(bankTarget(0, -1.5, false) > 0);
  assert.ok(Math.abs(bankTarget(1, -5, true)) <= BANK_MAX);
  assert.ok(Math.abs(bankTarget(-1, 5, true)) <= BANK_MAX);
});

test('bank: frame-rate independent damping, no overshoot', () => {
  const run = (fps) => {
    let b = 0;
    for (let i = 0; i < fps; i++) b = stepBank(b, 0.6, 0, true, 1 / fps);
    return b;
  };
  const at30 = run(30), at120 = run(120);
  assert.ok(Math.abs(at30 - at120) < 0.01, `30fps ${at30} vs 120fps ${at120}`);
  assert.ok(at30 <= bankTarget(0.6, 0, true), 'never overshoots target');
  assert.ok(stepBank(0, 0.6, 0, true, 1) <= BANK_MAX, 'one huge frame stays clamped');
});

test('feet stay planted: inside boot does not clip, outside does not float', () => {
  assert.equal(footLift(0), 0);
  assert.equal(footHeight(-1, 0), 0);
  assert.equal(footHeight(1, 0), 0);
  for (const bank of [-BANK_MAX, -0.3, -0.15, 0.15, 0.3, BANK_MAX]) {
    const lo = Math.min(footHeight(-1, bank), footHeight(1, bank));
    const hi = Math.max(footHeight(-1, bank), footHeight(1, bank));
    // Inside boot plants at most 0.05 local units into the curved back
    // (old 0.78 rad bank drove it ~0.28 in); outside boot lifts < 0.31.
    assert.ok(lo >= -0.05, `bank ${bank} inside boot ${lo}`);
    assert.ok(hi <= 0.31, `bank ${bank} outside boot ${hi}`);
    assert.ok(footLift(bank) >= 0);
  }
  assert.ok(Math.abs(FOOT_STANCE - 0.407) < 1e-9, 'stance matches rider-v3 boots');
});

test('pitch follows slope, clamped; crouch bounded', () => {
  assert.equal(pitchTarget(0), 0);
  assert.ok(pitchTarget(0.3) > 0 && pitchTarget(-0.3) < 0);
  assert.ok(pitchTarget(0.3) < Math.atan(0.3), 'follows most, not all');
  assert.ok(Math.abs(pitchTarget(10)) <= PITCH_MAX);
  assert.equal(crouch(0, false), 0);
  assert.ok(crouch(BANK_MAX, true) <= 0.05);
  assert.ok(crouch(0.3, false) > 0);
});

test('arms: outside stretches/lifts, inside pulls/drops, continuous in bank', () => {
  const flat = armPose(1, 0);
  assert.equal(flat.pull, 0);
  assert.equal(flat.lift, 0);
  const bank = 0.35;
  const right = armPose(1, bank), left = armPose(-1, bank);
  assert.ok(right.pull > 0 && left.pull < 0, 'opposite pull per side');
  assert.ok(right.lift > 0 && left.lift < 0, 'outside lifts, inside drops');
  assert.ok(Math.abs(right.lift + left.lift) < 1e-9, 'symmetric');
  // Continuous: half the bank gives roughly half the pose (not drift-gated).
  const half = armPose(1, bank / 2);
  assert.ok(Math.abs(half.lift - right.lift / 2) < 1e-9);
  assert.ok(armPose(1, 0, { airborne: true }).lift > 0, 'airborne arms rise');
  assert.ok(armPose(1, 0, { boosting: true }).lift < 0, 'boost tucks arms');
});

test('wiring: visual and rider-v3 use the pose logic', () => {
  const visual = readFileSync(new URL('../src/visual.js', import.meta.url), 'utf8');
  assert.match(visual, /from '\.\/rider-pose\.js'/);
  assert.match(visual, /stepBank\(riderBank/);
  assert.match(visual, /footLift\(riderBank\)/);
  assert.match(visual, /pitchTarget\(w\.terrainSlope/);
  assert.doesNotMatch(visual, /lerp\(riderBank,bank,\.28\)/, 'old frame-dependent lerp gone');
  const rider = readFileSync(new URL('../src/rider-v3.js', import.meta.url), 'utf8');
  assert.match(rider, /armPose\(side,lean/);
  assert.doesNotMatch(rider, /drifting\?side\*lean:0/, 'arms no longer drift-gated');
});
