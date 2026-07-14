// Pure "Key Intelligence" analytics derived from the history log. All
// functions take `nowMs` explicitly rather than reading the clock.

export function dayKey(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Pairs each 'unlock' event with the 'lock'/'expire' event that closed it,
// producing completed sessions with actual elapsed minutes.
export function sessionsFromHistory(history) {
  const sessions = [];
  let pendingUnlock = null;
  for (const ev of history) {
    if (ev.type === 'unlock') {
      pendingUnlock = ev;
    } else if ((ev.type === 'lock' || ev.type === 'expire') && pendingUnlock) {
      sessions.push({
        start: pendingUnlock.timestamp,
        end: ev.timestamp,
        minutes: (ev.timestamp - pendingUnlock.timestamp) / 60_000,
        itemIds: pendingUnlock.itemIds,
      });
      pendingUnlock = null;
    }
  }
  return sessions;
}

export function totalsByDay(history) {
  const totals = {};
  for (const s of sessionsFromHistory(history)) {
    const key = dayKey(s.start);
    totals[key] = (totals[key] || 0) + s.minutes;
  }
  return totals;
}

export function unlockCountsByDay(history) {
  const counts = {};
  for (const ev of history) {
    if (ev.type !== 'unlock') continue;
    const key = dayKey(ev.timestamp);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

// Consecutive days (walking back from today, inclusive) spent at or under budget.
export function computeStreak(history, dailyBudgetMinutes, nowMs) {
  const totals = totalsByDay(history);
  const cursor = new Date(nowMs);
  cursor.setHours(0, 0, 0, 0);
  let streak = 0;
  for (let i = 0; i < 3650; i++) {
    const minutes = totals[dayKey(cursor.getTime())] || 0;
    if (minutes > dailyBudgetMinutes) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function topItems(history, sinBin) {
  const byId = new Map();
  for (const s of sessionsFromHistory(history)) {
    for (const id of s.itemIds) {
      const entry = byId.get(id) || { id, count: 0, minutes: 0 };
      entry.count += 1;
      entry.minutes += s.minutes;
      byId.set(id, entry);
    }
  }
  const items = [...byId.values()].map((entry) => {
    const item = sinBin.find((i) => i.id === entry.id);
    return { ...entry, name: item ? item.name : 'Deleted item' };
  });
  items.sort((a, b) => b.minutes - a.minutes);
  return items;
}

// Last `days` days of totals/counts, oldest first, for a bar-chart view.
export function lastNDays(history, nowMs, days = 7) {
  const totals = totalsByDay(history);
  const counts = unlockCountsByDay(history);
  const cursor = new Date(nowMs);
  cursor.setHours(0, 0, 0, 0);
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(cursor);
    d.setDate(d.getDate() - i);
    const key = dayKey(d.getTime());
    out.push({ key, minutes: totals[key] || 0, unlocks: counts[key] || 0 });
  }
  return out;
}
