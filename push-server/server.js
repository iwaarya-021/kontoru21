// Push Notification Server for RO Yggdrasil Timer
// Handles subscriptions, schedules, and sends push notifications via web-push

import express from 'express';
import cors from 'cors';
import webpush from 'web-push';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load environment variables
import 'dotenv/config';

// ---- Configuration ----
const PORT = process.env.PORT || 3000;
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';
const CLOUD_WEBAPP_URL = process.env.CLOUD_WEBAPP_URL || 'https://script.google.com/macros/s/AKfycbw78sQ4pjtDRl-Wk2H3rLgOHcwm_ckumgmuEaVr-w_AbJcaVY7RBeemdTydeoWDnZ3T/exec';
const CLOUD_KEY = process.env.CLOUD_KEY || 'roy_yggdrasil_ch1';

// Validate VAPID keys
if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
  console.error('❌ VAPID keys not set! Run: npx web-push generate-vapid-keys');
  console.error('   Then add to .env file');
  process.exit(1);
}

// Configure web-push
webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

// ---- In-memory storage (replace with Redis/DB for production) ----
const subscriptions = new Map(); // cloudKey -> Set of subscriptions
const schedules = new Map();     // cloudKey -> schedule array
const sentNotifications = new Map(); // tag -> timestamp (for deduplication)

// ---- Persistence helpers ----
const DATA_FILE = join(__dirname, 'data.json');

function loadData() {
  if (existsSync(DATA_FILE)) {
    try {
      const data = JSON.parse(readFileSync(DATA_FILE, 'utf-8'));
      if (data.subscriptions) {
        Object.entries(data.subscriptions).forEach(([key, subs]) => {
          subscriptions.set(key, new Set(subs));
        });
      }
      if (data.schedules) {
        Object.entries(data.schedules).forEach(([key, sched]) => {
          schedules.set(key, sched);
        });
      }
      console.log('[Server] Loaded persisted data');
    } catch (e) {
      console.warn('[Server] Failed to load data.json:', e.message);
    }
  }
}

function saveData() {
  try {
    const data = {
      subscriptions: Object.fromEntries(
        Array.from(subscriptions.entries()).map(([k, v]) => [k, Array.from(v)])
      ),
      schedules: Object.fromEntries(schedules.entries())
    };
    writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('[Server] Failed to save data:', e.message);
  }
}

// ---- Utility functions ----
function generateNotificationTag(bossId, targetTimestamp, stage) {
  return `roy-${bossId}-${targetTimestamp}-${stage}`;
}

function hasBeenSent(tag) {
  const lastSent = sentNotifications.get(tag);
  if (!lastSent) return false;
  // Consider sent if within last 10 minutes (prevents duplicate on server restart)
  return Date.now() - lastSent < 10 * 60 * 1000;
}

function markSent(tag) {
  sentNotifications.set(tag, Date.now());
  // Cleanup old entries periodically
  if (sentNotifications.size > 1000) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [tag, ts] of sentNotifications.entries()) {
      if (ts < cutoff) sentNotifications.delete(tag);
    }
  }
}

function formatTimeRemaining(targetTimestamp) {
  const diff = targetTimestamp - Date.now();
  if (diff <= 0) return 'SEKARANG';
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);
  if (hours > 0) return `${hours}j ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

// ---- Build notification payload ----
function buildNotification(boss, stage) {
  const { id, name, type, element, map, targetTimestamp } = boss;
  const timeStr = formatTimeRemaining(targetTimestamp);
  const spawnTime = new Date(targetTimestamp).toLocaleTimeString('id-ID', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta'
  });

  const stages = {
    '5m': { title: '⏰ 5 Menit Lagi!', body: `${name} (${type}) spawn dalam ~5 menit` },
    '2m': { title: '🚨 2 Menit Lagi!', body: `${name} (${type}) spawn dalam ~2 menit` },
    'spawn': { title: '🎯 SPAWN!', body: `${name} (${type}) telah spawn!` }
  };

  const { title, body } = stages[stage] || stages.spawn;

  return {
    title: `[RO Yggdrasil] ${title}`,
    body: `${body}\n📍 ${map} | ⚡ ${element} | ⏰ ${timeStr} | Spawn: ${spawnTime} WIB`,
    tag: generateNotificationTag(id, targetTimestamp, stage),
    data: {
      bossId: id,
      bossName: name,
      type,
      element,
      map,
      targetTimestamp,
      stage,
      url: '/' // relative to SW scope
    },
    icon: '/icon-192.png',
    badge: '/badge-72.png',
    vibrate: [200, 100, 200, 100, 200],
    actions: [
      { action: 'open', title: 'Buka Timer' },
      { action: 'dismiss', title: 'Tutup' }
    ],
    requireInteraction: true,
    timestamp: Date.now()
  };
}

// ---- Send push to all subscriptions for a cloudKey ----
async function sendPushToSubscriptions(cloudKey, notification) {
  const subs = subscriptions.get(cloudKey);
  if (!subs || subs.size === 0) {
    console.log(`[Push] No subscriptions for ${cloudKey}`);
    return { sent: 0, failed: 0 };
  }

  let sent = 0, failed = 0;
  const payload = JSON.stringify(notification);

  for (const sub of subs) {
    try {
      await webpush.sendNotification(sub, payload);
      sent++;
    } catch (e) {
      failed++;
      // Remove invalid/expired subscriptions (410 Gone, 404 Not Found)
      if (e.statusCode === 410 || e.statusCode === 404) {
        console.log('[Push] Removing expired subscription');
        subs.delete(sub);
      } else {
        console.error('[Push] Send failed:', e.message);
      }
    }
  }

  saveData();
  return { sent, failed };
}

// ---- Scheduler: runs every 15 seconds ----
async function checkAndSendNotifications() {
  const now = Date.now();

  for (const [cloudKey, schedule] of schedules.entries()) {
    for (const boss of schedule) {
      if (boss.targetTimestamp <= now) continue; // Already spawned

      const diffMs = boss.targetTimestamp - now;
      const diffSec = Math.floor(diffMs / 1000);

      // Check 5 minutes (300s) window: 295-305s
      if (diffSec >= 295 && diffSec <= 305) {
        const tag = generateNotificationTag(boss.id, boss.targetTimestamp, '5m');
        if (!hasBeenSent(tag)) {
          const notification = buildNotification(boss, '5m');
          const result = await sendPushToSubscriptions(cloudKey, notification);
          if (result.sent > 0) {
            markSent(tag);
            console.log(`[Scheduler] Sent 5m notification for ${boss.name} (${cloudKey})`);
          }
        }
      }

      // Check 2 minutes (120s) window: 115-125s
      if (diffSec >= 115 && diffSec <= 125) {
        const tag = generateNotificationTag(boss.id, boss.targetTimestamp, '2m');
        if (!hasBeenSent(tag)) {
          const notification = buildNotification(boss, '2m');
          const result = await sendPushToSubscriptions(cloudKey, notification);
          if (result.sent > 0) {
            markSent(tag);
            console.log(`[Scheduler] Sent 2m notification for ${boss.name} (${cloudKey})`);
          }
        }
      }

      // Check spawn (0s) window: 0-10s
      if (diffSec >= 0 && diffSec <= 10) {
        const tag = generateNotificationTag(boss.id, boss.targetTimestamp, 'spawn');
        if (!hasBeenSent(tag)) {
          const notification = buildNotification(boss, 'spawn');
          const result = await sendPushToSubscriptions(cloudKey, notification);
          if (result.sent > 0) {
            markSent(tag);
            console.log(`[Scheduler] Sent spawn notification for ${boss.name} (${cloudKey})`);
          }
        }
      }
    }
  }
}

// Fetch schedule from GAS cloud (optional fallback)
async function fetchScheduleFromCloud() {
  try {
    const url = `${CLOUD_WEBAPP_URL}?key=${encodeURIComponent(CLOUD_KEY)}&_=${Date.now()}`;
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const data = JSON.parse(text.replace(/^\/\*O_o\*\/\s*/, ''));
    if (data?.data?.bosses) {
      return data.data.bosses
        .filter(b => b.targetTimestamp > Date.now())
        .map(b => ({
          id: b.id,
          name: b.name, // Will need mapping from INITIAL_BOSSES or store name in cloud
          type: b.type || 'MVP',
          element: b.element || 'Neutral',
          map: b.map || 'Unknown',
          targetTimestamp: b.targetTimestamp
        }));
    }
  } catch (e) {
    console.warn('[Scheduler] Failed to fetch from cloud:', e.message);
  }
  return null;
}

// ---- Express App ----
const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    subscriptions: Array.from(subscriptions.entries()).map(([k, v]) => ({ key: k, count: v.size })),
    schedules: Array.from(schedules.entries()).map(([k, v]) => ({ key: k, count: v.length })),
    uptime: process.uptime()
  });
});

// Get VAPID public key (for frontend)
app.get('/api/vapid-public-key', (req, res) => {
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

// Subscribe endpoint
app.post('/api/subscribe', async (req, res) => {
  try {
    const { subscription, cloudKey } = req.body;
    if (!subscription || !cloudKey) {
      return res.status(400).json({ error: 'subscription and cloudKey required' });
    }

    const key = cloudKey || CLOUD_KEY;
    if (!subscriptions.has(key)) subscriptions.set(key, new Set());

    // Check if already exists (by endpoint)
    const existing = Array.from(subscriptions.get(key)).find(s => s.endpoint === subscription.endpoint);
    if (!existing) {
      subscriptions.get(key).add(subscription);
      saveData();
      console.log(`[Subscribe] New subscription for ${key} (total: ${subscriptions.get(key).size})`);
    }

    res.json({ success: true, count: subscriptions.get(key).size });
  } catch (e) {
    console.error('[Subscribe] Error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Unsubscribe endpoint
app.delete('/api/subscribe', async (req, res) => {
  try {
    const { cloudKey } = req.body;
    const key = cloudKey || CLOUD_KEY;
    subscriptions.delete(key);
    saveData();
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Receive schedule from frontend
app.post('/api/schedule', async (req, res) => {
  try {
    const { cloudKey, schedule } = req.body;
    const key = cloudKey || CLOUD_KEY;
    if (!Array.isArray(schedule)) {
      return res.status(400).json({ error: 'schedule must be an array' });
    }
    schedules.set(key, schedule);
    saveData();
    console.log(`[Schedule] Updated for ${key}: ${schedule.length} bosses`);
    res.json({ success: true, count: schedule.length });
  } catch (e) {
    console.error('[Schedule] Error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Test push endpoint
app.post('/api/test-push', async (req, res) => {
  try {
    const { cloudKey, stage = 'spawn' } = req.body;
    const key = cloudKey || CLOUD_KEY;
    const schedule = schedules.get(key);

    if (!schedule || schedule.length === 0) {
      return res.status(400).json({ error: 'No schedule for this key' });
    }

    // Pick first boss for test
    const boss = schedule[0];
    const notification = buildNotification(boss, stage);
    const result = await sendPushToSubscriptions(key, notification);

    res.json({ success: true, ...result, testBoss: boss.name });
  } catch (e) {
    console.error('[Test Push] Error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Get current schedule
app.get('/api/schedule/:cloudKey?', (req, res) => {
  const key = req.params.cloudKey || CLOUD_KEY;
  const schedule = schedules.get(key) || [];
  res.json({ cloudKey: key, schedule });
});

// Get subscriptions count
app.get('/api/subscriptions/:cloudKey?', (req, res) => {
  const key = req.params.cloudKey || CLOUD_KEY;
  const subs = subscriptions.get(key) || new Set();
  res.json({ cloudKey: key, count: subs.size });
});

// Start server
loadData();

app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════════╗
║  RO Yggdrasil Timer - Push Server                        ║
║  Running on http://localhost:${PORT}                          ║
║                                                          ║
║  Endpoints:                                              ║
║  GET  /health                    - Health check          ║
║  GET  /api/vapid-public-key      - Get VAPID public key  ║
║  POST /api/subscribe             - Save subscription     ║
║  DELETE /api/subscribe           - Remove subscription   ║
║  POST /api/schedule              - Update boss schedule  ║
║  GET  /api/schedule              - Get current schedule  ║
║  POST /api/test-push             - Send test notification║
║                                                          ║
║  Scheduler: Every 15s checking 5m/2m/spawn windows      ║
╚══════════════════════════════════════════════════════════╝
  `);

  // Start scheduler (every 15 seconds)
  setInterval(checkAndSendNotifications, 15000);
  console.log('[Scheduler] Started (15s interval)');
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n[Server] Shutting down...');
  saveData();
  process.exit(0);
});