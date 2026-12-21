// Service Worker for RO Yggdrasil Timer - Web Push Notifications
// Handles push events, notification display, and notification clicks

const CACHE_NAME = 'roy-timer-v2';
let appUrl = './timer_mvp_mini_ro_yggdrasil_4.html'; // Overridden by client via SET_APP_URL

// Install event - cache basic assets
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

// Activate event - claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

// Push event - display system notification
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch (e) {
    console.error('[SW] Invalid push payload:', e);
    return;
  }

  const { title, body, tag, data, icon, badge, vibrate, actions, timestamp } = payload;

  const notificationOptions = {
    body,
    tag: tag || `roy-timer-${Date.now()}`,
    icon: icon || './icon-192.svg',
    badge: badge || './badge-72.svg',
    vibrate: vibrate || [200, 100, 200],
    data: data || {},
    actions: actions || [
      { action: 'open', title: 'Buka Timer' },
      { action: 'dismiss', title: 'Tutup' }
    ],
    requireInteraction: true,
    timestamp: timestamp || Date.now(),
    renotify: true
  };

  event.waitUntil(
    self.registration.showNotification(title, notificationOptions)
  );
});

// Notification click event - open/focus app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const { action, notification } = event;
  const data = notification.data || {};

  // If user clicked "Dismiss" action, just close
  if (action === 'dismiss') return;

  // Default: open or focus the app
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // Try to find existing timer tab
        for (const client of clientList) {
          if ((client.url.includes('timer_mvp_mini_ro_yggdrasil') || client.url.startsWith(appUrl)) && 'focus' in client) {
            // Post message to navigate to specific boss if data provided
            if (data.bossId) {
              client.postMessage({ type: 'NAVIGATE_TO_BOSS', bossId: data.bossId });
            }
            return client.focus();
          }
        }
        // No existing tab - open new one
        const base = appUrl || './timer_mvp_mini_ro_yggdrasil_4.html';
        const url = data.bossId ? `${base}?boss=${encodeURIComponent(data.bossId)}` : base;
        return clients.openWindow(url);
      })
  );
});

// Notification close event (optional tracking)
self.addEventListener('notificationclose', (event) => {
  console.log('[SW] Notification closed:', event.notification.tag);
});

// Background sync for offline schedule updates (future enhancement)
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-schedule') {
    event.waitUntil(syncSchedule());
  }
});

async function syncSchedule() {
  // Could fetch latest schedule from push server when back online
  console.log('[SW] Background sync triggered');
}

// Message from client (e.g., to update SW config)
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SET_APP_URL' && typeof event.data.url === 'string') {
    appUrl = event.data.url.split('?')[0].split('#')[0];
  }
});