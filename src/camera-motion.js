// Camera motion feel: damped heading lag, smoothed roll, temporary orbit
// and zoom. Pure numbers/functions so tests can pin the feel down.
//
// Before (task 7 audit): heading already lagged via damp(dt,3.2), ground
// clearance was clamped, but roll was applied instantly from driftAngle
// (jitter when drift flickers) and there was no orbit/zoom input at all.
export const HEADING_DAMP = 3.2;      // yaw lag: heading chases the worm
export const ROLL_DAMP = 4.5;         // roll smoothing rate (1/s)
export const ROLL_MAX = 0.12;         // rad, ~7 degrees, gentle tilt only
export const ORBIT_MAX = 1.1;         // rad, ~63 degrees either side
export const ORBIT_DAMP = 6;          // orbit input smoothing (1/s)
export const ORBIT_RETURN_DAMP = 0.7; // orbit eases back behind the worm
export const ZOOM_MIN = 0.75;         // closer than default follow
export const ZOOM_MAX = 1.7;          // pulled further back
export const ZOOM_DAMP = 6;
export const GROUND_CLEARANCE = 1.35; // camera never closer than this to sand

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Frame-rate independent exponential damping factor; never overshoots,
// even at 1 FPS (dt clamped by caller, factor stays in [0,1)).
export function dampFactor(dt, k) {
  return 1 - Math.exp(-Math.max(0, dt) * k);
}
export function dampStep(current, target, dt, k) {
  return current + (target - current) * dampFactor(dt, k);
}

// Shortest signed angle from a to b, in (-PI, PI].
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// One heading-lag step: yaw chases the target heading without overshoot.
export function stepHeading(heading, target, dt) {
  return heading + angleDelta(heading, target) * dampFactor(dt, HEADING_DAMP);
}

// Target camera roll from drift and turn rate. Sign: drifting/turning one
// way tilts the horizon the opposite way (banked chase-cam feel).
export function rollTarget(driftAngle = 0, headingRate = 0) {
  return clamp(-clamp(driftAngle, -1, 1) * 0.1 - headingRate * 0.06, -ROLL_MAX, ROLL_MAX) + 0;
}
export function stepRoll(roll, driftAngle, headingRate, dt) {
  return dampStep(roll, rollTarget(driftAngle, headingRate), dt, ROLL_DAMP);
}

// Orbit offset: player drags to look around; offset is clamped and, once
// released, eases back to behind-the-worm so steering stays readable.
export function clampOrbit(yaw) {
  return clamp(yaw, -ORBIT_MAX, ORBIT_MAX);
}
export function stepOrbit(yaw, targetYaw, dt, released) {
  const target = released ? 0 : clampOrbit(targetYaw);
  return dampStep(yaw, target, dt, released ? ORBIT_RETURN_DAMP : ORBIT_DAMP);
}

export function clampZoom(zoom) {
  return clamp(zoom, ZOOM_MIN, ZOOM_MAX);
}
export function stepZoom(zoom, targetZoom, dt) {
  return dampStep(zoom, clampZoom(targetZoom), dt, ZOOM_DAMP);
}

// Minimum horizontal distance from the rider so the camera cannot end up
// inside the worm body when zoomed in or the worm grows.
export function minFollowDistance(range = 1) {
  return Math.max(2.6, range * 1.15);
}
export function clampFollowDistance(distance, range = 1) {
  return Math.max(distance, minFollowDistance(range));
}
