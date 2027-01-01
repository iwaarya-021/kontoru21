// ========== PUSH NOTIFICATIONS (Railway + Service Worker) ==========

import { PUSH_VAPID_PUBLIC_KEY, PUSH_SERVER_URL } from './config.js';
import { CLOUD_KEY } from './config.js';
import { state } from './state.js';
import { updatePushBadge } from './push.js'; // self-reference, will fix after

// --- VAPID key conversion ---
export function urlBase64ToUint8Array(base64String) {
  if (!base64String || typeof base64String !== 'string') {
    throw new Error('VAPID public key is missing or invalid');
  }
  const trimmed = base64String.trim();
  if (!trimmed) {
    throw new Error('VAPID public key is empty after trimming');
  }
  const padding = '='.repeat((4 - trimmed.length % 4) % 4);
  const base64 = (trimmed + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// --- Kirim APP_BASE_URL ke SW ---
function sendAppUrlToSw(reg, APP_BASE_URL) {
  try {
    const msg = { type: 'SET_APP_URL', url: APP_BASE_URL };
    if (reg?.active) reg.active.postMessage(msg);
    if (reg?.waiting) reg.waiting.postMessage(msg);
    if (reg?.installing) reg.installing.postMessage(msg);
  } catch (e) {}
}

// --- Register Service Worker ---
export async function registerServiceWorker(APP_BASE_URL) {
  if (!('serviceWorker' in navigator)) {
    console.warn('[Push] Service Worker not supported');
    return false;
  }
  try {
    state.swRegistration = await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    sendAppUrlToSw(state.swRegistration, APP_BASE_URL);
    console.log('[Push] SW registered:', state.swRegistration.scope);
    return true;
  } catch (e) {
    console.error('[Push] SW registration failed:', e);
    return false;
  }
}

// --- Restore push state saat load ---
export async function restorePushState(APP_BASE_URL) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('./sw.js');
    if (!reg) {
      updatePushBadge('disabled');
      return;
    }
    state.swRegistration = reg;
    sendAppUrlToSw(reg, APP_BASE_URL);
    const existingSub = await reg.pushManager.getSubscription();
    if (existingSub) {
      state.pushSubscription = existingSub;
      updatePushBadge('pending');
      // Verifikasi ke server dulu sebelum menampilkan "Push: On"
      const saved = await sendSubscriptionToServer(existingSub);
      if (saved) {
        state.pushEnabled = true;
        updatePushBadge('enabled');
        notifyPushServerSchedule(true);
      } else {
        state.pushEnabled = false;
        updatePushBadge('disabled');
      }
    } else {
      state.pushEnabled = false;
      updatePushBadge('disabled');
    }
  } catch (e) {
    console.warn('[Push] Restore state failed:', e.message);
    updatePushBadge('disabled');
  }
}

// --- Request notification permission ---
export async function requestNotificationPermission() {
  if (!('Notification' in window)) {
    console.warn('[Push] Notification API not supported');
    return false;
  }
  const permission = await Notification.requestPermission();
  return permission === 'granted';
}

// --- Subscribe to push ---
export async function subscribeToPush() {
  if (!state.swRegistration) return null;
  try {
    if (!PUSH_VAPID_PUBLIC_KEY || PUSH_VAPID_PUBLIC_KEY === "YOUR_VAPID_PUBLIC_KEY_HERE") {
      throw new Error('PUSH_VAPID_PUBLIC_KEY belum di-set. Isi dengan public key dari Railway (npx web-push generate-vapid-keys)');
    }
    const applicationServerKey = urlBase64ToUint8Array(PUSH_VAPID_PUBLIC_KEY);
    state.pushSubscription = await state.swRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey
    });
    console.log('[Push] Subscribed:', state.pushSubscription);
    return state.pushSubscription;
  } catch (e) {
    console.error('[Push] Subscribe failed:', e);
    if (e instanceof Error) {
      if (e.message.includes('applicationServerKey') || e.name === 'InvalidAccessError') {
        alert('❌ VAPID key tidak valid. Pastikan PUSH_VAPID_PUBLIC_KEY di HTML sama persis dengan VAPID_PUBLIC_KEY di Railway (tanpa spasi/baris baru).');
      } else if (e.message.includes('VAPID public key')) {
        alert('❌ ' + e.message);
      }
    }
    return null;
  }
}

// --- Send subscription to Railway server ---
export async function sendSubscriptionToServer(subscription) {
  try {
    const res = await fetch(`${PUSH_SERVER_URL}/api/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription, cloudKey: CLOUD_KEY })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    console.log('[Push] Subscription saved on server:', data);
    return true;
  } catch (e) {
    console.error('[Push] Failed to send subscription:', e);
    return false;
  }
}

// --- Notify push server of schedule changes ---
export function notifyPushServerSchedule(force = false, sourceUpdatedAt = state.lastCloudUpdatedAt) {
  if (!state.pushEnabled || !navigator.onLine) return;
  const schedule = state.bosses
    .filter(b => b.targetTimestamp > Date.now() - GRACE_PERIOD_MS)
    .map(b => ({ id: b.id, name: b.name, type: b.type, element: b.element, map: b.map, targetTimestamp: b.targetTimestamp }));
  const hash = JSON.stringify(schedule.map(s => [s.id, s.targetTimestamp]));
  if (!force && hash === state.lastScheduleHash) return;
  state.lastScheduleHash = hash;
  const effectiveUpdatedAt = parseTimestampMs(sourceUpdatedAt === undefined ? state.lastCloudUpdatedAt : sourceUpdatedAt);
  fetch(`${PUSH_SERVER_URL}/api/schedule`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cloudKey: CLOUD_KEY,
      schedule,
      updatedAt: effectiveUpdatedAt
    })
  }).catch(err => console.warn('[Push] Schedule notify failed (non-blocking):', err.message));
}

// Re-use parseTimestampMs from cloud (or duplicate here)
function parseTimestampMs(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
    const asNum = Number(val);
    if (Number.isFinite(asNum)) return asNum;
  }
  return 0;
}

// --- Update push badge UI ---
export function updatePushBadge(status) {
  const badge = document.getElementById("pushBadge");
  const btn = document.getElementById("pushNotifBtn");
  if (!badge) return;
  const states = {
    enabled: { text: "Push: On", class: "push-enabled", btnText: "📲 Push Notif" },
    disabled: { text: "Push: Off", class: "push-disabled", btnText: "📲 Push Notif" },
    pending: { text: "Push: Menghubungkan...", class: "push-pending", btnText: "📲 Menghubungkan..." }
  };
  const s = states[status] || states.disabled;
  badge.textContent = s.text;
  badge.className = "push-badge " + s.class;
  if (btn) btn.textContent = s.btnText;
}

// --- Enable push notifications ---
export async function enablePushNotifications(APP_BASE_URL) {
  updatePushBadge('pending');
  const permitted = await requestNotificationPermission();
  if (!permitted) {
    alert('Izin notifikasi ditolak. Aktifkan di pengaturan browser/HP.');
    updatePushBadge('disabled');
    return;
  }
  const registered = await registerServiceWorker(APP_BASE_URL);
  if (!registered) {
    updatePushBadge('disabled');
    return;
  }
  const subscription = await subscribeToPush();
  if (!subscription) {
    updatePushBadge('disabled');
    return;
  }
  const sent = await sendSubscriptionToServer(subscription);
  if (!sent) {
    updatePushBadge('disabled');
    return;
  }
  state.pushEnabled = true;
  updatePushBadge('enabled');
  notifyPushServerSchedule(true);
  alert('✅ Push Notifikasi aktif! Notifikasi spawn akan tampil di HP (meski tab tertutup).');
}

// --- Disable push notifications ---
export async function disablePushNotifications() {
  let endpoint = null;
  if (state.pushSubscription) {
    endpoint = state.pushSubscription.endpoint || null;
    try {
      await state.pushSubscription.unsubscribe();
    } catch (e) {}
    state.pushSubscription = null;
  }
  state.pushEnabled = false;
  state.lastScheduleHash = "";
  updatePushBadge('disabled');
  try {
    await fetch(`${PUSH_SERVER_URL}/api/subscribe`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cloudKey: CLOUD_KEY, endpoint })
    });
  } catch (e) {}
  alert('🔕 Push Notifikasi dimatikan untuk perangkat ini.');
}

// --- Toggle push notifications ---
export async function togglePushNotifications(APP_BASE_URL) {
  if (state.pushEnabled) {
    await disablePushNotifications();
  } else {
    await enablePushNotifications(APP_BASE_URL);
  }
}