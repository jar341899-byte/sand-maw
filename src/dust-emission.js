// Sand-dust emission plan for turning/drifting (task 9): billowing volume
// puffs plus granular ejecta thrown to the worm's rear-outside, scaled by
// speed x turn load, dissipating once the turn stops.
// Pure numbers/functions so tests can pin the scaling down.
//
// Before (task 9 audit): both render paths emitted a fixed count on both
// sides with a binary strength (boosting/drifting or not) — straight
// cruising threw as much dust as a hard drift, speed and slip magnitude
// did not matter, and the high path only ejected grains on dive events.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const DUST_REF_SPEED = 34;   // ~boost speed (base 20 x boostFactor 1.7)
export const DUST_REF_SLIP = 0.6;   // rad of driftAngle treated as full turn load
export const OUTER_SHARE_MAX = 0.85; // share of puffs on the outside at full turn

// Quality only thins the count; even the lowest tier still emits (>=1 puff
// per tick for an emitting worm) so the effect degrades, never vanishes.
export const DUST_QUALITY_SCALE = { high: 1, medium: 0.75, low: 0.45, ultra: 0.25 };

export function turnLoad(worm = {}) {
  const slip = Math.max(Math.abs(worm.driftAngle || 0), Math.abs(worm.tailSlip || 0) * 0.7);
  return clamp(slip / DUST_REF_SLIP, 0, 1);
}

// Outside of the turn: velocity lags the heading, so driftAngle < 0 while
// turning left and the sand is thrown right. Side convention matches the
// emitters: +1 is the worm's left (-sin a, +cos a), -1 its right.
export function outerSide(worm = {}) {
  const slip = (worm.driftAngle || 0) !== 0 ? worm.driftAngle : (worm.tailSlip || 0);
  return slip > 0 ? 1 : -1;
}

// Intensity 0..1: a light cruise trail, dominated by speed x turn load.
// Stopping the turn (slip -> 0) drops emission back to the cruise trail
// immediately; already-emitted puffs then fade out over their lifetime.
export function dustIntensity(worm = {}) {
  const speedNorm = clamp((worm.speed || 0) / DUST_REF_SPEED, 0, 1);
  const load = turnLoad(worm);
  const cruise = 0.22 * speedNorm;
  const turning = speedNorm * load * (worm.drifting ? 1.15 : 0.85);
  const boost = worm.boosting ? 0.25 * speedNorm : 0;
  return clamp(cruise + turning + boost, 0, 1);
}

export function dustPlan(worm = {}, quality = 'high') {
  const scale = DUST_QUALITY_SCALE[quality] ?? 1;
  const intensity = dustIntensity(worm);
  const load = turnLoad(worm);
  const outerShare = 0.5 + (OUTER_SHARE_MAX - 0.5) * load;
  const puffs = Math.max(1, Math.round((1 + 4 * intensity) * scale));
  const outerPuffs = clamp(Math.round(puffs * outerShare), puffs > 1 ? 1 : puffs, puffs);
  return {
    intensity,
    turnLoad: load,
    outerSide: outerSide(worm),
    outerShare,
    puffs,
    outerPuffs,
    innerPuffs: puffs - outerPuffs,
    // Granular ejecta join in once the turn actually loads the sand.
    grains: load > 0.25 || worm.boosting ? Math.round(10 * intensity * scale) : 0,
    strength: 0.55 + 1.85 * intensity,     // puff velocity/lift scale
    radiusScale: 0.85 + 0.75 * intensity,  // puff size scale
    lifeScale: 0.8 + 0.7 * intensity,      // harder turns hang in the air longer
    rearOffset: 0.8 + 0.5 * load,          // emit further behind the head in a turn (x size)
  };
}

// Alpha envelope over a puff's life fraction (1 = just emitted, 0 = dead):
// fades in, peaks mid-life, fully dissipated at the end.
export function dustAlpha(lifeFraction) {
  const f = clamp(lifeFraction || 0, 0, 1);
  return f <= 0 || f >= 1 ? 0 : Math.sin(Math.PI * f);
}
