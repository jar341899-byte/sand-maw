// Frame-budget constants and pure decisions for the 60 FPS target
// (roadmap task 17). Renderers and the main loop import these so the
// numbers are testable without a browser; nothing here touches the DOM.
//
// Measured baseline (2026-12-27, node): simulation costs ~0.15 ms/step
// with 19 worms + 280 food, under 1% of the 16.7 ms frame. The render
// side is the budget risk: full-atlas texture uploads, a 590k-texel
// decay scan in one frame, per-frame array/object allocation for every
// worm body and dust particle, and fixed high device-pixel ratios on
// weak GPUs. The levers below attack those without removing the
// signature effects (dust, grooves, chain motion stay at every scale).

export const TARGET_FPS = 60;
export const FRAME_BUDGET_MS = 1000 / TARGET_FPS;

// Dynamic resolution: step the pixel ratio down before dropping quality
// tiers, so effects survive on weak GPUs. Hysteresis (down above 19 ms,
// up below 12.5 ms) keeps it from oscillating around the budget.
export const DPR_SCALES = [1, 0.85, 0.7, 0.55];
export const DPR_DOWN_MS = 19;
export const DPR_UP_MS = 12.5;
export const DPR_CHECK_MS = 600;

export function nextDprScale(scale, avgFrameMs) {
  const i = Math.max(0, DPR_SCALES.indexOf(scale));
  if (!Number.isFinite(avgFrameMs) || avgFrameMs <= 0) return DPR_SCALES[i];
  if (avgFrameMs > DPR_DOWN_MS) return DPR_SCALES[Math.min(DPR_SCALES.length - 1, i + 1)];
  if (avgFrameMs < DPR_UP_MS) return DPR_SCALES[Math.max(0, i - 1)];
  return DPR_SCALES[i];
}

// Groove atlas (desert-v3): 768x768 RGBA. A needsUpdate re-uploads the
// whole texture, so uploads are throttled from the 32 ms stamp tick to
// ~10 Hz; a groove appearing at most ~96 ms late is imperceptible
// behind a moving worm, and upload bandwidth drops ~3x.
export const ATLAS_TRACK_N = 768;
export const ATLAS_UPLOAD_INTERVAL_S = 0.096;
export const atlasBytes = (trackN = ATLAS_TRACK_N) => trackN * trackN * 4;
export const atlasUploadBytesPerSecond = (intervalS = ATLAS_UPLOAD_INTERVAL_S, trackN = ATLAS_TRACK_N) =>
  atlasBytes(trackN) / intervalS;

// Groove decay: scanning all 589,824 texels in one frame is a periodic
// hitch. Split each pass into chunks scanned one per frame; a pass
// still starts every second and finishes within ~0.3 s at 60 FPS, so
// fade granularity is unchanged while per-frame scan cost drops 16x.
export const GROOVE_SCAN_CHUNKS = 16;
export const GROOVE_SCAN_INTERVAL_S = 1;
export const grooveScanChunk = (texels) => Math.ceil(texels / GROOVE_SCAN_CHUNKS);

// Particle pool caps (desert-v3 high path). Fixed pools, ring reuse:
// emission can never allocate or grow past these, however hard every
// worm drifts at once. Task 18 may shrink them on low tiers; the
// effects themselves are never removed.
export const DUST_BILLBOARD_POOL = 520;
export const DUST_SPRAY_POOL = 420;
