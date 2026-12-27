import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HEADING_DAMP, ROLL_MAX, ORBIT_MAX, ZOOM_MIN, ZOOM_MAX, GROUND_CLEARANCE,
  dampFactor, stepHeading, rollTarget, stepRoll,
  clampOrbit, stepOrbit, clampZoom, stepZoom,
  minFollowDistance, clampFollowDistance,
} from '../src/camera-motion.js';

test('heading lag: chases target, never overshoots, wraps the short way', () => {
  let h = 0;
  for (let i = 0; i < 600; i++) h = stepHeading(h, 1.2, 1 / 60);
  assert.ok(Math.abs(h - 1.2) < 0.01, `converges, got ${h}`);
  // One huge frame (1 FPS) still cannot overshoot.
  assert.ok(stepHeading(0, 1.2, 1) < 1.2);
  assert.ok(dampFactor(1, HEADING_DAMP) < 1);
  // Wrap: from +3.0 to -3.0 goes through PI, not the long way round.
  const wrapped = stepHeading(3.0, -3.0, 1 / 60);
  assert.ok(wrapped > 3.0, `short way across PI, got ${wrapped}`);
  // Lag is perceptible but not sluggish: ~63% of a turn in 1/HEADING_DAMP s.
  let h2 = 0; const steps = Math.round(60 / HEADING_DAMP);
  for (let i = 0; i < steps; i++) h2 = stepHeading(h2, 1, 1 / 60);
  assert.ok(h2 > 0.55 && h2 < 0.72, `~63% after time constant, got ${h2}`);
});

test('roll: gentle, clamped, smoothed against drift flicker', () => {
  assert.equal(rollTarget(0, 0), 0);
  assert.ok(rollTarget(1, 0) < 0 && rollTarget(-1, 0) > 0, 'tilts against drift');
  assert.ok(Math.abs(rollTarget(1, 5)) <= ROLL_MAX);
  assert.ok(Math.abs(rollTarget(-1, -5)) <= ROLL_MAX);
  assert.ok(ROLL_MAX <= 0.13, 'tilt stays gentle (~7deg)');
  // Flickering drift input must not snap the horizon frame to frame.
  let roll = 0, maxStep = 0;
  for (let i = 0; i < 120; i++) {
    const next = stepRoll(roll, i % 2 ? 1 : -1, 0, 1 / 60);
    maxStep = Math.max(maxStep, Math.abs(next - roll));
    roll = next;
  }
  assert.ok(maxStep < 0.01, `per-frame roll step small, got ${maxStep}`);
  assert.ok(Math.abs(roll) < ROLL_MAX);
});

test('orbit: clamped look-around that eases back on release', () => {
  assert.equal(clampOrbit(5), ORBIT_MAX);
  assert.equal(clampOrbit(-5), -ORBIT_MAX);
  let yaw = 0;
  for (let i = 0; i < 120; i++) yaw = stepOrbit(yaw, 0.8, 1 / 60, false);
  assert.ok(Math.abs(yaw - 0.8) < 0.02, `reaches drag target, got ${yaw}`);
  for (let i = 0; i < 600; i++) yaw = stepOrbit(yaw, 0.8, 1 / 60, true);
  assert.ok(Math.abs(yaw) < 0.01, `returns behind worm, got ${yaw}`);
});

test('zoom and anti-clip distances are clamped', () => {
  assert.equal(clampZoom(0.1), ZOOM_MIN);
  assert.equal(clampZoom(9), ZOOM_MAX);
  let zoom = 1;
  for (let i = 0; i < 120; i++) zoom = stepZoom(zoom, 9, 1 / 60);
  assert.ok(zoom <= ZOOM_MAX && zoom > 1.6, `zoom settles at clamp, got ${zoom}`);
  // Camera can never sit inside the worm, even zoomed fully in / grown.
  assert.ok(clampFollowDistance(1, 1) >= 2.6);
  assert.ok(clampFollowDistance(1, 4.8) >= 4.8 * 1.15);
  assert.equal(clampFollowDistance(9, 1), 9);
  assert.ok(minFollowDistance(4.8) > minFollowDistance(1));
  assert.ok(GROUND_CLEARANCE >= 1.2, 'camera stays above the sand surface');
});

test('visual/ui/main wiring uses the motion module', () => {
  const visual = readFileSync(new URL('../src/visual.js', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(visual, /from '\.\/camera-motion\.js'/);
  assert.match(visual, /stepHeading\(/);
  assert.match(visual, /stepRoll\(/);
  assert.match(visual, /clampFollowDistance\(/);
  assert.match(visual, /adjustCamera/);
  assert.match(ui, /onCameraAdjust/);
  assert.match(ui, /'wheel'/);
  assert.match(main, /onCameraAdjust:adj=>visual\?\.adjustCamera\?\.\(adj\)/);
});
