// Rider balance pose: bank into turns, arms spread on the hook poles,
// feet planted on the worm's back, pitch following the body slope.
// Pure numbers/functions so tests can pin the pose down.
//
// Before (task 8 audit): bank came only from driftAngle/tailSlip with a
// fixed 0.28-per-frame lerp (frame-rate dependent, no lean in a normal
// turn), clamped at a huge 0.78 rad; rotating the whole figure about the
// soles then lifted one boot ~0.28 units and drove the other into the
// worm. Arm pull/lift only engaged while drifting, and there was no
// pitch, so the rider stayed upright while the worm climbed a dune face.
import { dampStep } from './camera-motion.js';

export const BANK_MAX = 0.42;        // rad, ~24 degrees of lean at full drift
export const BANK_DAMP = 5;          // 1/s, lean settles in ~0.4s, no snap
export const FOOT_STANCE = 0.407;    // boot centre |z| in rider local units
export const FOOT_LIFT_SHARE = 0.75; // share of stance*sin(bank) raised back
export const PITCH_MAX = 0.35;       // rad, rider pitch following body slope
export const PITCH_SHARE = 0.7;      // follow most, not all, of the slope

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Target lean from drift slip plus turn rate, so a plain steering turn
// leans too, not only a drift. Sign convention matches the old code:
// positive driftAngle banks positive (rotateX in visual.js). Turning
// with headingRate > 0 makes velocity lag, i.e. driftAngle < 0, so the
// turn term carries the opposite sign to lean the same way.
export function bankTarget(driftAngle = 0, headingRate = 0, drifting = false) {
  const slip = clamp(driftAngle || 0, -1, 1) * (drifting ? 0.66 : 0.45);
  const turn = -clamp(headingRate || 0, -2.65, 2.65) * 0.07;
  return clamp(slip + turn, -BANK_MAX, BANK_MAX) + 0;
}
export function stepBank(bank, driftAngle, headingRate, drifting, dt) {
  return dampStep(bank, bankTarget(driftAngle, headingRate, drifting), dt, BANK_DAMP);
}

// Rotating about the sole line drops the inside boot below the mount
// point by stance*sin(bank). Raise the figure by most of that so the
// inside boot plants into the curved back instead of clipping through
// it, while the outside boot stays close enough to read as planted.
export function footLift(bank) {
  return FOOT_STANCE * Math.abs(Math.sin(clamp(bank, -BANK_MAX, BANK_MAX))) * FOOT_LIFT_SHARE;
}
// Boot heights in rider local units after lift; side -1/+1.
export function footHeight(side, bank) {
  return footLift(bank) + side * FOOT_STANCE * Math.sin(clamp(bank, -BANK_MAX, BANK_MAX));
}

// Slight crouch under lean/boost sells weight without moving the boots:
// it is subtracted from the same lift, never below the planted depth.
export function crouch(bank, boosting = false) {
  return clamp(Math.abs(bank) * 0.05 + (boosting ? 0.025 : 0), 0, 0.05);
}

// Pitch from the terrain/body slope along travel (rise over run).
export function pitchTarget(slope = 0) {
  return clamp(Math.atan(slope || 0) * PITCH_SHARE, -PITCH_MAX, PITCH_MAX) + 0;
}

// Arm balance pose, continuous in bank (not gated on drifting): the
// outside arm stretches and lifts, the inside arm pulls in and drops,
// like hauling on the two hook poles to hold the lean. Hand and hook
// share the shoulder pivot in rider-v3.js, so the grasp cannot split.
export function armPose(side, bank, { airborne = false, boosting = false } = {}) {
  const lean = clamp(bank, -BANK_MAX, BANK_MAX);
  const pull = side * lean;                       // + outside, - inside
  return {
    pull,
    lift: clamp(pull, -1, 1) * 0.34 + (airborne ? 0.075 : boosting ? -0.035 : 0),
    spread: 0.11 * pull,                          // rotation.x contribution
    yaw: -0.13 * pull,                            // rotation.y contribution
    roll: -0.18 * pull,                           // rotation.z contribution
  };
}
