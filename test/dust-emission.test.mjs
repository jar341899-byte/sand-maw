import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dustPlan, dustIntensity, dustAlpha, turnLoad, outerSide} from '../src/dust-emission.js';

const cruise = {speed: 20, driftAngle: 0, tailSlip: 0, drifting: false, boosting: false};
const drift = {speed: 21, driftAngle: -0.6, tailSlip: -0.5, drifting: true, boosting: false};

test('dust intensity scales with speed x turn load, not just drifting flag', () => {
  assert.ok(dustIntensity(cruise) < 0.2, 'straight cruise is a light trail');
  assert.ok(dustIntensity(drift) > 0.8, 'fast hard drift throws a cloud');
  // Same slip at half speed throws much less; same speed with half slip too.
  assert.ok(dustIntensity({...drift, speed: 10}) < dustIntensity(drift) * 0.65);
  assert.ok(dustIntensity({...drift, driftAngle: -0.3, tailSlip: -0.25}) < dustIntensity(drift));
  // Boosting straight adds some, but less than turning.
  const boost = dustIntensity({...cruise, speed: 34, boosting: true});
  assert.ok(boost > dustIntensity(cruise) && boost < dustIntensity(drift));
  // Stopping the turn drops emission back to the cruise trail (dissipation
  // of new emission; live puffs fade via dustAlpha).
  assert.equal(dustIntensity({...drift, driftAngle: 0, tailSlip: 0, drifting: false}), dustIntensity({...cruise, speed: 21}));
});

test('emission is biased to the rear-outside of the turn', () => {
  // Turning left: velocity lags (driftAngle < 0), sand goes right (side -1).
  assert.equal(outerSide(drift), -1);
  assert.equal(outerSide({...drift, driftAngle: 0.6, tailSlip: 0.5}), 1);
  const plan = dustPlan(drift, 'high');
  assert.ok(plan.outerShare > 0.8);
  assert.ok(plan.outerPuffs > plan.innerPuffs && plan.innerPuffs >= 1);
  assert.ok(plan.rearOffset > dustPlan(cruise, 'high').rearOffset, 'emits further behind in a turn');
  const straight = dustPlan(cruise, 'high');
  assert.equal(straight.outerShare, 0.5);
  assert.ok(plan.puffs > straight.puffs && plan.strength > straight.strength);
  assert.ok(plan.radiusScale > straight.radiusScale && plan.lifeScale > straight.lifeScale);
});

test('granular ejecta join only when the turn loads the sand', () => {
  assert.equal(dustPlan(cruise, 'high').grains, 0);
  assert.ok(dustPlan(drift, 'high').grains >= 8);
  assert.ok(dustPlan({...cruise, speed: 34, boosting: true}, 'high').grains > 0);
});

test('low quality thins the count but never removes the effect', () => {
  for (const q of ['high', 'medium', 'low', 'ultra']) {
    const plan = dustPlan(drift, q);
    assert.ok(plan.puffs >= 1, `${q} still emits`);
    assert.ok(plan.outerPuffs >= 1, `${q} keeps the outside cloud`);
  }
  assert.ok(dustPlan(drift, 'ultra').puffs < dustPlan(drift, 'high').puffs);
  assert.ok(dustPlan(drift, 'low').grains < dustPlan(drift, 'high').grains);
});

test('alpha envelope fades in and fully dissipates', () => {
  assert.equal(dustAlpha(1), 0);
  assert.equal(dustAlpha(0), 0);
  assert.ok(dustAlpha(0.5) > 0.99);
  assert.ok(dustAlpha(0.25) > 0 && dustAlpha(0.25) < dustAlpha(0.5));
  assert.equal(turnLoad({driftAngle: 2}), 1);
  assert.equal(turnLoad({}), 0);
});

test('both render paths use the shared dust plan', () => {
  const desert = readFileSync(new URL('../src/desert-v3.js', import.meta.url), 'utf8');
  const visual = readFileSync(new URL('../src/visual.js', import.meta.url), 'utf8');
  assert.match(desert, /dustPlan\(w,'high'\)/);
  assert.match(desert, /plan\.outerSide/);
  assert.match(visual, /dustPlan\(w,quality\)/);
});
