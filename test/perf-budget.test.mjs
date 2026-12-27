import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  TARGET_FPS, FRAME_BUDGET_MS, DPR_SCALES, DPR_DOWN_MS, DPR_UP_MS,
  nextDprScale, ATLAS_TRACK_N, ATLAS_UPLOAD_INTERVAL_S, atlasBytes,
  atlasUploadBytesPerSecond, GROOVE_SCAN_CHUNKS, GROOVE_SCAN_INTERVAL_S,
  grooveScanChunk, DUST_BILLBOARD_POOL, DUST_SPRAY_POOL,
} from '../src/perf-budget.js';
import {createGame, updateGame} from '../src/gameplay.js';

const src = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

test('frame budget is the 60 FPS target', () => {
  assert.equal(TARGET_FPS, 60);
  assert.ok(Math.abs(FRAME_BUDGET_MS - 16.667) < 0.01);
});

test('dynamic resolution steps down over budget, up with headroom, never oscillates', () => {
  assert.deepEqual(DPR_SCALES, [1, 0.85, 0.7, 0.55]);
  // Over budget: one step down per check, floor at the last scale.
  assert.equal(nextDprScale(1, DPR_DOWN_MS + 5), 0.85);
  assert.equal(nextDprScale(0.85, 30), 0.7);
  assert.equal(nextDprScale(0.55, 60), 0.55, 'floor holds however slow');
  // Headroom: step back up, ceiling at full resolution.
  assert.equal(nextDprScale(0.7, DPR_UP_MS - 2), 0.85);
  assert.equal(nextDprScale(1, 8), 1, 'ceiling holds however fast');
  // Hysteresis band around the budget: no change either way.
  for (const avg of [DPR_UP_MS, FRAME_BUDGET_MS, DPR_DOWN_MS]) {
    assert.equal(nextDprScale(0.85, avg), 0.85, `stable at ${avg}ms`);
  }
  // Bad samples never move the scale.
  assert.equal(nextDprScale(0.7, NaN), 0.7);
  assert.equal(nextDprScale(0.7, 0), 0.7);
  // Pixel count (the GPU cost driver) drops quadratically per step.
  assert.ok(0.55 * 0.55 < 0.31, 'lowest scale renders under a third of the pixels');
});

test('groove atlas uploads are throttled well below the stamp tick', () => {
  assert.equal(atlasBytes(), ATLAS_TRACK_N * ATLAS_TRACK_N * 4);
  assert.ok(atlasBytes() > 2_000_000, 'atlas is ~2.4 MB, worth throttling');
  const stampTickBytes = atlasBytes() / 0.032; // old: upload every 32 ms stamp
  const throttled = atlasUploadBytesPerSecond();
  assert.ok(ATLAS_UPLOAD_INTERVAL_S >= 0.09 && ATLAS_UPLOAD_INTERVAL_S <= 0.12,
    'groove appears at most ~0.1s late');
  assert.ok(throttled < stampTickBytes / 2.5,
    `upload ${Math.round(throttled / 1e6)} MB/s vs ${Math.round(stampTickBytes / 1e6)} MB/s before`);
});

test('groove decay scan is chunked across frames, pass cadence unchanged', () => {
  const texels = ATLAS_TRACK_N * ATLAS_TRACK_N;
  const chunk = grooveScanChunk(texels);
  assert.equal(GROOVE_SCAN_INTERVAL_S, 1, 'a pass still starts every second');
  assert.ok(chunk * GROOVE_SCAN_CHUNKS >= texels, 'chunks cover the whole atlas');
  assert.ok(chunk <= texels / 8, `per-frame scan ${chunk} is a small slice of ${texels}`);
  // At 60 FPS the pass finishes in well under the 1 s interval, so fade
  // granularity (34 s legible / 48 s retired) is not measurably delayed.
  assert.ok(GROOVE_SCAN_CHUNKS / TARGET_FPS < 0.35, 'pass completes within ~0.3s');
});

test('particle pools are fixed caps, effects never grow unbounded', () => {
  assert.equal(DUST_BILLBOARD_POOL, 520);
  assert.equal(DUST_SPRAY_POOL, 420);
  const desert = src('desert-v3.js');
  assert.match(desert, /const P=DUST_BILLBOARD_POOL/);
  assert.match(desert, /const SPRAY_N=DUST_SPRAY_POOL/);
  assert.match(desert, /particles\[head\+\+%P\]/, 'ring reuse, no allocation on emit');
  assert.match(desert, /sprayPool\[sprayHead\+\+%SPRAY_N\]/);
});

test('simulation step stays a small share of the frame budget', () => {
  const game = createGame({seed: 42});
  game.status = 'playing';
  assert.equal(game.worms.length, 19, 'full arena: player + 18 AI');
  const steps = 1800;
  const start = performance.now();
  for (let i = 0; i < steps; i++) {
    updateGame(game, {steer: Math.sin(i / 50), boost: i % 300 < 100, drift: i % 500 < 80}, 1 / 60);
    if (game.status !== 'playing') { game.status = 'playing'; game.player.alive = true; }
  }
  const perStep = (performance.now() - start) / steps;
  // Measured ~0.15 ms locally; 2 ms leaves generous CI headroom while
  // still proving sim is not what threatens 60 FPS.
  assert.ok(perStep < 2, `sim ${perStep.toFixed(3)} ms/step < 2 ms (budget ${FRAME_BUDGET_MS.toFixed(1)} ms)`);
});

test('render paths wire the budget levers without removing effects', () => {
  const desert = src('desert-v3.js');
  const visual = src('visual.js');
  const main = src('main.js');
  // Chunked decay + throttled upload.
  assert.match(desert, /decayCursor\+grooveScanChunk\(field\.length\)/);
  assert.match(desert, /trackUploadClock>=ATLAS_UPLOAD_INTERVAL_S/);
  assert.doesNotMatch(desert, /if\(trackDirty\)\{tracks\.needsUpdate=true;trackDirty=false;\}\n    \}/,
    'no unthrottled upload left on the stamp tick');
  // Dust alive list is pooled and sorted by precomputed distance.
  assert.match(desert, /alivePool\.length=0;const alive=alivePool/);
  assert.match(desert, /alive\.sort\(\(a,b\)=>b\.d2-a\.d2\)/);
  // Body sampling pooled per worm; food color written only on kind flip;
  // squared-distance culls instead of hypot in hot loops.
  assert.match(visual, /bodyPool:\{points:\[\],out:\[\]\}/);
  assert.match(visual, /sampleBody\(w,lod,vis\.bodyPool\)/);
  assert.match(visual, /foodKindCache\[i\]!==kind/);
  assert.match(visual, /dx\*dx\+dz\*dz>range2/);
  assert.match(visual, /const preyDistance=Math\.sqrt\(preyDistance2\)/);
  // Dynamic resolution: visual applies the scale, main decides it for
  // every quality preference and samples steering every display frame.
  assert.match(visual, /function setPixelRatioScale\(scale\)/);
  assert.match(visual, /\*dprScale\)/);
  assert.match(main, /function adaptDpr\(now\)/);
  assert.match(main, /nextDprScale\(dprScale,average\(frames\.slice\(-30\)\)\)/);
  assert.match(main, /const input=readWorldInput\(\);/);
  assert.doesNotMatch(main, /accumulator>=STEP\?readWorldInput/);
  // Signature effects still emitted on the high path.
  assert.match(desert, /dustPlan\(w,'high'\)/);
  assert.match(desert, /stroke\(prev,current,submerged\?stampWake:stamp\)/);
});
