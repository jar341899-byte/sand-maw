// Warm yellow / earth-brown grade (task 16): one palette for sky, fog, sun,
// hemisphere fill, sand and the HUD panels, shared by every render path
// (visual.js film + standard, desert-v3 dust, compat 2D) so the tiers cannot
// drift apart into blue-grey sky over warm sand again.
//
// Before: film sky upper was blue-grey (.46,.49,.51), hemisphere fill was
// blue-white (0xd8dce3/0xd9e1ea), fog was pale grey-tan (0xc1b39f/0xb3a08c)
// and sand was desaturated (0xb19a80) — strong sun, but the air read cool.
// UI panel alpha/widths were scattered literals (.42–.83, feed wider than
// the rank panel it hangs under).
const freeze = o => Object.freeze(o);

export const GRADE = freeze({
  film: freeze({
    fog: 0xc9a97e, exposure: 1.06,
    sun: 0xffe3bd, sunIntensity: 4.0,
    hemiSky: 0xf2ddba, hemiGround: 0x8a6849, hemiIntensity: 1.02,
    skyHorizon: freeze([0.83, 0.69, 0.50]),
    skyUpper: freeze([0.55, 0.46, 0.36]),
  }),
  standard: freeze({
    fog: 0xc2a37c, exposure: 1.0,
    sun: 0xffdfb4, sunIntensity: 3.65,
    hemiSky: 0xeed9b8, hemiGround: 0x7d5c3e, hemiIntensity: 0.92,
    skyHorizon: freeze([0.80, 0.66, 0.48]),
    skyUpper: freeze([0.50, 0.42, 0.33]),
  }),
  // Same sand albedo on every tier; warmth comes from light + air, so
  // switching quality must not change the ground colour.
  sand: 0xbd9c72,
  // Dust-cloud distance haze (desert-v3): bright warm aerosol, not dark smoke.
  dustFog: freeze([0.62, 0.49, 0.34]),
  compat: freeze({
    skyTop: '#4a3524', skyMid: '#9a6f47', skyHorizon: '#f0c48d',
    landNear: '#d9a66d', landFar: '#815337',
  }),
});
export const gradeFor = film => (film ? GRADE.film : GRADE.standard);

// HUD panels: translucent dark-brown glass, small enough to leave the arena
// and the touch buttons clear, opaque enough for cream text over bright sand.
// ui.css mirrors these numbers as --sm-panel-* variables; the test asserts
// the two stay in sync.
export const UI_PANEL = freeze({
  alpha: 0.52,        // vitals / rank / feed / warning / icon buttons
  alphaStrong: 0.62,  // emphasised rows (own kill feed, imminent warning)
  alphaMenu: 0.80,    // modal card only; still lets the desert show through
  vitalsMaxPx: 140,
  rankMaxPx: 140,
  feedMaxPx: 190,
  feedMobileMaxPx: 140,
  warningMaxVw: 92,
});

export const rgbOf = hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
// Warm = red channel clearly above blue (yellow/earth, never blue-grey air).
export const isWarm = rgb => rgb[0] > rgb[1] && rgb[1] >= rgb[2] && rgb[0] - rgb[2] >= 0.08;
export const glslVec3 = rgb => `vec3(${rgb.map(v => v.toFixed(3)).join(',')})`;
