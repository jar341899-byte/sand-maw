// Pure HUD status labels (no DOM) so end-of-game states are unit-testable.

// Stage line under the vitals. Death/win must win over any movement phase:
// a dead player may still carry diveState/boosting flags from the last frame.
export function stageLabel(mode, player) {
  if (mode === 'dead' || player?.alive === false) return '已死亡 · 对局结束';
  if (mode === 'won') return '沙海霸主 · 对局结束';
  const phase = player?.diveState;
  const depthMeters = Math.round((player?.diveDepth || 0) * 5);
  if (phase === 'submerged') return '沙下潜行 · 深 ' + depthMeters + 'm';
  if (phase === 'entering') return '下潜中 · 深 ' + depthMeters + 'm';
  if (phase === 'emerging') return '浮出沙面 · 深 ' + depthMeters + 'm';
  if (player?.diveLocked) return '能量恢复 · 松开潜沙键';
  if ((player?.jumpHeight || 0) > .1) return '越丘 · 腾空';
  if (player?.drifting) return '漂移';
  if (player?.boosting) return '冲刺';
  return '骑乘中';
}

// Rank summary. After death the player is filtered out of the alive list, so
// index is -1; show the game-over state instead of a meaningless "— / N".
export function rankLabel(mode, player, index, total) {
  if (mode === 'dead' || player?.alive === false) return '对局结束';
  if (mode === 'won') return '对局结束';
  return index >= 0 ? `#${index + 1} / ${total}` : `— / ${total}`;
}
