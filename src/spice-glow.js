// Spice / glow-orb presentation + distribution parameters (task 14).
// Pure logic shared by gameplay.js (chain spawning), visual.js (3D glow),
// compat.js (2D glow) and ui.js (HUD pop) so every path agrees.
//
// Reference effect: glowing orbs scattered in strings across the sand,
// readable even on shadowed dune faces; eating one gives instant feedback
// (burst + length/score numbers pop).

export const SPICE = Object.freeze({
  clusterCount: 10,
  chainShare: 0.78,       // share of spawns placed on a cluster chain
  chainHalfLength: 6.5,   // chain spans 13 world units end to end
  chainCurve: 1.8,        // sideways bow at chain centre (arc, not a disc)
  chainJitter: 0.8,       // per-orb scatter around the arc
  richShare: 0.12,        // crystal share
  // Glow: emissive dominates diffuse so orbs read on shadow faces where
  // the sun term is near zero. 1.15 vs the old 0.45.
  emissive: 0xff9a2e,
  emissiveIntensity: 1.15,
  coreColor: 0xffc46b,
  richColor: 0xffe3a1,
  haloColor: 0xf5a83e,
  haloOpacity: 0.52,
  haloScale: 2.6,         // halo ring radius / core size
  pulseRate: 2.6,
  pulseDepth: 0.16,       // ±16% size breathing, phase-offset per orb
});

// Point on a cluster's arc chain. u in [0,1] along the chain; jitter values
// in [-1,1]. Max distance from centre stays < 8 so chains read as one string
// inside the old cluster radius.
export function chainPoint(center, angle, u, jitterAlong = 0, jitterSide = 0) {
  const t = Math.max(0, Math.min(1, u)) * 2 - 1;
  const along = t * SPICE.chainHalfLength + jitterAlong * SPICE.chainJitter;
  const side = Math.sin(t * Math.PI) * SPICE.chainCurve + jitterSide * SPICE.chainJitter;
  const ca = Math.cos(angle), sa = Math.sin(angle);
  return { x: center.x + along * ca - side * sa, z: center.z + along * sa + side * ca };
}

export function spiceSize(value, kind) {
  const v = Math.max(0.2, Number(value) || 1);
  const base = 0.06 + Math.sqrt(v) * 0.075; // spice(2)≈0.166, crystal(5)≈0.228
  return Math.max(0.09, Math.min(0.26, kind === 'crystal' ? base * 1.12 : base));
}

export function spicePulse(time, phase) {
  return 1 + SPICE.pulseDepth * Math.sin(time * SPICE.pulseRate + phase);
}

// Halo is never dropped entirely (task 18: degrade, don't remove); low and
// ultra get a smaller, fainter ring instead of none.
export function haloPlan(quality) {
  if (quality === 'ultra') return { visible: true, opacity: 0.42, scale: 2.0 };
  if (quality === 'low') return { visible: true, opacity: 0.46, scale: 2.2 };
  return { visible: true, opacity: SPICE.haloOpacity, scale: SPICE.haloScale };
}

// Instant pickup burst at the orb's position (not the worm's head).
export function pickupBurst(value, kind) {
  const rich = kind === 'crystal' || (Number(value) || 0) >= 5;
  return rich
    ? { count: 18, strength: 1.35, radius: 0.95 }
    : { count: 11, strength: 0.95, radius: 0.75 };
}

// HUD length/score pop: quick overshoot then settle, ~380ms.
export const HUD_POP_MS = 380;
export function hudPopScale(elapsedMs) {
  const t = Math.max(0, Math.min(1, (Number(elapsedMs) || 0) / HUD_POP_MS));
  if (t >= 1) return 1;
  return 1 + 0.28 * Math.sin(t * Math.PI) * (1 - t * 0.55);
}
