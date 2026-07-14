// Pure timer/duration helpers for unlock sessions. No DOM, no globals.

export function computeUnlockUntil(nowMs, minutes) {
  if (!Number.isFinite(nowMs) || !Number.isFinite(minutes) || minutes <= 0) {
    throw new RangeError('computeUnlockUntil requires a finite nowMs and positive minutes');
  }
  return nowMs + minutes * 60_000;
}

export function remainingMs(nowMs, unlockedUntilMs) {
  if (unlockedUntilMs == null) return 0;
  return Math.max(0, unlockedUntilMs - nowMs);
}

export function isExpired(nowMs, unlockedUntilMs) {
  if (unlockedUntilMs == null) return true;
  return nowMs >= unlockedUntilMs;
}

export function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
