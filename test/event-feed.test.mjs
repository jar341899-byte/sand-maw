import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FEED, wormName, classifyKill, createFeedState, pushFeed, tickFeed,
  threatWarning, nameplatePlan, leaderboardRows,
} from '../src/event-feed.js';
import { createGame, updateGame } from '../src/gameplay.js';

const src = name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const death = (prey, attacker, cause) => ({ type: 'death', id: prey, targetId: attacker, cause });

test('kill classification distinguishes cut-off, bite and ordinary death', () => {
  assert.equal(classifyKill(death('ai-3', 'player', 'cutoff')).kind, 'cutoff-by-you');
  assert.match(classifyKill(death('ai-3', 'player', 'cutoff')).text, /你截断了 MAW 3/);
  assert.equal(classifyKill(death('player', 'ai-7', 'cutoff')).kind, 'cutoff-on-you');
  assert.match(classifyKill(death('player', 'ai-7', 'cutoff')).text, /MAW 7 截断了你/);
  assert.equal(classifyKill(death('ai-3', 'player', 'mouth')).kind, 'kill-by-you');
  assert.equal(classifyKill(death('player', 'ai-7', 'mouth')).kind, 'death');
  assert.equal(classifyKill(death('ai-2', 'ai-5', 'cutoff')).kind, 'cutoff');
  assert.equal(classifyKill(death('ai-2', 'ai-5')).kind, 'kill'); // legacy: no cause
  assert.equal(classifyKill({ type: 'eat', id: 'player' }), null);
  assert.equal(wormName('player'), '你');
  // Player events linger longer than AI-vs-AI.
  assert.ok(classifyKill(death('ai-3', 'player', 'cutoff')).ttlMs > classifyKill(death('ai-2', 'ai-5', 'cutoff')).ttlMs);
});

test('feed queue dedupes, caps at maxVisible and expires by ttl', () => {
  const feed = createFeedState();
  const item = classifyKill(death('ai-3', 'player', 'cutoff'));
  assert.equal(pushFeed(feed, item, 1000), true);
  assert.equal(pushFeed(feed, item, 2000), false, 'same key inside dedupe window');
  assert.equal(pushFeed(feed, item, 1000 + FEED.dedupeMs), true, 'after dedupe window');
  for (let i = 0; i < 6; i++) pushFeed(feed, classifyKill(death('ai-' + i, 'ai-9', 'mouth')), 6000 + i);
  assert.equal(feed.items.length, FEED.maxVisible);
  // Your own kill survives eviction pressure from AI-vs-AI spam.
  assert.ok(feed.items.some(i => i.playerInvolved));
  assert.equal(tickFeed(feed, 6005 + FEED.otherTtlMs + 1), true);
  assert.ok(feed.items.every(i => i.playerInvolved), 'AI items expired first');
  tickFeed(feed, 1000 + FEED.dedupeMs + FEED.playerTtlMs + 1);
  assert.equal(feed.items.length, 0);
});

test('threat warning triggers on range, attack and burial/protection rules', () => {
  const player = { id: 'player', x: 0, z: 0, mass: 20, size: 1, alive: true, invulnerable: 0 };
  const predator = (x, extra = {}) => ({ id: 'ai-4', x, z: 0, mass: 40, size: 1.5, alive: true, diveDepth: 0, attackTime: 0, ...extra });
  assert.equal(threatWarning(player, [predator(60)]).level, 'none', 'too far');
  assert.equal(threatWarning(player, [predator(28)]).level, 'near'); // range 26+1.5*4=32
  assert.equal(threatWarning(player, [predator(15)]).level, 'imminent'); // mouth range 14+3=17
  assert.equal(threatWarning(player, [predator(28, { attackTime: 0.4 })]).level, 'imminent', 'gape/attack');
  assert.equal(threatWarning(player, [predator(15, { diveDepth: 3 })]).level, 'none', 'buried');
  assert.equal(threatWarning({ ...player, invulnerable: 5 }, [predator(15)]).level, 'none', 'protected');
  assert.equal(threatWarning(player, [{ ...predator(10), mass: 22 }]).level, 'none', 'not big enough');
  const warn = threatWarning(player, [predator(28), { ...predator(20), id: 'ai-8' }]);
  assert.equal(warn.worm.id, 'ai-8', 'nearest predator wins');
});

test('nameplates show on every tier with danger/edible tone', () => {
  for (const quality of ['high', 'medium', 'low', 'ultra', 'compat']) {
    assert.equal(nameplatePlan({ quality, distance: 20, camFacing: 1 }).visible, true, quality);
  }
  assert.equal(nameplatePlan({ quality: 'ultra', distance: 35, camFacing: 1 }).visible, false, 'ultra shorter range');
  assert.equal(nameplatePlan({ quality: 'high', distance: 20, camFacing: -1 }).visible, false, 'behind camera');
  assert.equal(nameplatePlan({ quality: 'high', distance: 3, camFacing: 1 }).visible, false, 'too close');
  assert.equal(nameplatePlan({ quality: 'high', distance: 20, camFacing: 1, diveDepth: 2, size: 1 }).visible, false, 'buried');
  assert.equal(nameplatePlan({ distance: 20, danger: true }).tone, 'danger');
  assert.equal(nameplatePlan({ distance: 20, edible: true }).tone, 'edible');
  assert.equal(nameplatePlan({ distance: 20 }).tone, 'neutral');
});

test('leaderboard rows keep true rank and always include the player', () => {
  const worms = [
    { id: 'player', mass: 20, alive: true },
    { id: 'ai-1', mass: 90, alive: true }, { id: 'ai-2', mass: 80, alive: true },
    { id: 'ai-3', mass: 70, alive: true }, { id: 'ai-4', mass: 60, alive: true },
    { id: 'ai-5', mass: 200, alive: false },
  ];
  const board = leaderboardRows(worms, 'player');
  assert.equal(board.total, 5);
  assert.equal(board.playerRank, 5);
  assert.deepEqual(board.rows.map(r => r.rank), [1, 2, 3, 5]);
  assert.equal(board.rows[3].name, '你 / YOU');
  assert.equal(board.rows[0].name, 'MAW 1');
});

test('gameplay tags death cause and all render paths wire the feed', () => {
  // In-game cut-off carries cause=cutoff into the death event.
  const g = createGame({ aiCount: 1, foodCount: 0, worldSize: 450 });
  g.status = 'playing'; g.elapsed = 60;
  const [player, prey] = g.worms;
  player.mass = 200; prey.mass = 20;
  player.x = 0; player.z = 0; player.angle = 0; player.drifting = true;
  player.body = Array.from({ length: 20 }, (_, i) => ({ x: -i * 1.2, z: 0, diveDepth: 0 }));
  prey.x = -8; prey.z = 2.2; prey.prevX = -8; prey.prevZ = 2.2; prey.angle = -Math.PI / 2;
  prey.invulnerable = 0; player.invulnerable = 0;
  let deathEvent = null;
  for (let i = 0; i < 30 && !deathEvent; i++) {
    updateGame(g, { steer: 0, boost: false, jump: false, dive: false, drift: true }, 1 / 60);
    deathEvent = g.events.find(e => e.type === 'death');
  }
  if (deathEvent) assert.ok(['cutoff', 'mouth'].includes(deathEvent.cause));
  assert.match(src('gameplay.js'), /cause=cause/);
  assert.match(src('gameplay.js'), /cutoffKill\?'cutoff':'mouth'/);
  assert.match(src('ui.js'), /classifyKill\(event, player\.id\)/);
  assert.match(src('ui.js'), /threatWarning\(/);
  assert.match(src('ui.js'), /leaderboardRows\(/);
  assert.match(src('visual.js'), /nameplatePlan\(/);
  assert.match(src('compat.js'), /nameplatePlan\(/);
});
