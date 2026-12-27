// Event feed, threat warning and nameplate rules (task 15): pure logic so
// queueing/dedupe/lifetimes and warning triggers are unit-testable.
// The HUD (ui.js), 3D labels (visual.js) and 2D labels (compat.js) share it.

export const FEED = Object.freeze({
  maxVisible: 3,          // rows shown at once, newest on top
  dedupeMs: 4000,         // same key inside this window is dropped
  playerTtlMs: 4200,      // events involving the player linger longer
  otherTtlMs: 3200,       // AI-vs-AI events
  warnRangeBase: 26,      // threat warning range = base + size * perSize
  warnRangePerSize: 4,
  imminentBase: 14,       // imminent (mouth) range = base + size * perSize
  imminentPerSize: 2,
  nameplateRange: 43,     // matches the old high-quality label cutoff
  nameplateRangeUltra: 30,
  nameplateMinDistance: 6,
});

export function wormName(id) {
  if (id === 'player') return '你';
  return 'MAW ' + String(id ?? '').replace(/^ai-?/, '');
}

// Classify a death event. Gameplay tags cause: 'cutoff' (flank intercept,
// task 11) vs 'mouth' (ordinary bite). event.id is the prey,
// event.targetId is the attacker. Unknown causes read as ordinary kills.
export function classifyKill(event, playerId = 'player') {
  if (!event || event.type !== 'death') return null;
  const prey = event.id, attacker = event.targetId;
  const cutoff = event.cause === 'cutoff';
  const byYou = attacker === playerId, onYou = prey === playerId;
  const kind = cutoff
    ? (byYou ? 'cutoff-by-you' : onYou ? 'cutoff-on-you' : 'cutoff')
    : (byYou ? 'kill-by-you' : onYou ? 'death' : 'kill');
  const text = byYou
    ? (cutoff ? `你截断了 ${wormName(prey)}` : `你吞噬了 ${wormName(prey)}`)
    : onYou
      ? (cutoff ? `${wormName(attacker)} 截断了你` : `${wormName(attacker)} 吞噬了你`)
      : (cutoff ? `${wormName(attacker)} 截断了 ${wormName(prey)}`
                : `${wormName(attacker)} 吞噬了 ${wormName(prey)}`);
  return {
    kind, text,
    key: `${kind}:${attacker}->${prey}`,
    playerInvolved: byYou || onYou,
    ttlMs: byYou || onYou ? FEED.playerTtlMs : FEED.otherTtlMs,
  };
}

export function createFeedState() {
  return { items: [], seen: new Map() }; // seen: key -> last push time (ms)
}

// Push one classified item. Returns true when accepted. Duplicates of the
// same key inside dedupeMs are dropped; the list keeps at most maxVisible,
// evicting the oldest non-player item first so your own kills stay readable.
export function pushFeed(feed, item, now) {
  if (!item) return false;
  const last = feed.seen.get(item.key);
  if (last !== undefined && now - last < FEED.dedupeMs) return false;
  feed.seen.set(item.key, now);
  feed.items.unshift({ ...item, bornAt: now, until: now + item.ttlMs });
  while (feed.items.length > FEED.maxVisible) {
    let evict = feed.items.length - 1;
    for (let i = feed.items.length - 1; i >= 0; i--) {
      if (!feed.items[i].playerInvolved) { evict = i; break; }
    }
    feed.items.splice(evict, 1);
  }
  return true;
}

export function tickFeed(feed, now) {
  const before = feed.items.length;
  feed.items = feed.items.filter(item => now < item.until);
  for (const [key, at] of feed.seen) if (now - at >= FEED.dedupeMs) feed.seen.delete(key);
  return feed.items.length !== before;
}

export function clearFeed(feed) {
  feed.items = []; feed.seen.clear();
  return feed;
}

// Nearest predator that can eat the player. 'near' = inside warning range
// (perceive it via dust/back/nameplate), 'imminent' = inside mouth range or
// attacking (gape warning). Deep-diving predators and protected players
// do not warn.
export function threatWarning(player, worms = [], eatRatio = 1.28) {
  if (!player || player.alive === false || player.invulnerable > 0) return { level: 'none' };
  let best = null;
  for (const w of worms) {
    if (!w || w === player || w.id === player.id || w.alive === false) continue;
    if (w.mass < player.mass * eatRatio) continue;
    if ((w.diveDepth || 0) > (w.size || 1) * 1.1) continue; // buried: no surface cue
    const distance = Math.hypot(w.x - player.x, w.z - player.z);
    const warnRange = FEED.warnRangeBase + (w.size || 1) * FEED.warnRangePerSize;
    if (distance > warnRange) continue;
    const imminentRange = FEED.imminentBase + (w.size || 1) * FEED.imminentPerSize;
    const level = distance <= imminentRange || w.attackTime > 0 ? 'imminent' : 'near';
    if (!best || distance < best.distance) best = { level, worm: w, distance };
  }
  return best || { level: 'none' };
}

// Nameplates for every quality tier (previously high only): visible while
// in front of the camera and inside range; danger/edible tint the plate so
// an approaching rival reads before its body fills the screen.
export function nameplatePlan({ quality = 'high', distance = Infinity, camFacing = 1, danger = false, edible = false, diveDepth = 0, size = 1 } = {}) {
  const range = quality === 'ultra' ? FEED.nameplateRangeUltra : FEED.nameplateRange;
  const visible = camFacing > 0 && distance > FEED.nameplateMinDistance
    && distance < range && diveDepth < size;
  return { visible, tone: danger ? 'danger' : edible ? 'edible' : 'neutral', range };
}

// Leaderboard rows: alive worms by mass, top 3 plus the player when the
// player ranks below them. Rank is the true arena rank, not the row index.
export function leaderboardRows(worms = [], playerId = 'player', limit = 4) {
  const alive = worms.filter(w => w && w.alive !== false).sort((a, b) => b.mass - a.mass);
  const playerIndex = alive.findIndex(w => w.id === playerId);
  let picked = alive.slice(0, limit);
  if (playerIndex >= limit) picked = [...alive.slice(0, limit - 1), alive[playerIndex]];
  return {
    total: alive.length,
    playerRank: playerIndex >= 0 ? playerIndex + 1 : -1,
    rows: picked.map(w => ({
      id: w.id,
      rank: alive.findIndex(o => o.id === w.id) + 1,
      name: w.id === playerId ? '你 / YOU' : wormName(w.id),
      mass: w.mass,
      isPlayer: w.id === playerId,
    })),
  };
}
