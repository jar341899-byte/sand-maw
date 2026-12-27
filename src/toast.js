// Pure toast lifetime logic (no DOM) so lifetimes/reset rules are unit-testable.
export const TOAST_DEFAULT_MS = 1600;
export const TOAST_EMERGE_MS = 900;

export function createToastState() {
  return { message: '', kind: 'neutral', tag: '', until: 0, visible: false };
}

export function showToastState(t, message, kind, now, { tag = '', duration = TOAST_DEFAULT_MS } = {}) {
  t.message = message; t.kind = kind || 'neutral'; t.tag = tag; t.until = now + duration; t.visible = true;
  return t;
}

export function clearToastState(t) {
  t.message = ''; t.tag = ''; t.until = 0; t.visible = false;
  return t;
}

// Advance expiry. A surfacing toast ends as soon as the player is fully on the sand surface.
export function tickToastState(t, now, player) {
  if (!t.visible) return t;
  if (now > t.until) return clearToastState(t);
  if (t.tag === 'dive-surface' && player && (player.diveState || 'surface') === 'surface') return clearToastState(t);
  return t;
}
