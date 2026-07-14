// Pure state-transition functions for the sin-bin / unlock session state machine.
// Every function takes the current state and returns a new state; no mutation,
// no globals, no Date.now() calls (callers pass `nowMs` explicitly) so this
// module is deterministic and trivial to unit test.

import { computeUnlockUntil, isExpired } from './timer.js';

function genId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function addSinBinItem(state, { name, url, emoji }) {
  const trimmedName = name.trim();
  const trimmedUrl = url.trim();
  if (!trimmedName || !trimmedUrl) {
    throw new RangeError('addSinBinItem requires a non-empty name and url');
  }
  const item = { id: genId(), name: trimmedName, url: trimmedUrl, emoji: emoji || '📱' };
  return { ...state, sinBin: [...state.sinBin, item] };
}

export function removeSinBinItem(state, itemId) {
  return { ...state, sinBin: state.sinBin.filter((i) => i.id !== itemId) };
}

export function pairKey(state, keyId) {
  return { ...state, keyId };
}

export function updateSettings(state, patch) {
  return { ...state, settings: { ...state.settings, ...patch } };
}

// If the active session has run past its unlockedUntil, close it out as an
// 'expire' history event and clear it. Safe to call on every render/tick.
export function checkExpiry(state, nowMs) {
  if (!state.session || !isExpired(nowMs, state.session.unlockedUntil)) return state;
  const event = {
    id: genId(),
    type: 'expire',
    timestamp: state.session.unlockedUntil,
    durationMinutes: state.session.durationMinutes,
    itemIds: state.session.itemIds,
  };
  return { ...state, session: null, history: [...state.history, event] };
}

export function applyUnlock(state, { minutes, itemIds, nowMs }) {
  if (state.session && !isExpired(nowMs, state.session.unlockedUntil)) {
    throw new Error('cannot unlock while a session is already active');
  }
  const resolvedItemIds = itemIds && itemIds.length ? itemIds : state.sinBin.map((i) => i.id);
  const unlockedUntil = computeUnlockUntil(nowMs, minutes);
  const event = {
    id: genId(),
    type: 'unlock',
    timestamp: nowMs,
    durationMinutes: minutes,
    itemIds: resolvedItemIds,
  };
  return {
    ...state,
    session: { unlockedUntil, durationMinutes: minutes, itemIds: resolvedItemIds },
    history: [...state.history, event],
  };
}

export function applyLock(state, { nowMs }) {
  if (!state.session) return state;
  const event = {
    id: genId(),
    type: 'lock',
    timestamp: nowMs,
    durationMinutes: state.session.durationMinutes,
    itemIds: state.session.itemIds,
  };
  return { ...state, session: null, history: [...state.history, event] };
}
