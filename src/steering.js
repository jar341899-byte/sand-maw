// Steering inertia, body-chain curvature and cut-off rules (task 11):
// the head turns first, the body follows as a delayed chain in an S, wide
// drifts and sharp cut-offs across a rival's path both work.
// Pure numbers/functions so tests can pin the feel down.
//
// Before (task 11 audit): heading rate switched on/off instantly at the
// turn-rate cap (no angular acceleration, so the head snapped), the body
// distance chain preserved spacing but allowed unlimited fold angles
// between segments, and predation only counted the attacker's mouth —
// cutting across a rival's path with the body never triggered anything.
// Velocity grip lag (drift slip) and exact segment spacing already existed
// in gameplay.js and are kept.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const angleDiff = (to, from) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// Angular acceleration toward the desired heading rate (rad/s^2). At the
// base turn rate 2.65 rad/s the head reaches full lock in ~0.15s (9 frames)
// and unwinds symmetrically, so a held-then-released steer turns the same
// total angle as before — inertia you can feel, without stealing rotation.
export const ANGULAR_ACCEL = 18;
export const ANGULAR_DECEL = 18;

// Max direction change between neighbouring body segments (spacing ~0.94).
// Normal turning bends ~0.13-0.15 rad/segment (turn radius 6.5-7.5), so
// 0.65 only stops folds/kinks; minimum body turn radius ~1.5 units.
export const MAX_SEGMENT_BEND = 0.65;

// Cut-off: the attacker must be turning hard (or drifting) and big enough
// to eat the prey; cruising straight into someone is not a cut-off.
export const CUTOFF_MIN_HEADING_RATE = 1.4; // rad/s, ~half of base lock
export const CUTOFF_SKIP_SEGMENTS = 3;      // ignore attacker's head/neck

// One heading step with angular inertia. `desiredRate` is the signed rate
// the input asks for (already capped by size/state in gameplay.js);
// `maxStep` optionally caps the angle change (target-angle steering must
// not overshoot). Returns the new heading and the actual heading rate.
export function stepHeading(angle, headingRate, desiredRate, dt, maxStep = Infinity, accelScale = 1) {
  const rate = Number.isFinite(headingRate) ? headingRate : 0;
  const desired = Number.isFinite(desiredRate) ? desiredRate : 0;
  // Symmetric accel/decel (see constants): wind-up deficit is repaid on
  // release, counter-steer crosses zero at the same rate it built up.
  const building = (rate === 0 || Math.sign(desired) === Math.sign(rate)) && Math.abs(desired) > Math.abs(rate);
  const accel = (building ? ANGULAR_ACCEL : ANGULAR_DECEL) * accelScale;
  const nextRate = rate + clamp(desired - rate, -accel * dt, accel * dt);
  let step = nextRate * dt;
  let outRate = nextRate;
  if (Math.abs(step) > maxStep) {
    step = Math.sign(step) * maxStep;
    outRate = dt > 0 ? step / dt : 0; // arrived: no residual spin
  }
  return { angle: Math.atan2(Math.sin(angle + step), Math.cos(angle + step)), headingRate: outRate };
}

// Clamp a segment direction so it bends at most MAX_SEGMENT_BEND from the
// previous segment's direction. Spacing is preserved by the caller, which
// places the point at fixed distance along the returned direction.
export function limitBend(prevDirAngle, dirAngle, maxBend = MAX_SEGMENT_BEND) {
  const diff = angleDiff(dirAngle, prevDirAngle);
  return prevDirAngle + clamp(diff, -maxBend, maxBend);
}

export function cutoffEligible(attacker = {}, prey = {}, eatRatio = 1.28) {
  if (!(attacker.mass >= prey.mass * eatRatio)) return false;
  return Boolean(attacker.drifting) || Math.abs(attacker.headingRate || 0) >= CUTOFF_MIN_HEADING_RATE;
}

function pointSegmentDistSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, k = dx * dx + dz * dz;
  const t = k < 1e-10 ? 0 : clamp(((px - ax) * dx + (pz - az) * dz) / k, 0, 1);
  return (px - (ax + t * dx)) ** 2 + (pz - (az + t * dz)) ** 2;
}

function segmentsCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d2 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  const d3 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d4 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

// Segment-segment distance: 0 when they cross, else endpoint distances.
export function segmentSegmentDistSq(ax, az, bx, bz, cx, cz, dx, dz) {
  if (segmentsCross(ax, az, bx, bz, cx, cz, dx, dz)) return 0;
  return Math.min(
    pointSegmentDistSq(ax, az, cx, cz, dx, dz),
    pointSegmentDistSq(bx, bz, cx, cz, dx, dz),
    pointSegmentDistSq(cx, cz, ax, az, bx, bz),
    pointSegmentDistSq(dx, dz, ax, az, bx, bz),
  );
}

// Did the prey's swept head path (prev -> now, so no frame tunnelling) run
// into the attacker's body? Head/neck segments are skipped: that contact
// is the mouth's business, a cut-off is the flank crossing the path.
// Submerged attacker segments (diveDepth given) do not block.
export function headSweptHitsBody(prevX, prevZ, x, z, body = [], radius = 1, skip = CUTOFF_SKIP_SEGMENTS, maxDiveDepth = Infinity) {
  const rSq = radius * radius;
  for (let i = Math.max(1, skip); i < body.length; i++) {
    const p = body[i - 1], q = body[i];
    if ((p.diveDepth || 0) > maxDiveDepth && (q.diveDepth || 0) > maxDiveDepth) continue;
    if (segmentSegmentDistSq(prevX, prevZ, x, z, p.x, p.z, q.x, q.z) <= rSq) return true;
  }
  return false;
}
