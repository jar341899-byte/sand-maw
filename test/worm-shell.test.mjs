import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SHELL_MATERIAL, RING, MOUTH, ringRadiusFactor, tubeFold, mouthOpenTarget, stepMouth, mouthScale, mouthGlow} from '../src/worm-shell.js';

test('shell materials are dry chitin on every tier, not plastic', () => {
  for (const [tier, m] of Object.entries(SHELL_MATERIAL)) {
    // Chitin tiers are near-full roughness; ivory teeth may be a bit smoother.
    assert.ok(m.roughness >= (tier === 'tooth' ? 0.75 : 0.9), `${tier} roughness ${m.roughness}`);
    assert.equal(m.metalness, 0, `${tier} metalness`);
  }
  assert.ok(SHELL_MATERIAL.tube.bumpScale >= 0.18, 'tube micro-relief stays visible');
});

test('annulus profile: raised shoulder, deep groove, readable swing', () => {
  const crest = ringRadiusFactor(1, 0, 0, 0);
  const groove = ringRadiusFactor(0, 1, 1, 1);
  assert.ok(crest > 0.97 && crest < 1.02, `crest factor ${crest}`);
  assert.ok(groove < 0.87, `groove factor ${groove}`);
  assert.ok(crest - groove >= 0.1, 'ring swing at least 10% of radius');
  assert.ok(RING.groove > RING.shoulder, 'grooves cut deeper than shoulders rise');
  // Tube fold (standard/low) keeps the same annulus rhythm.
  assert.ok(tubeFold(0) > 0.99 && tubeFold(Math.PI) < 0.81, `tube fold ${tubeFold(0)}/${tubeFold(Math.PI)}`);
});

test('mouth target: attack gapes, approach parts, sand seals', () => {
  assert.equal(mouthOpenTarget({attack: true}), 1);
  assert.equal(mouthOpenTarget({airborne: true}), 1);
  assert.equal(mouthOpenTarget({}), 0);
  assert.equal(mouthOpenTarget({attack: true, diveState: 'submerged'}), 0, 'sealed under sand');
  assert.equal(mouthOpenTarget({attack: true, diveDepth: 1.2, size: 1}), 0, 'deep head cannot gape');
  const far = mouthOpenTarget({preyDistance: MOUTH.approachRange + 5});
  const mid = mouthOpenTarget({preyDistance: 8});
  const close = mouthOpenTarget({preyDistance: 2});
  assert.equal(far, 0);
  assert.ok(mid > 0.05 && mid < close, `approach parts gradually ${mid} -> ${close}`);
  assert.ok(close <= MOUTH.approachOpen && close > 0.5, `close approach ${close}`);
  assert.ok(mouthOpenTarget({diveState: 'emerging'}) >= 0.5, 'emerging bursts open');
  const halfBuried = mouthOpenTarget({attack: true, diveDepth: 0.5, size: 1});
  assert.ok(halfBuried > 0.4 && halfBuried < 0.75, `half-buried gape damped ${halfBuried}`);
});

test('mouth animation: fast open, slow close, frame-rate independent', () => {
  const step = (from, to, seconds, fps) => {
    let v = from;
    for (let i = 0; i < seconds * fps; i++) v = stepMouth(v, to, 1 / fps);
    return v;
  };
  assert.ok(Math.abs(step(0, 1, 0.3, 30) - step(0, 1, 0.3, 120)) < 0.01, 'same at 30/120fps');
  assert.ok(step(0, 1, 0.25, 60) > 0.8, 'strike gape mostly open in 0.25s');
  assert.ok(step(1, 0, 0.25, 60) > 0.35, 'closing settles slower than opening');
  assert.ok(step(1, 0, 1.5, 60) < 0.02, 'fully sealed after 1.5s');
  assert.equal(stepMouth(0.5, 0.5, 1 / 60), 0.5, 'no drift at target');
});

test('mouth scale and cavity glow follow the gape', () => {
  assert.equal(mouthScale(0), MOUTH.closedScale);
  assert.equal(mouthScale(1), MOUTH.openScale);
  assert.ok(MOUTH.openScale >= 1.25, 'full gape wider than the old 1.15 snap');
  assert.ok(MOUTH.closedScale < 1, 'sealed jaw tucks in');
  assert.equal(mouthGlow(0), 0, 'no glow when sealed');
  assert.ok(mouthGlow(0.5) > 0.5 && mouthGlow(0.5) < MOUTH.glowMax);
  assert.equal(mouthGlow(1), MOUTH.glowMax);
  assert.ok(mouthGlow(0.2) < mouthGlow(0.5), 'glow grows with gape');
});

test('wiring: visual and worm-v3 use the shared shell/mouth parameters', () => {
  const visual = readFileSync(new URL('../src/visual.js', import.meta.url), 'utf8');
  const worm = readFileSync(new URL('../src/worm-v3.js', import.meta.url), 'utf8');
  assert.match(visual, /from '\.\/worm-shell\.js'/);
  assert.match(visual, /mouthOpenTarget\(/);
  assert.match(visual, /stepMouth\(vis\.mouthOpen/);
  assert.match(visual, /mouthGlow\(vis\.mouthOpen\)/);
  assert.match(visual, /SHELL_MATERIAL\.segment/);
  assert.match(visual, /tubeFold\(phase\)/);
  assert.doesNotMatch(visual, /mouthScale=attack\?1\.15:1/, 'binary mouth snap removed');
  assert.match(worm, /ringRadiusFactor\(shoulder,groove,innerFold,flute,irregular\)/);
  assert.match(worm, /SHELL_MATERIAL\.cinematic/);
});
