// Cinematic framing: the rider is a small human on a giant worm, so the
// camera sits well back and above the worm's back instead of hugging the
// rider. Pure numbers only, so tests can pin the composition down.
//
// Before (2026-12-27 playtest): follow 2.34 behind the rider, +1.62 above
// the mount point, FOV 58/64 (landscape/portrait), rider scale 1.0 with a
// ~1.2-unit tall figure -> the rider filled roughly 40% of screen height
// in portrait and hid the player's own worm.
export const RIDER_HEIGHT = 1.2;          // unscaled rider figure height (world units)
export const RIDER_SCALE = 0.85;          // rider relative to the worm body
export const CAMERA_HEIGHT_OFFSET = 2.35; // camera height above the mount point
export const CAMERA_FOLLOW_BASE = 4.3;    // camera distance behind the rider
export const CAMERA_FOLLOW_PORTRAIT = 1.12;
export const CAMERA_FOLLOW_SPEED_BONUS = 0.5; // max extra pull-back at speed

export function cinematicFov(portrait) {
  return portrait ? 68 : 62;
}

// Distance behind the rider; grows slightly with speed for a sense of rush.
export function cinematicFollow({ portrait = false, speed = 0 } = {}) {
  const bonus = Math.min(CAMERA_FOLLOW_SPEED_BONUS, Math.max(0, speed - 12) * 0.03);
  return (CAMERA_FOLLOW_BASE + bonus) * (portrait ? CAMERA_FOLLOW_PORTRAIT : 1);
}

// Approximate fraction of screen height the rider occupies, treating the
// rider as a vertical segment seen from the follow camera. Good enough to
// guard the composition: target roughly 0.12-0.25 (a small figure on a
// huge worm), never the ~0.4 of the old framing.
export function riderScreenFraction({ portrait = false, speed = 0 } = {}) {
  const follow = cinematicFollow({ portrait, speed });
  const height = RIDER_HEIGHT * RIDER_SCALE;
  const dy = CAMERA_HEIGHT_OFFSET - height / 2;
  const dist = Math.hypot(follow, dy);
  const angular = 2 * Math.atan((height / 2) / dist);
  return angular / (cinematicFov(portrait) * Math.PI / 180);
}
