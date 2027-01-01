// ========== STATE MANAGEMENT ==========
// State terpusat (singleton) — semua modul import `state` object ini

export const state = {
  // --- Boss data ---
  bosses: [],

  // --- UI State ---
  currentFilter: "ALL",
  soundEnabled: true,
  editingBossId: null,
  highlightedBossId: null,
  highlightUntil: 0,
  pendingNavigateBossId: null,

  // --- Notification tracking ---
  notified5MinIds: new Set(),
  notifiedSpawnIds: new Set(),

  // --- Cloud Sync ---
  cloudSyncEnabled: true,
  lastCloudUpdatedAt: 0,
  isSyncing: false,
  pendingSync: false,
  cloudPushTimer: null,

  // --- Render loop ---
  renderIntervalId: null,
  metricsIntervalId: null,

  // --- Online/Offline ---
  isOnlineReady: false,
  isTabVisible: !document.hidden,

  // --- Auto-sync ---
  lastAutoSyncAt: 0,
  lastLocalChangeAt: 0,
  autoSyncPollTimer: null,

  // --- Push Notifications ---
  pushEnabled: false,
  pushSubscription: null,
  swRegistration: null,
  lastScheduleHash: "",

  // --- Scan SS Timer ---
  scanRequestSeq: 0,
  scanAbortController: null,
  scanPreviewObjectUrl: null,
  scanDetectedItems: [],

  // --- Metrics (exposed to window for debugging) ---
  lastSyncedAt: null,
  lastFetchDuration: null,
  lastPushDuration: null,
};

// --- Constants untuk Scan ---
export const SCAN_MAX_DIMENSION = 1600;
export const SCAN_FALLBACK_DIMENSION = 1280;
export const SCAN_MAX_BASE64_CHARS = 2 * 1024 * 1024; // ~1.5MB JPEG
export const SCAN_REQUEST_TIMEOUT_MS = 35000;

// --- Helper functions ---
export function resetState() {
  state.bosses = [];
  state.currentFilter = "ALL";
  state.soundEnabled = true;
  state.editingBossId = null;
  state.highlightedBossId = null;
  state.highlightUntil = 0;
  state.pendingNavigateBossId = null;
  state.notified5MinIds.clear();
  state.notifiedSpawnIds.clear();
  state.cloudSyncEnabled = true;
  state.lastCloudUpdatedAt = 0;
  state.isSyncing = false;
  state.pendingSync = false;
  state.cloudPushTimer = null;
  state.renderIntervalId = null;
  state.metricsIntervalId = null;
  state.isOnlineReady = false;
  state.isTabVisible = !document.hidden;
  state.lastAutoSyncAt = 0;
  state.lastLocalChangeAt = 0;
  state.autoSyncPollTimer = null;
  state.pushEnabled = false;
  state.pushSubscription = null;
  state.swRegistration = null;
  state.lastScheduleHash = "";
  state.scanRequestSeq = 0;
  state.scanAbortController = null;
  state.scanPreviewObjectUrl = null;
  state.scanDetectedItems = [];
  state.lastSyncedAt = null;
  state.lastFetchDuration = null;
  state.lastPushDuration = null;
}

export function getPendingNavigateBossId() {
  return state.pendingNavigateBossId;
}

export function clearPendingNavigateBossId() {
  state.pendingNavigateBossId = null;
}

export function setPendingNavigateBossId(id) {
  state.pendingNavigateBossId = id;
}