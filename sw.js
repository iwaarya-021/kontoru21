// Service Worker for RO Yggdrasil Timer - Web Push Notifications
// Handles push events, notification display, notification clicks, and asset caching

const CACHE_NAME = 'roy-timer-v6';
let appUrl = null; // Optional same-origin override set by client via SET_APP_URL

// Assets to cache for offline support (static assets - Cache First strategy)
const STATIC_ASSETS = [
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-512-maskable.png',
  '/badge-72.png',
  '/badge-72.svg',
  '/icons/eddga.png',
  '/icons/phreeoni.png',
  '/icons/maya.png',
  '/icons/kraken.png',
  '/icons/mistress.png',
  '/icons/pharaoh.png',
  '/icons/dragon_fly.png',
  '/icons/eclipse.png',
  '/icons/deviling.png',
  '/icons/ghostring.png',
  '/icons/angeling.png',
  '/icons/mastering.png'
];

// Code files - Network First strategy (always try network first for fresh code)
const CODE_ASSETS = [
  '/',
  '/timer_mvp_mini_ro_yggdrasil_4.html',
  '/styles.css',
  '/sw.js',
  '/js/main.js',
  '/js/config.js',
  '/js/state.js',
  '/js/timer.js',
  '/js/cloud.js',
  '/js/push.js',
  '/js/audio.js',
  '/js/ui.js',
  '/js/scan.js'
];

// Combine for install caching
const ASSETS_TO_CACHE = [...STATIC_ASSETS, ...CODE_ASSETS];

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

// Install event - cache all assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('[SW] Caching assets:', ASSETS_TO_CACHE.length);
        return cache.addAll(ASSETS_TO_CACHE);
      })
      .then(() => self.skipWaiting())
      .catch((err) => console.error('[SW] Cache install failed:', err))
  );
});

// Activate event - claim clients immediately and clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    }).then(() => clients.claim())
  );
});

// Fetch event - Network First for code files, Cache First for static assets
self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  // Skip cross-origin requests
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const pathname = url.pathname;
  const isCodeAsset = CODE_ASSETS.some(asset => pathname === asset || pathname.endsWith(asset));
  const isStaticAsset = STATIC_ASSETS.some(asset => pathname === asset || pathname.endsWith(asset));

  // Network First strategy for code files (HTML, CSS, JS)
  if (isCodeAsset) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          // Cache successful responses
          if (networkResponse && networkResponse.status === 200) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          // Fallback to cache if network fails (offline)
          return caches.match(event.request).then((cachedResponse) => {
            if (cachedResponse) return cachedResponse;
            // Final fallback for navigation requests
            if (event.request.mode === 'navigate') {
              return caches.match('/timer_mvp_mini_ro_yggdrasil_4.html');
            }
            return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
          });
        })
    );
    return;
  }

  // Cache First strategy for static assets (images, icons, manifest)
  if (isStaticAsset) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // For any other same-origin requests: Network First with cache fallback
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => caches.match(event.request))
  );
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
    icon: icon || '/icon-192.png',
    badge: badge || '/badge-72.png',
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