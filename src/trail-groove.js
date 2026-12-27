// Sand groove trails (task 10): grooves carved where worms pass stay fully
// legible for tens of seconds, then fade out gradually instead of popping.
// Shared by the decal-strip path (medium/low/ultra, visual.js) and the
// trench-atlas path (high, desert-v3.js) so retention matches across tiers.
//
// Before (task 10 audit): the decal pool (1500 slots, 0.75/1.8-unit steps)
// recycled in well under its 38s life once several AI worms were in range,
// and expired slots vanished instantly; the high-tier atlas never faded at
// all, so the whole arena slowly turned into one dark smear.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Fully legible until TRACE_FADE_START, gone at TRACE_LIFE.
export const TRACE_FADE_START = 34;
export const TRACE_LIFE = 48;

// Groove cross-section lanes (x = offset in worm radii, color per lane).
// The centre lanes are far darker than the surrounding sand so crossings
// stay readable; shoulders are light, like piled-up berms catching sun.
export const TRACE_LANES = [-1.24, -0.83, -0.58, 0.58, 0.83, 1.24];
export const TRACE_LANE_COLORS = [0xbb865a, 0xc79a69, 0x583923, 0x583923, 0xc79a69, 0xbb865a];
export const TRACE_OPACITY = 0.69;

// Decal pool caps and stamp steps per quality. Steps are sized against the
// cap so the pool cannot recycle before TRACE_LIFE at cruise speed (20 u/s)
// with the player plus ~6 AI worms in stamp range: stamp rate stays below
// cap / TRACE_LIFE on every tier. Lower tiers stamp coarser and hold fewer
// segments, but grooves never disappear entirely.
export const TRACE_PLAN = {
  high:   { cap: 3200, ownStep: 1.4, aiStep: 2.8 },
  medium: { cap: 3200, ownStep: 1.4, aiStep: 2.8 },
  low:    { cap: 2400, ownStep: 1.8, aiStep: 3.4 },
  ultra:  { cap: 1600, ownStep: 2.6, aiStep: 5.0 },
};
export const TRACE_CAP_MAX = 3200;

export function tracePlan(quality) {
  return TRACE_PLAN[quality] || TRACE_PLAN.medium;
}

// Seconds of trail the pool holds before recycling at the given stamp rate.
export function poolRetentionSeconds(quality, stampsPerSecond) {
  return tracePlan(quality).cap / Math.max(0.001, stampsPerSecond);
}

// Estimated stamp rate: player at cruise plus `aiInRange` AI worms.
export function stampRate(quality, { speed = 20, aiInRange = 6 } = {}) {
  const p = tracePlan(quality);
  return speed / p.ownStep + aiInRange * speed / p.aiStep;
}

// 1 while fresh, smoothstep down to 0 across the fade window.
export function traceAlpha(age) {
  if (!Number.isFinite(age) || age <= TRACE_FADE_START) return 1;
  if (age >= TRACE_LIFE) return 0;
  const t = (age - TRACE_FADE_START) / (TRACE_LIFE - TRACE_FADE_START);
  return 1 - t * t * (3 - 2 * t);
}

// Multiplicative decay to apply to already-written texels when their age
// moves from prevAge to age (atlas path scales bytes in place).
export function traceDecayFactor(prevAge, age) {
  const prev = traceAlpha(prevAge);
  if (prev <= 0) return 0;
  return clamp(traceAlpha(age) / prev, 0, 1);
}
