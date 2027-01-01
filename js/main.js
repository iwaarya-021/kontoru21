// ========== MAIN ENTRY POINT ==========
// Import all modules, initialize app, expose handlers to window for onclick compatibility

import { state } from './state.js';
import { resetState } from './state.js';
import { initialCloudLoad, startAutoSyncPolling, stopAutoSyncPolling, flushPendingPushOnHide, markLocalChange, triggerCloudSync } from './cloud.js';
import { registerServiceWorker, restorePushState, togglePushNotifications } from './push.js';
import { toggleSound, updateSoundButtonUI, getAudioContext } from './audio.js';
import { setFilter, openEditModal, closeEditModal, saveManualTime, markBossDead, adjustBossTimer, adjustAllTimers, renderList, navigateToBoss, showOfflineScreen, hideOfflineScreen, setOfflineRetryBusy, checkOnlineAndRetry, startRenderLoop, handleBossIconError } from './ui.js';
import { triggerScanImageUpload, handleScanImageFileChange, closeScanModal, setAllScanCheckboxes, applyScanTimers, processScanImageFile } from './scan.js';
import { APP_BASE_URL } from './config.js';

// --- Initialize state ---
resetState();

// Get pendingNavigateBossId from URL before initial load
const urlParams = new URLSearchParams(window.location.search);
const pendingBossId = urlParams.get('boss');
if (pendingBossId) {
  state.pendingNavigateBossId = pendingBossId;
}

// --- Expose all handler functions to window for inline onclick compatibility ---
window.checkOnlineAndRetry = checkOnlineAndRetry;
window.syncToCloud = initialCloudLoad; // syncToCloud in HTML calls initialCloudLoad logic
window.triggerScanImageUpload = triggerScanImageUpload;
window.togglePushNotifications = () => togglePushNotifications(APP_BASE_URL);
window.toggleSound = toggleSound;
window.setFilter = setFilter;
window.openEditModal = openEditModal;
window.closeEditModal = closeEditModal;
window.saveManualTime = saveManualTime;
window.markBossDead = markBossDead;
window.adjustBossTimer = adjustBossTimer;
window.adjustAllTimers = adjustAllTimers;
window.handleScanImageFileChange = handleScanImageFileChange;
window.setAllScanCheckboxes = setAllScanCheckboxes;
window.closeScanModal = closeScanModal;
window.applyScanTimers = applyScanTimers;

// Also expose navigateToBoss for potential external use
window.navigateToBoss = navigateToBoss;
window.handleBossIconError = handleBossIconError;

// --- Online/Offline event listeners ---
window.addEventListener('online', () => {
  if (!state.isOnlineReady) {
    checkOnlineAndRetry();
  } else {
    import('./cloud.js').then(m => m.performAutoSync());
    startAutoSyncPolling();
  }
});

window.addEventListener('offline', () => {
  showOfflineScreen('Koneksi internet terputus. Aplikasi membutuhkan internet untuk mengakses & menyimpan timer di cloud (GAS).');
});

// --- Visibility change & page hide for auto-sync & flush ---
document.addEventListener('visibilitychange', () => {
  state.isTabVisible = !document.hidden;
  if (state.isTabVisible) {
    if (state.isOnlineReady) {
      import('./cloud.js').then(m => m.performAutoSync());
      startAutoSyncPolling();
    }
  } else {
    flushPendingPushOnHide();
    stopAutoSyncPolling();
  }
});

window.addEventListener('pagehide', flushPendingPushOnHide);
window.addEventListener('focus', () => {
  if (state.isTabVisible && state.isOnlineReady) {
    import('./cloud.js').then(m => m.performAutoSync());
  }
});

// --- Service Worker message handler for push navigation ---
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'NAVIGATE_TO_BOSS' && event.data.bossId) {
      navigateToBoss(event.data.bossId);
    }
  });
}

// --- Paste handler for scan (Ctrl+V image) ---
document.addEventListener('paste', (event) => {
  if (!state.isOnlineReady) return;
  const items = event.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        event.preventDefault();
        processScanImageFile(file);
        return;
      }
    }
  }
});

// --- Escape key to close scan modal ---
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    const scanModal = document.getElementById('scanModal');
    if (scanModal && scanModal.classList.contains('open')) {
      closeScanModal();
    }
  }
});

// --- Initialize app ---
(async () => {
  await checkOnlineAndRetry();
})();