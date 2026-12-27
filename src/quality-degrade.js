// Quality degradation contract (task 18): lower tiers thin particles,
// decals and glow, but the three signature effects — dust plume, groove
// trail, body-chain motion — never disappear on any tier, compat included.
//
// Audit before this module: ultra/low gated dust emission to the player
// (ultra: only while boosting/drifting), so rival worms threw no sand at
// all on low tiers; switching to ultra cleared the dust layer; compat 2D
// had no groove trail whatsoever and only emitted dust while the player
// boosted. Halo (spice-glow) and groove pools (trail-groove) already
// degraded without vanishing; steering/chain physics is quality-blind.
import { DUST_QUALITY_SCALE, dustIntensity } from './dust-emission.js';
import { TRACE_PLAN, TRACE_OPACITY } from './trail-groove.js';
import { haloPlan } from './spice-glow.js';
import { ANGULAR_ACCEL, ANGULAR_DECEL, MAX_SEGMENT_BEND } from './steering.js';

export const QUALITY_TIERS = ['high', 'medium', 'low', 'ultra', 'compat'];

// Per-tier budgets. Every number that gates a signature effect stays > 0
// and non-increasing down the tiers; tests pin both properties.
const TABLE = {
  high:   { dustDrawCap: 1000, emitterRange: 48, aiMinIntensity: 0,    pointSize: 64, grooveRange: 58 },
  medium: { dustDrawCap: 700,  emitterRange: 48, aiMinIntensity: 0,    pointSize: 48, grooveRange: 58 },
  low:    { dustDrawCap: 120,  emitterRange: 44, aiMinIntensity: 0.15, pointSize: 26, grooveRange: 58 },
  ultra:  { dustDrawCap: 60,   emitterRange: 40, aiMinIntensity: 0.30, pointSize: 15, grooveRange: 32 },
  compat: { dustDrawCap: 35,   emitterRange: 38, aiMinIntensity: 0.30, pointSize: 12, grooveRange: 32 },
};

// Compat stamps grooves into a small ring buffer of marks instead of a
// decal pool; sized so a cruise trail survives the shared 48s trace life
// for the player plus nearby rivals at coarse steps.
const COMPAT_GROOVE = { cap: 1200, ownStep: 3.4, aiStep: 6.5, opacity: 0.5 };

export function signaturePlan(quality = 'high') {
  const tier = TABLE[quality] ? quality : 'medium';
  const t = TABLE[tier];
  const groove = tier === 'compat' ? COMPAT_GROOVE : { ...TRACE_PLAN[tier], opacity: TRACE_OPACITY };
  const halo = haloPlan(tier === 'compat' ? 'ultra' : tier);
  return {
    tier,
    dust: {
      scale: DUST_QUALITY_SCALE[tier] ?? 0.25, // compat thins like ultra
      drawCap: t.dustDrawCap,
      emitterRange: t.emitterRange,
      aiMinIntensity: t.aiMinIntensity,
      pointSize: t.pointSize,
    },
    groove: { ...groove, range: t.grooveRange },
    glow: { visible: halo.visible, opacity: halo.opacity, scale: halo.scale },
    // Chain motion is simulation, not rendering: identical on every tier.
    chain: { angularAccel: ANGULAR_ACCEL, angularDecel: ANGULAR_DECEL, maxSegmentBend: MAX_SEGMENT_BEND },
  };
}

// Who may throw sand this tick. The player always emits (cruise trail
// included) on every tier; rivals are thinned by range and, on low tiers,
// by intensity — a hard-drifting rival still plumes, a cruising one may
// not. Nobody is gated to zero.
export function dustEmitterAllowed(quality, worm = {}, { isPlayer = false, distance = 0 } = {}) {
  const { dust } = signaturePlan(quality);
  if (distance > dust.emitterRange) return false;
  if (isPlayer) return true;
  return dustIntensity(worm) >= dust.aiMinIntensity;
}
