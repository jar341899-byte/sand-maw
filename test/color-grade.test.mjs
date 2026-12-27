import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GRADE, UI_PANEL, gradeFor, rgbOf, isWarm, glslVec3} from '../src/color-grade.js';
import {FOG_DENSITY, fogFactor} from '../src/dune-detail.js';

const src = name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

test('palette is warm yellow / earth-brown on every tier, no blue-grey air', () => {
  for (const tier of ['film', 'standard']) {
    const g = GRADE[tier];
    for (const key of ['fog', 'sun', 'hemiSky', 'hemiGround']) {
      assert.ok(isWarm(rgbOf(g[key])), `${tier}.${key} warm`);
    }
    assert.ok(isWarm(g.skyHorizon), `${tier} sky horizon warm`);
    assert.ok(isWarm(g.skyUpper), `${tier} sky upper warm, not blue-grey`);
    // Horizon brighter than upper sky so the haze band reads at eye level.
    assert.ok(g.skyHorizon[0] > g.skyUpper[0] + 0.15, `${tier} horizon glow`);
  }
  assert.ok(isWarm(rgbOf(GRADE.sand)), 'sand warm');
  assert.ok(isWarm(GRADE.dustFog), 'dust haze warm');
  for (const key of ['skyTop', 'skyMid', 'skyHorizon']) {
    const hex = parseInt(GRADE.compat[key].slice(1), 16);
    assert.ok(isWarm(rgbOf(hex)), `compat ${key} warm`);
  }
  assert.equal(gradeFor(true), GRADE.film);
  assert.equal(gradeFor(false), GRADE.standard);
});

test('strong directional sun with haze that layers, not washes', () => {
  assert.ok(GRADE.film.sunIntensity >= 3.8, 'film sun strong');
  assert.ok(GRADE.standard.sunIntensity >= 3.4, 'standard sun strong');
  assert.ok(GRADE.film.sunIntensity > GRADE.standard.sunIntensity);
  for (const tier of ['film', 'standard']) {
    const g = GRADE[tier];
    assert.ok(g.exposure >= 0.98 && g.exposure <= 1.12, `${tier} exposure sane`);
    // Hemisphere fill supports the sun, never replaces it.
    assert.ok(g.hemiIntensity < g.sunIntensity / 3, `${tier} fill subordinate`);
  }
  // Fog colour is the horizon colour: distant dunes melt into the sky band.
  assert.ok(Math.abs(rgbOf(GRADE.film.fog)[0] - GRADE.film.skyHorizon[0]) < 0.06);
  assert.ok(fogFactor(FOG_DENSITY.film, 30) < 0.06, 'near field clear');
  assert.ok(fogFactor(FOG_DENSITY.film, 200) > 0.75, 'horizon hazed out');
});

test('HUD panels are translucent and size-capped', () => {
  assert.ok(UI_PANEL.alpha >= 0.45 && UI_PANEL.alpha <= 0.58, 'panel see-through but readable');
  assert.ok(UI_PANEL.alphaStrong > UI_PANEL.alpha && UI_PANEL.alphaStrong <= 0.65);
  assert.ok(UI_PANEL.alphaMenu > UI_PANEL.alphaStrong && UI_PANEL.alphaMenu <= 0.85);
  assert.ok(UI_PANEL.vitalsMaxPx <= 150 && UI_PANEL.rankMaxPx <= 150, 'side panels small');
  assert.ok(UI_PANEL.feedMaxPx <= 200 && UI_PANEL.feedMobileMaxPx <= 150);
  // Portrait 540px: vitals + rank + margins leave the centre arena clear.
  assert.ok(UI_PANEL.vitalsMaxPx + UI_PANEL.rankMaxPx + 28 < 540 * 0.65);
  assert.ok(UI_PANEL.warningMaxVw <= 95);
});

test('ui.css mirrors UI_PANEL numbers', () => {
  const css = src('ui.css');
  const alpha = name => {
    const m = css.match(new RegExp(`--sm-panel${name}: rgba\\(\\d+, \\d+, \\d+, ([\\d.]+)\\)`));
    assert.ok(m, `--sm-panel${name} defined`);
    return parseFloat(m[1]);
  };
  assert.equal(alpha(''), UI_PANEL.alpha);
  assert.equal(alpha('-strong'), UI_PANEL.alphaStrong);
  assert.equal(alpha('-menu'), UI_PANEL.alphaMenu);
  assert.match(css, new RegExp(`\\.sm-vitals \\{background:var\\(--sm-panel\\);max-width:${UI_PANEL.vitalsMaxPx}px;\\}`));
  assert.match(css, new RegExp(`\\.sm-rank-panel \\{background:var\\(--sm-panel\\);max-width:${UI_PANEL.rankMaxPx}px;\\}`));
  assert.match(css, new RegExp(`\\.sm-feed \\{width:min\\(${UI_PANEL.feedMaxPx}px,42vw\\);\\}`));
  assert.match(css, new RegExp(`\\.sm-feed \\{width:min\\(${UI_PANEL.feedMobileMaxPx}px,38vw\\);\\}`));
  assert.match(css, new RegExp(`max-width:${UI_PANEL.warningMaxVw}vw`));
});

test('all render paths wire the shared grade', () => {
  const visual = src('visual.js');
  assert.match(visual, /from '\.\/color-grade\.js'/);
  assert.match(visual, /gradeFor\(film\)/);
  assert.match(visual, /glslVec3\(GRADE\.film\.skyUpper\)/);
  assert.match(visual, /glslVec3\(GRADE\.standard\.skyHorizon\)/);
  assert.equal((visual.match(/GRADE\.sand/g) || []).length, 3, 'all sand materials share albedo');
  assert.doesNotMatch(visual, /0xd8dce3|0xd9e1ea|0xb3a08c|0xc4ac91|0xb19a80/, 'old cool literals gone');
  assert.match(src('cinematic-lighting.js'), /CINEMA_FOG = GRADE\.film\.fog/);
  assert.match(src('desert-v3.js'), /glslVec3\(GRADE\.dustFog\)/);
  assert.match(src('compat.js'), /GRADE\.compat\.skyTop/);
  assert.equal(glslVec3([0.5, 0.25, 1]), 'vec3(0.500,0.250,1.000)');
});
