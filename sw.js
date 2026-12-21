// Service Worker for RO Yggdrasil Timer - Web Push Notifications
// Handles push events, notification display, and notification clicks

const CACHE_NAME = 'roy-timer-v3';
let appUrl = null; // Optional same-origin override set by client via SET_APP_URL

function getScopeBaseUrl() {
  return self.registration?.scope || `${self.location.origin}/`;
}

function getSafeAppBaseUrl() {
  if (appUrl) {
    try {
      const parsed = new URL(appUrl, self.location.origin);
      if (parsed.origin === self.location.origin) {
        return parsed.origin + parsed.pathname;
      }
    } catch (e) {}
  }
  return getScopeBaseUrl();
}

function isTimerClientUrl(rawUrl) {
  try {
    const clientUrl = new URL(rawUrl);
    if (clientUrl.origin !== self.location.origin) return false;
    const scopePath = new URL(getScopeBaseUrl()).pathname;
    const basePath = new URL(getSafeAppBaseUrl()).pathname;
    return (
      clientUrl.pathname === '/' ||
      clientUrl.pathname === scopePath ||
      clientUrl.pathname === basePath ||
      clientUrl.pathname.includes('timer_mvp_mini_ro_yggdrasil')
    );
  } catch (e) {
    return false;
  }
}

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
        // Try to find existing timer tab on the same origin
        for (const client of clientList) {
          if (isTimerClientUrl(client.url) && 'focus' in client) {
            if (data.bossId) {
              client.postMessage({ type: 'NAVIGATE_TO_BOSS', bossId: data.bossId });
            }
            return client.focus();
          }
        }
        // No existing tab - open new one using registration scope (works with Netlify root _redirects)
        const target = new URL(getSafeAppBaseUrl(), self.location.origin);
        if (data.bossId) {
          target.searchParams.set('boss', String(data.bossId));
        }
        return clients.openWindow(target.toString());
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
    try {
      const parsed = new URL(event.data.url, self.location.origin);
      if (parsed.origin === self.location.origin) {
        appUrl = parsed.origin + parsed.pathname;
      }
    } catch (e) {}
  }
});