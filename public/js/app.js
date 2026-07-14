import { createStore } from './storage.js';
import * as State from './state.js';
import * as Timer from './timer.js';
import * as Stats from './stats.js';
import * as Nfc from './nfc.js';

const HOLD_MS = 1400;

const store = createStore();
let state = store.load();

const ui = {
  view: 'home',
  selectedDuration: state.settings.defaultDuration,
  nfcStatus: 'idle', // idle | scanning | error
  nfcError: '',
};

const appEl = document.getElementById('app');
const dialogEl = document.getElementById('unlock-dialog');
const dialogContentEl = document.getElementById('unlock-dialog-content');
const toastEl = document.getElementById('toast');

let tickInterval = null;
let holdRAF = null;
let holdStart = null;
let scanAbort = null;
let toastTimer = null;

function now() {
  return Date.now();
}

function persist() {
  store.save(state);
}

function setState(updater) {
  state = State.checkExpiry(state, now());
  state = updater(state);
  persist();
  render();
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2200);
}

function escapeHtml(str) {
  return String(str).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function normalizeUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new RangeError('Enter a valid URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new RangeError('Only http/https links are allowed.');
  }
  return parsed.href;
}

function eventLabel(ev) {
  if (ev.type === 'unlock') return `Unlocked for ${ev.durationMinutes} min`;
  if (ev.type === 'lock') return 'Locked early';
  return 'Time expired';
}

function relativeTime(nowMs, thenMs) {
  const diffMin = Math.round((nowMs - thenMs) / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}

// ---------- rendering ----------

function syncTabs() {
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.view === ui.view));
  });
}

function render() {
  syncTabs();
  if (ui.view === 'home') appEl.innerHTML = renderHome();
  else if (ui.view === 'sinbin') appEl.innerHTML = renderSinBin();
  else appEl.innerHTML = renderIntelligence();
  ensureTicking();
}

function renderHome() {
  const s = state;
  const locked = !s.session;
  const remaining = s.session ? Timer.remainingMs(now(), s.session.unlockedUntil) : 0;
  const items = s.sinBin;
  const activeIds = s.session ? new Set(s.session.itemIds) : null;

  const statusCard = `
    <div class="card status-card">
      <span class="status-badge ${locked ? 'locked' : 'unlocked'}">${locked ? '🔒 Locked' : '🔓 Unlocked'}</span>
      ${
        locked
          ? `<div class="status-sub">Your sin bin is paused. Tap your Key to earn some time.</div>
             <button class="btn btn-primary btn-block" data-action="open-unlock" ${items.length === 0 ? 'disabled' : ''}>Tap to Unlock</button>
             ${items.length === 0 ? '<p class="muted" style="margin-top:0.75rem;">Add something to your Sin Bin first.</p>' : ''}`
          : `<div class="status-timer">${Timer.formatDuration(remaining)}</div>
             <div class="status-sub">until it's paused again</div>
             <button class="btn btn-danger btn-block" data-action="lock-now">Lock now</button>`
      }
    </div>`;

  const itemsSection = items.length
    ? `<div class="section-title">${locked ? 'Sin Bin' : 'Go ahead'}</div>
       <div class="item-grid">${items
         .map((i) => {
           const disabled = locked || (activeIds && !activeIds.has(i.id));
           return `<a class="item-card" href="${escapeHtml(i.url)}" target="_blank" rel="noopener noreferrer" ${disabled ? 'aria-disabled="true" tabindex="-1" style="pointer-events:none;opacity:0.5;"' : ''}>
             <span class="item-emoji">${escapeHtml(i.emoji)}</span>
             <span>${escapeHtml(i.name)}</span>
           </a>`;
         })
         .join('')}</div>`
    : `<div class="empty-state card">Nothing here yet. Go to <strong>Sin Bin</strong> to add the apps or sites you want to gate.</div>`;

  return statusCard + itemsSection;
}

function renderSinBin() {
  const s = state;
  const list = s.sinBin.length
    ? `<ul class="sinbin-list">${s.sinBin
        .map(
          (i) => `
        <li class="sinbin-row">
          <span class="item-emoji">${escapeHtml(i.emoji)}</span>
          <span class="name">${escapeHtml(i.name)}<span class="url">${escapeHtml(i.url)}</span></span>
          <button class="icon-btn" data-action="remove-item" data-id="${escapeHtml(i.id)}" aria-label="Remove ${escapeHtml(i.name)}">✕</button>
        </li>`
        )
        .join('')}</ul>`
    : `<p class="muted">No items yet — add the apps or sites that pull you in.</p>`;

  const nfcSupported = Nfc.isWebNfcSupported();

  return `
    <div class="card">
      <div class="section-title">Sin Bin</div>
      ${list}
    </div>
    <div class="card">
      <div class="section-title">Add an item</div>
      <form data-form="add-item">
        <div class="form-inline">
          <div class="form-row" style="flex:0 0 70px;">
            <label for="emoji">Emoji</label>
            <input id="emoji" name="emoji" maxlength="4" placeholder="📱" />
          </div>
          <div class="form-row">
            <label for="name">Name</label>
            <input id="name" name="name" required placeholder="Instagram" />
          </div>
        </div>
        <div class="form-row">
          <label for="url">Link</label>
          <input id="url" name="url" required placeholder="instagram.com" />
        </div>
        <button class="btn btn-primary btn-block" type="submit">Add to Sin Bin</button>
      </form>
    </div>
    <div class="card">
      <div class="section-title">Unlock settings</div>
      <form data-form="settings">
        <div class="form-inline">
          <div class="form-row">
            <label for="defaultDuration">Default (min)</label>
            <input id="defaultDuration" name="defaultDuration" type="number" min="1" max="240" value="${s.settings.defaultDuration}" />
          </div>
          <div class="form-row">
            <label for="maxDuration">Max (min)</label>
            <input id="maxDuration" name="maxDuration" type="number" min="1" max="240" value="${s.settings.maxDuration}" />
          </div>
        </div>
        <div class="form-row">
          <label for="dailyBudgetMinutes">Daily budget for your streak (min)</label>
          <input id="dailyBudgetMinutes" name="dailyBudgetMinutes" type="number" min="1" max="1440" value="${s.settings.dailyBudgetMinutes}" />
        </div>
        <button class="btn btn-secondary btn-block" type="submit">Save settings</button>
      </form>
    </div>
    <div class="card">
      <div class="section-title">Your Key</div>
      ${
        nfcSupported
          ? s.keyId
            ? `<p class="muted">Paired to a tag ending in …${escapeHtml(s.keyId.slice(-6))}.</p>
               <button class="btn btn-secondary btn-block" data-action="unpair-key">Unpair</button>`
            : `<p class="muted">No tag paired — any NFC tag will unlock right now. Pair one to make it exclusive.</p>
               <button class="btn btn-secondary btn-block" data-action="pair-key">Pair an NFC tag</button>`
          : `<p class="muted">Web NFC isn't available in this browser. Open this app in Chrome for Android to pair a physical tag — everywhere else, the "hold to unlock" ritual is used instead.</p>`
      }
    </div>`;
}

function renderIntelligence() {
  const s = state;
  const nowMs = now();
  const today = Stats.dayKey(nowMs);
  const totals = Stats.totalsByDay(s.history);
  const counts = Stats.unlockCountsByDay(s.history);
  const todayMinutes = Math.round(totals[today] || 0);
  const todayUnlocks = counts[today] || 0;
  const streak = Stats.computeStreak(s.history, s.settings.dailyBudgetMinutes, nowMs);
  const days = Stats.lastNDays(s.history, nowMs, 7);
  const maxMinutes = Math.max(1, ...days.map((d) => d.minutes));
  const top = Stats.topItems(s.history, s.sinBin).slice(0, 5);

  const dayLabel = (key) =>
    new Date(`${key}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })[0];

  const chart = `
    <div class="bar-chart">
      ${days
        .map(
          (d) => `
        <div class="bar-col">
          <div class="bar" style="height:${Math.max(4, (d.minutes / maxMinutes) * 100)}%" title="${Math.round(d.minutes)} min"></div>
          <span class="bar-day-label">${dayLabel(d.key)}</span>
        </div>`
        )
        .join('')}
    </div>`;

  const topList = top.length
    ? `<ul class="activity-list">${top
        .map(
          (i) => `
        <li class="activity-row"><span>${escapeHtml(i.name)}</span><span class="when">${i.count}× · ${Math.round(i.minutes)} min</span></li>`
        )
        .join('')}</ul>`
    : `<p class="muted">Unlock something to start seeing patterns.</p>`;

  const recent = [...s.history].slice(-8).reverse();
  const recentList = recent.length
    ? `<ul class="activity-list">${recent
        .map(
          (ev) => `
        <li class="activity-row"><span>${eventLabel(ev)}</span><span class="when">${relativeTime(nowMs, ev.timestamp)}</span></li>`
        )
        .join('')}</ul>`
    : `<p class="muted">No activity yet.</p>`;

  return `
    <div class="stat-grid">
      <div class="stat-tile"><div class="stat-value">${todayUnlocks}</div><div class="stat-label">Taps today</div></div>
      <div class="stat-tile"><div class="stat-value">${todayMinutes}</div><div class="stat-label">Min today</div></div>
      <div class="stat-tile"><div class="stat-value">${streak}</div><div class="stat-label">Day streak</div></div>
    </div>
    <div class="card">
      <div class="section-title">Last 7 days</div>
      ${chart}
    </div>
    <div class="card">
      <div class="section-title">Where your time goes</div>
      ${topList}
    </div>
    <div class="card">
      <div class="section-title">Recent activity</div>
      ${recentList}
    </div>`;
}

function renderDialog() {
  const s = state;
  const maxDuration = s.settings.maxDuration;
  let durations = [5, 15, 30, 60].filter((m) => m <= maxDuration);
  if (!durations.length) durations = [maxDuration];
  if (!durations.includes(ui.selectedDuration)) ui.selectedDuration = durations[0];
  const nfcSupported = Nfc.isWebNfcSupported();

  dialogContentEl.innerHTML = `
    <div class="section-title">Choose a duration</div>
    <div class="duration-chips">
      ${durations
        .map(
          (m) => `
        <button class="chip" data-action="select-duration" data-minutes="${m}" aria-pressed="${ui.selectedDuration === m}" type="button">${m} min</button>`
        )
        .join('')}
    </div>
    ${
      nfcSupported
        ? `<button class="btn btn-primary btn-block" data-action="scan-nfc" type="button" ${ui.nfcStatus === 'scanning' ? 'disabled' : ''}>
             ${ui.nfcStatus === 'scanning' ? 'Waiting for tap…' : '📲 Tap your Key'}
           </button>
           <div class="nfc-status ${ui.nfcStatus === 'error' ? 'error' : ''}">${ui.nfcStatus === 'error' ? escapeHtml(ui.nfcError) : 'Hold your phone near the tag.'}</div>`
        : `<button class="hold-button" data-action="hold-unlock" type="button">
             <span class="hold-progress"></span>
             <span class="hold-label">Press and hold to unlock</span>
           </button>
           <div class="nfc-status">No NFC key on this device — hold for ${(HOLD_MS / 1000).toFixed(1)}s as a stand-in ritual.</div>`
    }
    <div class="dialog-actions">
      <button class="btn btn-secondary" data-action="cancel-unlock" type="button">Cancel</button>
    </div>`;
}

// ---------- ticking / expiry ----------

function tick() {
  const before = state.session;
  state = State.checkExpiry(state, now());
  if (before && !state.session) {
    persist();
    stopTicking();
    showToast("Time's up — locked again.");
    render();
    return;
  }
  patchTimerDisplay();
}

function patchTimerDisplay() {
  if (ui.view !== 'home' || !state.session) return;
  const el = appEl.querySelector('.status-timer');
  if (el) el.textContent = Timer.formatDuration(Timer.remainingMs(now(), state.session.unlockedUntil));
}

function ensureTicking() {
  if (state.session && !tickInterval) {
    tickInterval = setInterval(tick, 1000);
  } else if (!state.session && tickInterval) {
    stopTicking();
  }
}

function stopTicking() {
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
}

// ---------- unlock dialog flow ----------

function openUnlockDialog() {
  ui.selectedDuration = Math.min(state.settings.defaultDuration, state.settings.maxDuration);
  ui.nfcStatus = 'idle';
  ui.nfcError = '';
  renderDialog();
  dialogEl.showModal();
}

function cancelHoldAnim() {
  if (holdRAF) cancelAnimationFrame(holdRAF);
  holdRAF = null;
}

function startHold() {
  cancelHoldAnim();
  holdStart = performance.now();
  const bar = dialogContentEl.querySelector('.hold-progress');
  const step = (t) => {
    const elapsed = t - holdStart;
    const pct = Math.min(100, (elapsed / HOLD_MS) * 100);
    if (bar) bar.style.width = `${pct}%`;
    if (pct >= 100) {
      holdRAF = null;
      confirmUnlock();
      return;
    }
    holdRAF = requestAnimationFrame(step);
  };
  holdRAF = requestAnimationFrame(step);
}

function cancelHold() {
  cancelHoldAnim();
  const bar = dialogContentEl.querySelector('.hold-progress');
  if (bar) bar.style.width = '0%';
}

async function startNfcScan() {
  ui.nfcStatus = 'scanning';
  ui.nfcError = '';
  renderDialog();
  scanAbort = new AbortController();
  try {
    const { serialNumber } = await Nfc.scanForTag({ signal: scanAbort.signal });
    if (state.keyId && serialNumber !== state.keyId) {
      ui.nfcStatus = 'error';
      ui.nfcError = "That tag doesn't match your paired Key.";
      renderDialog();
      return;
    }
    confirmUnlock();
  } catch (err) {
    if (err.name === 'AbortError') return;
    ui.nfcStatus = 'error';
    ui.nfcError = err.message || 'Could not read the tag.';
    renderDialog();
  }
}

function confirmUnlock() {
  if (scanAbort) {
    scanAbort.abort();
    scanAbort = null;
  }
  cancelHoldAnim();
  const minutes = ui.selectedDuration;
  setState((s) => State.applyUnlock(s, { minutes, itemIds: null, nowMs: now() }));
  dialogEl.close();
  showToast(`Unlocked for ${minutes} min.`);
}

async function pairKeyFlow() {
  if (!Nfc.isWebNfcSupported()) {
    showToast('Web NFC is not supported on this device/browser.');
    return;
  }
  showToast('Tap the tag you want to pair…');
  try {
    const { serialNumber } = await Nfc.scanForTag({});
    setState((s) => State.pairKey(s, serialNumber));
    showToast('Key paired!');
  } catch (err) {
    showToast(err.message || 'Pairing failed.');
  }
}

// ---------- event wiring ----------

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    ui.view = btn.dataset.view;
    render();
  });
});

appEl.addEventListener('click', (e) => {
  if (e.target.closest('[data-action="open-unlock"]')) {
    openUnlockDialog();
    return;
  }
  if (e.target.closest('[data-action="lock-now"]')) {
    setState((s) => State.applyLock(s, { nowMs: now() }));
    showToast('Locked.');
    return;
  }
  const removeBtn = e.target.closest('[data-action="remove-item"]');
  if (removeBtn) {
    setState((s) => State.removeSinBinItem(s, removeBtn.dataset.id));
    showToast('Removed from sin bin.');
    return;
  }
  if (e.target.closest('[data-action="pair-key"]')) {
    pairKeyFlow();
    return;
  }
  if (e.target.closest('[data-action="unpair-key"]')) {
    setState((s) => State.pairKey(s, null));
    showToast('Key unpaired.');
  }
});

appEl.addEventListener('submit', (e) => {
  const form = e.target;
  if (form.dataset.form === 'add-item') {
    e.preventDefault();
    try {
      const url = normalizeUrl(form.elements.url.value);
      const name = form.elements.name.value;
      const emoji = form.elements.emoji.value;
      setState((s) => State.addSinBinItem(s, { name, url, emoji }));
      form.reset();
      showToast('Added to sin bin.');
    } catch (err) {
      showToast(err.message);
    }
  } else if (form.dataset.form === 'settings') {
    e.preventDefault();
    const defaultDuration = Number(form.elements.defaultDuration.value);
    const maxDuration = Number(form.elements.maxDuration.value);
    const dailyBudgetMinutes = Number(form.elements.dailyBudgetMinutes.value);
    setState((s) => State.updateSettings(s, { defaultDuration, maxDuration, dailyBudgetMinutes }));
    showToast('Settings saved.');
  }
});

dialogContentEl.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-action="select-duration"]');
  if (chip) {
    ui.selectedDuration = Number(chip.dataset.minutes);
    renderDialog();
    return;
  }
  if (e.target.closest('[data-action="cancel-unlock"]')) {
    dialogEl.close();
    return;
  }
  if (e.target.closest('[data-action="scan-nfc"]')) {
    startNfcScan();
  }
});

dialogContentEl.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('[data-action="hold-unlock"]');
  if (!btn) return;
  btn.setPointerCapture(e.pointerId);
  startHold();
});
dialogContentEl.addEventListener('pointerup', (e) => {
  if (e.target.closest('[data-action="hold-unlock"]')) cancelHold();
});
dialogContentEl.addEventListener('pointercancel', (e) => {
  if (e.target.closest('[data-action="hold-unlock"]')) cancelHold();
});

dialogEl.addEventListener('click', (e) => {
  if (e.target === dialogEl) dialogEl.close();
});
dialogEl.addEventListener('close', () => {
  if (scanAbort) {
    scanAbort.abort();
    scanAbort = null;
  }
  cancelHoldAnim();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.session) tick();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  });
}

render();
