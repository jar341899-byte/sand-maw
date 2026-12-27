// Worm shell + mouth parameters, shared by the cinematic worm (worm-v3.js)
// and the standard/low tube + instanced segments (visual.js).
//
// Task 13 audit: ring folds, per-segment dive depth (arch in/out of the
// sand) and a head with rim + dark mouth disc + teeth already existed.
// Gaps were (a) segment/rim materials at roughness .72-.77 with metalness,
// which read as plastic under the sun, (b) mouth opening was a binary
// 1 -> 1.15 scale snap on attack only, with a flat dark disc and no cavity
// glow, and (c) no opening cue while closing on prey. This module owns the
// numbers so tests can pin them; rendering stays in visual.js / worm-v3.js.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Dry chitin: near-full roughness, no metalness on any tier. The cinematic
// worm already sat at .97; segments/rim/tube now match that family.
export const SHELL_MATERIAL = {
  cinematic: { roughness: 0.97, metalness: 0 },
  tube: { roughness: 0.95, metalness: 0, bumpScale: 0.22 },
  segment: { roughness: 0.94, metalness: 0 },
  rim: { roughness: 0.9, metalness: 0 },
  tooth: { roughness: 0.78, metalness: 0 },
};

// Annulus profile for the cinematic body: broad raised shoulder, deep
// groove lip, compressed inner fold. Peak-to-groove swing is ~12% of the
// radius, which is what makes the rings read at distance without turning
// the silhouette into a tire tread.
export const RING = { base: 0.932, shoulder: 0.058, groove: 0.067, innerFold: 0.021, flute: 0.014 };
export function ringRadiusFactor(shoulder, groove, innerFold, flute, irregular = 0) {
  return RING.base + RING.shoulder * shoulder - RING.groove * groove
    - RING.innerFold * innerFold - RING.flute * flute + irregular;
}
// Standard/low tube fold: same annulus idea, coarser mesh.
export function tubeFold(phase) {
  return 0.88 + 0.105 * Math.cos(phase) + 0.025 * Math.cos(phase * 2);
}

// --- Mouth opening -------------------------------------------------------
// open is 0 (sealed) .. 1 (full gape). Timing only: the warning UI / event
// feed belongs to task 15, this is model + animation.
export const MOUTH = {
  closedScale: 0.84,      // rim/teeth/disc scale when sealed
  openScale: 1.3,         // ... at full gape (was a 1.15 snap)
  approachRange: 16,      // prey distance (world units, + size) where the jaw starts to part
  approachOpen: 0.72,     // partial gape while closing in, before the strike
  emergeOpen: 0.55,       // bursting out of the sand reads as a gape
  openRate: 7,            // 1/s damping toward a wider target (fast strike)
  closeRate: 3.2,         // ... and a slower settle shut
  glowColor: 0xff5a1f,    // orange cavity glow, as in the reference stills
  glowMax: 1.7,           // emissiveIntensity at full gape
  cavityColor: 0x1d100c,  // deep cavity when sealed (darker than old 0x291b18)
};

export function mouthOpenTarget({ attack = false, airborne = false, diveState = 'surface', diveDepth = 0, size = 1, preyDistance = Infinity } = {}) {
  // Fully under the sand the jaw is sealed; it parts as the head emerges.
  if (diveState === 'submerged' || diveDepth >= Math.max(0.36, size)) return 0;
  let target = (attack || airborne) ? 1 : 0;
  if (diveState === 'emerging') target = Math.max(target, MOUTH.emergeOpen);
  const range = MOUTH.approachRange + Math.max(0, size) * 2;
  if (Number.isFinite(preyDistance) && preyDistance < range) {
    const closeness = 1 - clamp(preyDistance / range, 0, 1);
    target = Math.max(target, MOUTH.approachOpen * closeness * closeness);
  }
  // Half-buried heads cannot gape fully.
  const buried = clamp(diveDepth / Math.max(0.36, size), 0, 1);
  return clamp(target * (1 - buried * 0.85), 0, 1);
}

// Frame-rate independent approach; opening is faster than closing so the
// strike snaps wide but settles shut without a visible pop.
export function stepMouth(current, target, dt) {
  const rate = target > current ? MOUTH.openRate : MOUTH.closeRate;
  const next = current + (target - current) * (1 - Math.exp(-Math.max(0, dt) * rate));
  return clamp(next, 0, 1);
}

export function mouthScale(open) {
  return MOUTH.closedScale + (MOUTH.openScale - MOUTH.closedScale) * clamp(open, 0, 1);
}
// Cavity glow only shows once the jaw is meaningfully parted.
export function mouthGlow(open) {
  const o = clamp(open, 0, 1);
  return MOUTH.glowMax * o * o * (3 - 2 * o);
}
