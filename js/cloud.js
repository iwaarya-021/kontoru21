// ========== CLOUD SYNC (Google Apps Script) ==========
// Semua fungsi sinkronisasi ke GAS

import { CLOUD_WEBAPP_URL, CLOUD_KEY, CLOUD_SYNC_ENABLED_DEFAULT, AUTO_SYNC_COOLDOWN_MS, LOCAL_CHANGE_GUARD_MS, AUTO_SYNC_POLL_INTERVAL_MS, CLOUD_PUSH_DEBOUNCE_MS, GRACE_PERIOD_MS } from './config.js';
import { INITIAL_BOSSES } from './config.js';
import { state } from './state.js';
import { advanceBossIfExpired } from './timer.js';
import { notifyPushServerSchedule } from './push.js';
import { updateSoundButtonUI } from './audio.js';
import { renderList, showOfflineScreen } from './ui.js';

// --- Parse helpers ---
export function parseGasJson(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    const cleaned = text.replace(/^\/\*O_o\*\/\s*/, "").trim();
    return JSON.parse(cleaned);
  }
}

export function parseTimestampMs(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
    const asNum = Number(val);
    if (Number.isFinite(asNum)) return asNum;
  }
  return 0;
}

// --- Sync Badge UI ---
export function updateSyncBadge(status, text) {
  const badge = document.getElementById("syncBadge");
  const btn = document.getElementById("syncCloudBtn");
  if (badge) {
    badge.textContent = text;
    badge.className = "sync-badge " +
      (status === "connected" ? "sync-connected" :
       status === "offline" ? "sync-offline" :
       status === "error" ? "sync-error" :
       status === "syncing" ? "sync-pending sync-syncing" : "sync-pending");
  }
  if (btn) {
    btn.disabled = status === "syncing";
    btn.textContent = status === "syncing" ? "☁️ Menyinkron..." : "☁️ Sync Cloud";
  }
}

// --- Build payload untuk push ke GAS ---
export function buildCloudPayload() {
  const updatedAt = Date.now();
  return {
    key: CLOUD_KEY,
    soundEnabled: state.soundEnabled,
    bosses: state.bosses.map(b => ({
      id: b.id,
      targetTimestamp: b.targetTimestamp,
      gracePeriodStart: b.gracePeriodStart || null
    })),
    updatedAt
  };
}

// --- Fetch dari GAS ---
export async function fetchFromCloud() {
  if (!state.cloudSyncEnabled || !navigator.onLine) return null;
  const fetchStart = performance.now();
  try {
    const url = `${CLOUD_WEBAPP_URL}?key=${encodeURIComponent(CLOUD_KEY)}&_=${Date.now()}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      redirect: "follow",
      cache: "no-store"
    });
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const raw = parseGasJson(text);
    if (raw && raw.ok === false) {
      console.warn("[Cloud] Fetch: server returned ok=false", raw);
      return null;
    }
    const payload = raw?.data ?? raw;
    const updatedAtMs = Math.max(
      parseTimestampMs(raw?.updatedAt),
      parseTimestampMs(payload?.updatedAt)
    );
    const meta = { key: raw?.key, updatedAt: updatedAtMs };
    if (!payload || !Array.isArray(payload.bosses)) {
      console.warn("[Cloud] Fetch: missing or invalid data.bosses", { hasPayload: !!payload, keys: payload ? Object.keys(payload) : "none" });
      return null;
    }
    if (payload.bosses.length !== INITIAL_BOSSES.length) {
      console.warn("[Cloud] Fetch: bosses length mismatch", { got: payload.bosses.length, expected: INITIAL_BOSSES.length });
      return null;
    }
    state.lastFetchDuration = performance.now() - fetchStart;
    console.log("[Cloud] Fetch OK:", updatedAtMs ? new Date(updatedAtMs).toLocaleString() : "no timestamp", "| bosses:", payload.bosses.length, "| duration:", state.lastFetchDuration.toFixed(0) + "ms");
    return { ...payload, _meta: meta };
  } catch (e) {
    state.lastFetchDuration = performance.now() - fetchStart;
    console.error("[Cloud] Fetch failed:", e.name, e.message, "| duration:", state.lastFetchDuration.toFixed(0) + "ms");
    return null;
  }
}

// --- Push ke GAS ---
export async function pushToCloud() {
  if (!state.cloudSyncEnabled || !navigator.onLine) {
    if (!navigator.onLine) {
      showOfflineScreen('Koneksi internet terputus. Perubahan belum dapat disimpan ke cloud (GAS).');
    }
    return false;
  }
  if (state.isSyncing) {
    state.pendingSync = true;
    return false;
  }
  if (state.cloudPushTimer) {
    clearTimeout(state.cloudPushTimer);
    state.cloudPushTimer = null;
  }

  const pushStart = performance.now();
  state.isSyncing = true;
  state.pendingSync = false;
  let pushedOk = false;
  updateSyncBadge("syncing", "Cloud: Menyinkron...");
  try {
    const payload = buildCloudPayload();
    console.log("[Cloud] Push payload:", { key: payload.key, bossCount: payload.bosses?.length, updatedAt: payload.updatedAt });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(CLOUD_WEBAPP_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      signal: controller.signal,
      redirect: "follow"
    });
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const result = parseGasJson(text);
    if (result && result.ok === false) {
      throw new Error(result.error || "GAS returned ok=false");
    }
    state.lastPushDuration = performance.now() - pushStart;
    state.lastSyncedAt = Date.now();
    state.lastCloudUpdatedAt = Math.max(state.lastCloudUpdatedAt, payload.updatedAt);
    console.log("[Cloud] Push OK:", result, "| duration:", state.lastPushDuration.toFixed(0) + "ms");
    updateSyncBadge("connected", `Cloud: Tersinkron ${new Date(state.lastSyncedAt).toLocaleTimeString()}`);
    notifyPushServerSchedule(false, payload.updatedAt);
    pushedOk = true;
  } catch (e) {
    state.lastPushDuration = performance.now() - pushStart;
    console.error("[Cloud] Push failed:", e.name, e.message, "| duration:", state.lastPushDuration.toFixed(0) + "ms");
    updateSyncBadge("error", "Cloud: Gagal - " + e.message);
    state.pendingSync = true;
  } finally {
    state.isSyncing = false;
    // Jika ada perubahan baru selama request berlangsung, dorong ulang agar tidak hilang
    if (state.pendingSync && navigator.onLine) {
      scheduleCloudPush();
    }
  }
  return pushedOk;
}

// --- Manual sync (tombol Sync Cloud) ---
export async function syncToCloud() {
  if (!navigator.onLine) {
    showOfflineScreen('Tidak ada koneksi internet. Hubungkan perangkat Anda untuk sinkronisasi cloud.');
    return;
  }
  if (state.isSyncing) return;
  if (state.pendingSync || state.cloudPushTimer) {
    await pushToCloud();
    return;
  }
  updateSyncBadge("syncing", "Cloud: Mengambil...");
  const cloudData = await fetchFromCloud();
  if (cloudData) {
    const cycled = applyCloudData(cloudData);
    state.lastSyncedAt = Date.now();
    updateSoundButtonUI();
    renderList();
    const syncTime = new Date(state.lastSyncedAt).toLocaleTimeString();
    updateSyncBadge("connected", `Cloud: Tersinkron ${syncTime}`);
    if (cycled) scheduleCloudPush();
  } else {
    updateSyncBadge("error", "Cloud: Gagal memuat data");
  }
}

// --- Apply cloud data ke state lokal ---
export function applyCloudData(cloudData) {
  if (!cloudData || !Array.isArray(cloudData.bosses)) return false;
  if (cloudData.bosses.length !== INITIAL_BOSSES.length) return false;

  const now = Date.now();
  const cloudMap = new Map(cloudData.bosses.map(b => [b.id, {
    targetTimestamp: Number(b.targetTimestamp),
    gracePeriodStart: b.gracePeriodStart != null ? Number(b.gracePeriodStart) : null
  }]));

  let anyCycled = false;
  state.bosses = INITIAL_BOSSES.map(base => {
    const cloudBoss = cloudMap.get(base.id);
    const targetTs = cloudBoss && Number.isFinite(cloudBoss.targetTimestamp) ? cloudBoss.targetTimestamp : now;
    const boss = {
      ...base,
      targetTimestamp: targetTs,
      gracePeriodStart: cloudBoss && Number.isFinite(cloudBoss.gracePeriodStart) ? cloudBoss.gracePeriodStart : null
    };
    const { cycled } = advanceBossIfExpired(boss, now);
    if (cycled) anyCycled = true;
    return boss;
  });

  const metaUpdatedAt = cloudData._meta?.updatedAt || 0;
  if (metaUpdatedAt > state.lastCloudUpdatedAt) state.lastCloudUpdatedAt = metaUpdatedAt;
  if (cloudData.soundEnabled !== undefined) state.soundEnabled = Boolean(cloudData.soundEnabled);
  notifyPushServerSchedule(false, metaUpdatedAt);
  return anyCycled;
}

// --- Initial load saat startup ---
export async function initialCloudLoad() {
  updateSyncBadge("pending", "Cloud: Mengambil...");
  const cloudData = await fetchFromCloud();
  if (!cloudData) {
    updateSyncBadge("error", "Cloud: Gagal memuat data");
    return false;
  }
  const cycled = applyCloudData(cloudData);
  state.lastSyncedAt = Date.now();
  updateSoundButtonUI();
  renderList();
  const syncTime = new Date(state.lastSyncedAt).toLocaleTimeString();
  updateSyncBadge("connected", `Cloud: Tersinkron ${syncTime}`);
  // Jika timer sempat melewati 1+ siklus saat web ditutup, simpan hasil catch-up ke GAS
  if (cycled) {
    markLocalChange();
    scheduleCloudPush();
  }
  return true;
}

// --- Schedule debounced push ---
export function scheduleCloudPush() {
  state.pendingSync = true;
  if (state.isSyncing) return;
  if (state.cloudPushTimer) clearTimeout(state.cloudPushTimer);
  state.cloudPushTimer = setTimeout(() => {
    state.cloudPushTimer = null;
    if (state.pendingSync && !state.isSyncing) {
      pushToCloud();
    }
  }, CLOUD_PUSH_DEBOUNCE_MS);
}

export function triggerCloudSync() {
  scheduleCloudPush();
}

// --- Mark local change (untuk auto-sync guard) ---
export function markLocalChange() {
  state.lastLocalChangeAt = Date.now();
  state.pendingSync = true;
}

// --- Auto-sync pull ---
export function canAutoSyncNow() {
  if (!state.cloudSyncEnabled || !state.isOnlineReady) return false;
  if (!navigator.onLine) return false;
  if (state.isSyncing || state.pendingSync || state.cloudPushTimer) return false;
  const now = Date.now();
  if (now - state.lastAutoSyncAt < AUTO_SYNC_COOLDOWN_MS) return false;
  if (now - state.lastLocalChangeAt < LOCAL_CHANGE_GUARD_MS) return false;
  if (!state.isTabVisible) return false;
  return true;
}

export async function performAutoSync() {
  if (!canAutoSyncNow()) return false;
  state.lastAutoSyncAt = Date.now();
  const localChangeSnapshot = state.lastLocalChangeAt;
  try {
    const cloudData = await fetchFromCloud();
    if (!cloudData) {
      if (!navigator.onLine) showOfflineScreen('Koneksi internet terputus.');
      return false;
    }
    // Cek ulang setelah fetch selesai agar perubahan lokal yang terjadi
    // selama request berlangsung tidak tertimpa snapshot cloud lama
    if (
      !state.isOnlineReady ||
      !navigator.onLine ||
      state.isSyncing ||
      state.pendingSync ||
      state.cloudPushTimer ||
      state.lastLocalChangeAt !== localChangeSnapshot
    ) {
      console.log("[AutoSync] Skip snapshot: local state changed during fetch");
      return false;
    }
    // Jangan timpa state lokal dengan snapshot cloud yang lebih lama
    const cloudUpdatedAt = cloudData._meta?.updatedAt || 0;
    if (cloudUpdatedAt && state.lastCloudUpdatedAt && cloudUpdatedAt < state.lastCloudUpdatedAt) {
      console.log("[AutoSync] Skip stale cloud snapshot:", cloudUpdatedAt, "<", state.lastCloudUpdatedAt);
      return false;
    }
    const cycled = applyCloudData(cloudData);
    state.lastSyncedAt = Date.now();
    updateSoundButtonUI();
    renderList();
    const syncTime = new Date(state.lastSyncedAt).toLocaleTimeString();
    updateSyncBadge("connected", `Cloud: Tersinkron ${syncTime} (auto)`);
    if (cycled) {
      markLocalChange();
      scheduleCloudPush();
    }
    console.log("[AutoSync] Pull OK:", syncTime);
    return true;
  } catch (e) {
    console.warn("[AutoSync] Pull failed:", e.message);
    return false;
  }
}

export function startAutoSyncPolling() {
  if (state.autoSyncPollTimer) return;
  state.autoSyncPollTimer = setInterval(() => {
    if (state.isTabVisible && !document.hidden) performAutoSync();
  }, AUTO_SYNC_POLL_INTERVAL_MS);
}

export function stopAutoSyncPolling() {
  if (state.autoSyncPollTimer) {
    clearInterval(state.autoSyncPollTimer);
    state.autoSyncPollTimer = null;
  }
}

// --- Flush pending push on page hide (sendBeacon) ---
export function flushPendingPushOnHide() {
  if (!state.pendingSync || state.isSyncing || !navigator.onLine) return;
  if (state.cloudPushTimer) {
    clearTimeout(state.cloudPushTimer);
    state.cloudPushTimer = null;
  }
  try {
    const body = JSON.stringify(buildCloudPayload());
    if (navigator.sendBeacon && navigator.sendBeacon(CLOUD_WEBAPP_URL, new Blob([body], { type: "text/plain;charset=utf-8" }))) {
      console.log("[Cloud] Flushed pending update via sendBeacon");
      state.pendingSync = false;
    }
  } catch (e) {
    console.warn("[Cloud] sendBeacon flush failed:", e.message);
  }
}