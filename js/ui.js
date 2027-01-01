// ========== UI LOGIC ==========
// Render DOM, modal, filter, boss card markup, adjust timer, offline screen

import { INITIAL_BOSSES, ELEMENT_STYLES, ELEMENT_COUNTERS, BOSS_ICONS, getBossIllustrationSVG } from './config.js';
import { state } from './state.js';
import { getEffectiveRemainingSec, advanceBossIfExpired, GRACE_PERIOD_MS } from './timer.js';
import { formatHMS } from './timer.js'; // Will add this export
import { markLocalChange, scheduleCloudPush, triggerCloudSync } from './cloud.js';
import { toggleSound, updateSoundButtonUI } from './audio.js';
import { togglePushNotifications } from './push.js';

// --- Format HMS helper ---
export function formatHMS(totalSeconds) {
  if (totalSeconds <= 0) return "SPAWN!";
  const h = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const s = String(totalSeconds % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

// --- Filter tabs ---
export function setFilter(filter) {
  state.currentFilter = filter;
  document.querySelectorAll(".filter-tab").forEach(btn => {
    const isActive = btn.getAttribute("data-filter") === filter;
    btn.className = isActive
      ? "filter-tab py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition bg-slate-700 text-white shadow-sm"
      : "filter-tab py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition text-slate-400 hover:text-white";
  });
  renderList();
}

// --- Edit Modal ---
export function openEditModal(id) {
  const target = state.bosses.find(b => b.id === id);
  if (!target) return;
  state.editingBossId = id;
  const remSec = getEffectiveRemainingSec(target, Date.now());
  const h = Math.floor(remSec / 3600);
  const m = Math.floor((remSec % 3600) / 60);
  const s = remSec % 60;
  document.getElementById("modalBossName").textContent = target.name;
  const badge = document.getElementById("modalBossBadge");
  badge.textContent = target.type;
  badge.className = target.type === "MVP"
    ? "text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40"
    : "text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-500/40";
  document.getElementById("inputHours").value = h;
  document.getElementById("inputMinutes").value = m;
  document.getElementById("inputSeconds").value = s;
  const modal = document.getElementById("editModal");
  modal.classList.remove("hidden"); modal.classList.add("flex");
}

export function closeEditModal() {
  state.editingBossId = null;
  const modal = document.getElementById("editModal");
  modal.classList.add("hidden"); modal.classList.remove("flex");
}

export function saveManualTime() {
  if (!state.editingBossId) return;
  const target = state.bosses.find(b => b.id === state.editingBossId);
  if (!target) return;
  const h = Math.max(0, Math.min(23, parseInt(document.getElementById("inputHours").value || "0", 10) || 0));
  const m = Math.max(0, Math.min(59, parseInt(document.getElementById("inputMinutes").value || "0", 10) || 0));
  const s = Math.max(0, Math.min(59, parseInt(document.getElementById("inputSeconds").value || "0", 10) || 0));
  const totalSec = h * 3600 + m * 60 + s;
  target.targetTimestamp = Date.now() + totalSec * 1000;
  target.gracePeriodStart = null;
  if (totalSec > 300) state.notified5MinIds.delete(target.id);
  if (totalSec > 0) state.notifiedSpawnIds.delete(target.id);
  markLocalChange(); closeEditModal(); renderList(); scheduleCloudPush();
}

// --- Timer Actions ---
export function markBossDead(id) {
  const target = state.bosses.find(b => b.id === id);
  if (!target) return;
  const respawnHours = target.type === "MVP" ? 4 : 3;
  target.targetTimestamp = Date.now() + respawnHours * 3600 * 1000;
  target.gracePeriodStart = null;
  state.notified5MinIds.delete(id); state.notifiedSpawnIds.delete(id);
  markLocalChange(); renderList(); scheduleCloudPush();
}

export function adjustBossTimer(id, deltaSec) {
  const target = state.bosses.find(b => b.id === id);
  if (!target) return;
  const now = Date.now();
  if (deltaSec < 0 && target.targetTimestamp <= now) return;
  const currentBase = Math.max(now, target.targetTimestamp);
  const nextTimestamp = Math.max(now, currentBase + deltaSec * 1000);
  target.targetTimestamp = nextTimestamp;
  target.gracePeriodStart = null;
  const remSec = Math.floor((nextTimestamp - now) / 1000);
  if (remSec > 300) state.notified5MinIds.delete(id);
  if (remSec > 0) state.notifiedSpawnIds.delete(id);
  markLocalChange(); renderList(); scheduleCloudPush();
}

export function adjustAllTimers(deltaSec) {
  const now = Date.now();
  let changed = false;
  state.bosses.forEach(boss => {
    if (deltaSec < 0 && boss.targetTimestamp <= now) return;
    const currentBase = Math.max(now, boss.targetTimestamp);
    const nextTimestamp = Math.max(now, currentBase + deltaSec * 1000);
    boss.targetTimestamp = nextTimestamp;
    boss.gracePeriodStart = null;
    const remSec = Math.floor((nextTimestamp - now) / 1000);
    if (remSec > 300) state.notified5MinIds.delete(boss.id);
    if (remSec > 0) state.notifiedSpawnIds.delete(boss.id);
    changed = true;
  });
  if (changed) { markLocalChange(); renderList(); scheduleCloudPush(); }
}

// --- Counter Markup ---
export function buildCounterMarkup(element) {
  const counters = ELEMENT_COUNTERS[element] || [];
  if (!counters.length) return "";
  const badges = counters.map(c => {
    const cStyle = ELEMENT_STYLES[c.element] || ELEMENT_STYLES.Neutral;
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${cStyle.bg}"><span>${cStyle.icon}</span><span>${c.element} ${c.pct}%</span></span>`;
  }).join("");
  return `<div class="boss-card-counter flex items-center gap-1.5 flex-wrap mt-1.5"><span class="text-[11px] font-semibold text-slate-400">⚔️ Counter:</span>${badges}</div>`;
}

// --- Avatar ---
export function handleBossIconError(img, bossId) {
  if (!img) return;
  img.onerror = null;
  img.outerHTML = getBossIllustrationSVG(bossId);
}

export function buildAvatarMarkup(boss) {
  const iconPath = BOSS_ICONS[boss.id];
  const avatarContent = iconPath
    ? `<img src="${iconPath}" alt="${boss.name}" class="w-full h-full object-cover" loading="lazy" onerror="handleBossIconError(this, '${boss.id}')" />`
    : getBossIllustrationSVG(boss.id);
  return `${avatarContent}<span class="absolute top-0 left-0 px-1.5 py-0.5 text-[10px] font-extrabold bg-slate-950/85 text-amber-200 rounded-br-lg">Lv.${boss.level}</span>`;
}

// --- Boss Card Markup ---
export function createBossCardMarkup(boss) {
  const isMVP = boss.type === "MVP";
  const elemStyle = ELEMENT_STYLES[boss.element] || ELEMENT_STYLES.Neutral;
  const typeBadgeClass = isMVP
    ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
    : "bg-sky-500/20 text-sky-300 border-sky-500/40";

  return `
    <article data-boss-id="${boss.id}" class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border transition bg-slate-900/85 border-slate-800 hover:border-slate-700">
      <div class="boss-card-main flex items-start sm:items-center gap-3 min-w-0">
        <button type="button" data-role="avatar-btn" class="relative shrink-0 w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border-2 ${isMVP ? 'border-amber-500/50' : 'border-sky-500/50'} shadow-md group focus:outline-none" title="${boss.name}">
          ${buildAvatarMarkup(boss)}
        </button>
        <div class="boss-card-info min-w-0 flex-1">
          <div class="boss-card-title-row flex items-center gap-2 flex-wrap">
            <span class="boss-card-type text-[10px] font-extrabold tracking-wider px-2 py-0.5 rounded-md border ${typeBadgeClass}">${boss.type}</span>
            <h2 class="boss-card-name text-base font-extrabold text-white truncate">${boss.name}</h2>
          </div>
          <div class="boss-card-badges flex items-center gap-1.5 flex-wrap mt-1.5">
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700/80">${boss.race}</span>
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${elemStyle.bg}"><span>${elemStyle.icon}</span><span>${boss.element}</span></span>
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-slate-800 text-slate-200 border border-slate-700/80">Size: ${boss.size}</span>
          </div>
          ${buildCounterMarkup(boss.element)}
          <div class="boss-card-map flex items-center gap-1 mt-1.5 text-xs text-slate-400"><span>📍</span><span class="font-medium text-slate-300 truncate">${boss.map}</span></div>
        </div>
      </div>
      <div class="boss-card-controls flex flex-col items-stretch sm:items-end gap-2 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-800/80 shrink-0">
        <div class="boss-card-actions flex items-center justify-between sm:justify-end gap-2.5">
          <button type="button" data-role="timer" onclick="openEditModal('${boss.id}')" class="text-lg sm:text-xl font-extrabold tabular-nums tracking-tight cursor-pointer px-2.5 py-1 rounded-xl transition hover:bg-slate-800 text-white" title="Klik untuk edit sisa waktu manual">--:--:--</button>
          <button type="button" data-role="dead-btn" onclick="markBossDead('${boss.id}')" class="px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500 hover:text-white active:scale-95 transition" title="Reset timer respawn">Mati</button>
        </div>
        <div class="boss-card-adjust">
          <button type="button" onclick="adjustBossTimer('${boss.id}', -600)" class="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800/90 text-amber-300 border border-slate-700/80 hover:bg-slate-700 active:scale-95 transition" title="Kurangi 10 menit">-10m</button>
          <button type="button" onclick="adjustBossTimer('${boss.id}', -60)" class="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800/90 text-amber-300 border border-slate-700/80 hover:bg-slate-700 active:scale-95 transition" title="Kurangi 1 menit">-1m</button>
          <button type="button" onclick="adjustBossTimer('${boss.id}', -10)" class="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800/90 text-amber-300 border border-slate-700/80 hover:bg-slate-700 active:scale-95 transition" title="Kurangi 10 detik">-10s</button>
          <button type="button" onclick="adjustBossTimer('${boss.id}', 10)" class="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800/90 text-sky-300 border border-slate-700/80 hover:bg-slate-700 active:scale-95 transition" title="Tambah 10 detik">+10s</button>
          <button type="button" onclick="adjustBossTimer('${boss.id}', 60)" class="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800/90 text-sky-300 border border-slate-700/80 hover:bg-slate-700 active:scale-95 transition" title="Tambah 1 menit">+1m</button>
          <button type="button" onclick="adjustBossTimer('${boss.id}', 600)" class="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800/90 text-sky-300 border border-slate-700/80 hover:bg-slate-700 active:scale-95 transition" title="Tambah 10 menit">+10m</button>
        </div>
      </div>
    </article>
  `;
}

// --- Render List (patch DOM inkremental) ---
let lastRenderedOrderKey = "";

export function renderList() {
  if (!state.bosses.length) return;
  const now = Date.now();
  const container = document.getElementById("bossList");

  // Majukan timer secara deterministik jika ada yang melewati grace period 1 menit
  let anyCycled = false;
  state.bosses.forEach(boss => {
    const { cycled } = advanceBossIfExpired(boss, now);
    if (cycled) anyCycled = true;
  });
  if (anyCycled && state.isOnlineReady) {
    markLocalChange();
    scheduleCloudPush();
  }

  let minCriticalSec = Infinity;
  state.bosses.forEach(b => {
    const sec = Math.max(0, Math.floor((b.targetTimestamp - now) / 1000));
    if (sec > 0 && sec <= 10 && sec < minCriticalSec) minCriticalSec = sec;
  });

  if (minCriticalSec <= 10) {
    const currentEpochSec = Math.floor(now / 1000);
    if (state.lastCountdownAlarmSec !== currentEpochSec) {
      state.lastCountdownAlarmSec = currentEpochSec;
      import('./audio.js').then(m => m.playCountdownBeep(minCriticalSec));
    }
  } else {
    state.lastCountdownAlarmSec = null;
  }

  const filteredAndSorted = state.bosses
    .filter(b => state.currentFilter === "ALL" || b.type === state.currentFilter)
    .sort((a, b) => a.targetTimestamp - b.targetTimestamp);

  const orderKey = `${state.currentFilter}|${filteredAndSorted.map(b => b.id).join(",")}`;
  if (orderKey !== lastRenderedOrderKey || container.children.length !== filteredAndSorted.length) {
    container.innerHTML = filteredAndSorted.map(createBossCardMarkup).join("");
    lastRenderedOrderKey = orderKey;
  }

  filteredAndSorted.forEach(boss => {
    const remSec = getEffectiveRemainingSec(boss, now);
    const isMVP = boss.type === "MVP";
    const respawnHours = isMVP ? 4 : 3;

    let isInGracePeriod = false;
    let displayTime = "";
    let timerTextClass = "text-lg sm:text-xl font-extrabold tabular-nums tracking-tight cursor-pointer px-2.5 py-1 rounded-xl transition hover:bg-slate-800 ";
    let cardClass = "flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border transition ";

    if (remSec === 0) {
      const graceStart = boss.gracePeriodStart || boss.targetTimestamp;
      const graceElapsed = Math.max(0, now - graceStart);
      isInGracePeriod = true;
      const graceRemSec = Math.max(0, Math.ceil((GRACE_PERIOD_MS - graceElapsed) / 1000));
      const gm = String(Math.floor(graceRemSec / 60)).padStart(2, "0");
      const gs = String(graceRemSec % 60).padStart(2, "0");
      displayTime = `SPAWN ${gm}:${gs}`;
      timerTextClass += "text-emerald-400";
      cardClass += "bg-emerald-950/40 border-emerald-500 spawn-active";
    } else {
      displayTime = formatHMS(remSec);
      if (remSec <= 10) {
        timerTextClass += "text-rose-400";
        cardClass += "bg-rose-950/40 border-rose-500 countdown-critical";
      } else if (remSec <= 120) {
        timerTextClass += "text-amber-300";
        cardClass += "bg-amber-950/35 border-amber-400";
      } else if (remSec <= 300) {
        timerTextClass += "text-amber-300";
        cardClass += "bg-amber-950/20 border-amber-500/50";
      } else {
        timerTextClass += "text-white";
        cardClass += "bg-slate-900/85 border-slate-800 hover:border-slate-700";
      }
    }

    // Notification triggers (hanya 5 menit & spawn; alert 2 menit dimatikan)
    if (remSec > 120 && remSec <= 300 && !state.notified5MinIds.has(boss.id)) {
      state.notified5MinIds.add(boss.id); import('./audio.js').then(m => m.playMilestoneAlarm(5));
    }
    if (remSec === 0 && !state.notifiedSpawnIds.has(boss.id)) {
      state.notifiedSpawnIds.add(boss.id); import('./audio.js').then(m => m.playChime());
    }

    if (state.highlightedBossId === boss.id && now < state.highlightUntil) {
      cardClass += " boss-highlight border-violet-400";
    }

    const card = container.querySelector(`article[data-boss-id="${boss.id}"]`);
    if (!card) return;

    if (card.className !== cardClass) card.className = cardClass;

    const timerEl = card.querySelector('[data-role="timer"]');
    if (timerEl) {
      if (timerEl.textContent !== displayTime) timerEl.textContent = displayTime;
      if (timerEl.className !== timerTextClass) timerEl.className = timerTextClass;
    }

    const deadBtn = card.querySelector('[data-role="dead-btn"]');
    const deadTitle = `Reset timer respawn ${respawnHours} jam (${isMVP ? '04:00:00' : '03:00:00'})`;
    if (deadBtn && deadBtn.title !== deadTitle) deadBtn.title = deadTitle;
  });
}

// --- Navigation from Push Notification ---
export function navigateToBoss(bossId) {
  const normalizedId = String(bossId || '').trim();
  const target = INITIAL_BOSSES.find(b => b.id === normalizedId);
  if (!target) return;
  if (!state.isOnlineReady || !state.bosses.length) {
    state.pendingNavigateBossId = normalizedId;
    return;
  }
  if (state.currentFilter !== "ALL" && target.type !== state.currentFilter) {
    setFilter("ALL");
  }
  state.highlightedBossId = normalizedId;
  state.highlightUntil = Date.now() + 4500;
  renderList();
  const card = document.querySelector(`[data-boss-id="${normalizedId}"]`);
  if (card && typeof card.scrollIntoView === 'function') {
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  setTimeout(() => {
    if (state.highlightedBossId === normalizedId && Date.now() >= state.highlightUntil) {
      state.highlightedBossId = null;
      renderList();
    }
  }, 4600);
}

// --- Offline Screen ---
export function showOfflineScreen(message) {
  state.isOnlineReady = false;
  import('./cloud.js').then(m => m.stopAutoSyncPolling());
  const desc = document.getElementById('offlineDesc');
  if (desc && message) desc.textContent = message;
  document.getElementById('offlineScreen').classList.remove('hidden');
  document.getElementById('appContainer').classList.add('hidden');
}

export function hideOfflineScreen() {
  document.getElementById('offlineScreen').classList.add('hidden');
  document.getElementById('appContainer').classList.remove('hidden');
}

export function setOfflineRetryBusy(busy) {
  const btn = document.getElementById('offlineRetryBtn');
  if (!btn) return;
  btn.disabled = busy;
  btn.textContent = busy ? 'Menghubungkan...' : 'Coba Lagi';
  btn.classList.toggle('opacity-60', busy);
}

export async function checkOnlineAndRetry() {
  if (setOfflineRetryBusy._running) return;
  setOfflineRetryBusy._running = true;
  setOfflineRetryBusy(true);
  try {
    if (!navigator.onLine) {
      showOfflineScreen('Tidak ada koneksi internet. Hubungkan perangkat Anda lalu coba lagi.');
      return;
    }
    const ok = await import('./cloud.js').then(m => m.initialCloudLoad());
    if (ok) {
      state.isOnlineReady = true;
      hideOfflineScreen();
      startRenderLoop();
      import('./cloud.js').then(m => m.startAutoSyncPolling());
      updateSoundButtonUI();
      if (state.pendingNavigateBossId) {
        const targetBossId = state.pendingNavigateBossId;
        state.pendingNavigateBossId = null;
        navigateToBoss(targetBossId);
        try {
          const cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete('boss');
          window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
        } catch (e) {}
      }
      await import('./push.js').then(m => m.restorePushState(window.location.href.split('?')[0].split('#')[0]));
    } else {
      showOfflineScreen('Tidak dapat terhubung ke server Cloud (Google Apps Script). Pastikan koneksi internet aktif lalu coba lagi.');
    }
  } finally {
    setOfflineRetryBusy(false);
    setOfflineRetryBusy._running = false;
  }
}

// --- Render Loop ---
export function startRenderLoop() {
  if (!state.renderIntervalId) {
    state.renderIntervalId = setInterval(() => {
      if (state.isOnlineReady) renderList();
    }, 1000);
  }
  if (!state.metricsIntervalId) {
    state.metricsIntervalId = setInterval(() => {
      if (state.lastSyncedAt) {
        const agoSec = Math.floor((Date.now() - state.lastSyncedAt) / 1000);
        const agoText = agoSec < 60 ? `${agoSec}s` : `${Math.floor(agoSec / 60)}m ${agoSec % 60}s`;
        console.log(`☁️ [Sync Metrics] Last synced: ${agoText} ago | fetch: ${state.lastFetchDuration?.toFixed(0) ?? '-'}ms | push: ${state.lastPushDuration?.toFixed(0) ?? '-'}ms`);
      }
    }, 30000);
  }
}