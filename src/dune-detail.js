// Two-layer dune detail parameters (task 12): large undulation comes from
// terrain.js (relief ~9.6 units, max slope ~0.61); this module owns the
// near-field wind-ripple layer and the distance haze so both render paths
// (desert-v3 high tier, visual.js medium/low) share one measurable plan.
//
// Before: high tier ripple wavelength was ~3.8 units at amplitude .062 with
// normalScale .30 and a 19-unit PBR tile — wind ripples were barely visible;
// fog density .0082/.0085 fogged ~62% at 120 units, washing mid-distance
// dune layers into one silhouette.
export const RIPPLE = Object.freeze({
  // freq is radians per world unit along the wind axis; wavelength=2π/freq.
  high: Object.freeze({freq: 2.6, crestAmp: 0.11, valleyAmp: 0.08, fadeNear: 30, fadeFar: 110, normalScale: 0.55, tileUnits: 13}),
  medium: Object.freeze({freq: 5.8, crestAmp: 0.16, valleyAmp: 0.27, fadeNear: 20, fadeFar: 95}),
  low: Object.freeze({freq: 4.2, crestAmp: 0.14, valleyAmp: 0, fadeNear: 18, fadeFar: 75}),
});
export const rippleWavelength = plan => Math.PI * 2 / plan.freq;
// Ripples stay full-strength inside fadeNear and are gone by fadeFar so the
// far field reads as clean dune silhouettes, not shimmering noise.
export function rippleFade(plan, distance) {
  const t = Math.max(0, Math.min(1, (distance - plan.fadeNear) / (plan.fadeFar - plan.fadeNear)));
  return 1 - t * t * (3 - 2 * t);
}

// Exponential-squared haze. Lower than the old .0082/.0085 so dune layers at
// 60–140 units stay separable, while the horizon (~200) still hazes out.
export const FOG_DENSITY = Object.freeze({film: 0.0068, standard: 0.0072});
export const fogFactor = (density, distance) => 1 - Math.exp(-((density * distance) ** 2));

// Height tint: crests catch light, troughs sit darker/cooler. Applied in the
// high-tier fragment shader from world Y; strength is a diffuse multiplier.
export const HEIGHT_TINT = Object.freeze({lowY: -3.5, highY: 4.5, strength: 0.10});
export function heightTint(y) {
  const t = Math.max(0, Math.min(1, (y - HEIGHT_TINT.lowY) / (HEIGHT_TINT.highY - HEIGHT_TINT.lowY)));
  return 1 + (t - 0.5) * 2 * HEIGHT_TINT.strength;
}
