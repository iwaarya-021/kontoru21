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
const TIMEZONE = process.env.TIMEZONE || 'Asia/Jakarta';
const TIMEZONE_LABEL = process.env.TIMEZONE_LABEL || (TIMEZONE === 'Asia/Makassar' ? 'WITA' : TIMEZONE === 'Asia/Jayapura' ? 'WIT' : 'WIB');
const GRACE_PERIOD_MS = 5 * 60 * 1000; // 5 menit grace window setelah spawn
const SCHEDULER_INTERVAL_MS = 5000;    // cek tiap 5 detik (lebih rapat dari lebar window)
const CLOUD_SYNC_INTERVAL_MS = 120000; // tarik ulang jadwal dari GAS tiap 2 menit

// Metadata boss agar server tetap bisa menyusun notifikasi & auto-rollover saat web ditutup
const BOSS_META = {
  eddga:     { name: 'Eddga',      type: 'MVP',  element: 'Fire',    map: 'Payon East Forest' },
  phreeoni:  { name: 'Phreeoni',   type: 'MVP',  element: 'Neutral', map: 'Sograt Desert' },
  maya:      { name: 'Maya',       type: 'MVP',  element: 'Earth',   map: 'Ant Cavern' },
  kraken:    { name: 'Kraken',     type: 'MVP',  element: 'Water',   map: 'Underwater Cave' },
  mistress:  { name: 'Mistress',   type: 'MVP',  element: 'Wind',    map: 'Mjolnir Mountains' },
  pharaoh:   { name: 'Pharaoh',    type: 'MVP',  element: 'Shadow',  map: 'Sphinx Cavern' },
  dragonfly: { name: 'Dragon Fly', type: 'MINI', element: 'Wind',    map: 'Sograt Desert' },
  eclipse:   { name: 'Eclipse',    type: 'MINI', element: 'Neutral', map: 'Prontera South Gate' },
  deviling:  { name: 'Deviling',   type: 'MINI', element: 'Shadow',  map: 'Prontera West Gate' },
  ghostring: { name: 'Ghostring',  type: 'MINI', element: 'Ghost',   map: 'Treasure Ship' },
  angeling:  { name: 'Angeling',   type: 'MINI', element: 'Holy',    map: 'Prontera South Gate' },
  mastering: { name: 'Mastering',  type: 'MINI', element: 'Water',   map: 'Labyrinth Forest' }
};

function getRespawnMs(type) {
  return (type === 'MVP' ? 4 : 3) * 3600 * 1000;
}

// Memajukan timer boss secara deterministik saat sudah melewati grace period
function advanceScheduleBoss(boss, now) {
  const meta = BOSS_META[boss.id] || {};
  const type = boss.type || meta.type || 'MVP';
  const respawnMs = getRespawnMs(type);
  const cycleMs = respawnMs + GRACE_PERIOD_MS;
  const targetTs = Number(boss.targetTimestamp);
  if (!Number.isFinite(targetTs) || targetTs <= 0) return false;
  if (now < targetTs + GRACE_PERIOD_MS) return false;

  const missedCycles = Math.floor((now - targetTs - GRACE_PERIOD_MS) / cycleMs) + 1;
  boss.targetTimestamp = targetTs + missedCycles * cycleMs;
  boss.name = boss.name || meta.name || boss.id;
  boss.type = type;
  boss.element = boss.element || meta.element || 'Neutral';
  boss.map = boss.map || meta.map || 'Unknown';
  return true;
}

// Validate VAPID keys
if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
  console.error('❌ VAPID keys not set! Run: npx web-push generate-vapid-keys');
  console.error('   Then add to .env file');
  process.exit(1);
}

// Configure web-push
webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

// ---- In-memory storage (persisted to data.json) ----
const subscriptions = new Map();     // cloudKey -> Array of subscriptions (deduped by endpoint)
const schedules = new Map();         // cloudKey -> schedule array
const scheduleUpdatedAt = new Map(); // cloudKey -> epoch ms
const sentNotifications = new Map(); // tag -> timestamp (for deduplication)

// ---- Persistence helpers ----
const DATA_FILE = join(__dirname, 'data.json');

function dedupeSubscriptions(subs) {
  const byEndpoint = new Map();
  for (const s of subs || []) {
    if (s && s.endpoint) byEndpoint.set(s.endpoint, s);
  }
  return Array.from(byEndpoint.values());
}

function loadData() {
  if (existsSync(DATA_FILE)) {
    try {
      const data = JSON.parse(readFileSync(DATA_FILE, 'utf-8'));
      if (data.subscriptions) {
        Object.entries(data.subscriptions).forEach(([key, subs]) => {
          subscriptions.set(key, dedupeSubscriptions(subs));
        });
      }
      if (data.schedules) {
        Object.entries(data.schedules).forEach(([key, sched]) => {
          schedules.set(key, Array.isArray(sched) ? sched : []);
        });
      }
      if (data.scheduleUpdatedAt) {
        Object.entries(data.scheduleUpdatedAt).forEach(([key, ts]) => {
          if (Number.isFinite(Number(ts))) scheduleUpdatedAt.set(key, Number(ts));
        });
      }
      if (data.sentNotifications) {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        Object.entries(data.sentNotifications).forEach(([tag, ts]) => {
          if (Number(ts) >= cutoff) sentNotifications.set(tag, Number(ts));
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
      subscriptions: Object.fromEntries(subscriptions.entries()),
      schedules: Object.fromEntries(schedules.entries()),
      scheduleUpdatedAt: Object.fromEntries(scheduleUpdatedAt.entries()),
      sentNotifications: Object.fromEntries(sentNotifications.entries())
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
    hour: '2-digit', minute: '2-digit', timeZone: TIMEZONE
  });

  const stages = {
    '5m': { title: '⏰ 5 Menit Lagi!', body: `${name} (${type}) spawn dalam ~5 menit` },
    '2m': { title: '🚨 2 Menit Lagi!', body: `${name} (${type}) spawn dalam ~2 menit` },
    'spawn': { title: '🎯 SPAWN!', body: `${name} (${type}) telah spawn!` }
  };

  const { title, body } = stages[stage] || stages.spawn;

  return {
    title: `[RO Yggdrasil] ${title}`,
    body: `${body}\n📍 ${map} | ⚡ ${element} | ⏰ ${timeStr} | Spawn: ${spawnTime} ${TIMEZONE_LABEL}`,
    tag: generateNotificationTag(id, targetTimestamp, stage),
    data: {
      bossId: id,
      bossName: name,
      type,
      element,
      map,
      targetTimestamp,
      stage,
      url: './timer_mvp_mini_ro_yggdrasil_4.html'
    },
    icon: './icon-192.svg',
    badge: './badge-72.svg',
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
  if (!subs || subs.length === 0) {
    console.log(`[Push] No subscriptions for ${cloudKey}`);
    return { sent: 0, failed: 0 };
  }

  let sent = 0, failed = 0;
  let removedAny = false;
  const payload = JSON.stringify(notification);
  const expiredEndpoints = new Set();

  const pushOptions = {
    urgency: 'high',
    TTL: 120
  };

  for (const sub of subs) {
    try {
      await webpush.sendNotification(sub, payload, pushOptions);
      sent++;
    } catch (e) {
      failed++;
      // Remove invalid/expired subscriptions (410 Gone, 404 Not Found)
      if (e.statusCode === 410 || e.statusCode === 404) {
        console.log(`[Push] Removing expired subscription (${e.statusCode})`);
        expiredEndpoints.add(sub.endpoint);
        removedAny = true;
      } else {
        const bodySnippet = e.body ? ` | body: ${String(e.body).slice(0, 200)}` : '';
        console.error(`[Push] Send failed (status ${e.statusCode ?? 'unknown'}): ${e.message}${bodySnippet}`);
      }
    }
  }

  if (removedAny) {
    subscriptions.set(cloudKey, subs.filter(s => !expiredEndpoints.has(s.endpoint)));
    saveData();
  }
  return { sent, failed };
}

// ---- Scheduler: runs every 5 seconds ----
const FAILED_RETRY_BACKOFF_MS = 15000; // hindari retry badai tiap 5s bila semua endpoint gagal
const NOTIFICATION_WINDOWS = [
  { stage: '5m',    matches: (diffSec) => diffSec > 270 && diffSec <= 305 },
  { stage: '2m',    matches: (diffSec) => diffSec > 90 && diffSec <= 125 },
  { stage: 'spawn', matches: (diffSec) => diffSec >= -15 && diffSec <= 10 }
];
let isCheckingNotifications = false;
const inFlightTags = new Set();
const failedBackoffUntil = new Map(); // tag -> epoch ms

function isInFailedBackoff(tag, now) {
  const retryAt = failedBackoffUntil.get(tag);
  if (!retryAt) return false;
  if (now >= retryAt) {
    failedBackoffUntil.delete(tag);
    return false;
  }
  return true;
}

function recordFailedBackoff(tag, now) {
  failedBackoffUntil.set(tag, now + FAILED_RETRY_BACKOFF_MS);
  if (failedBackoffUntil.size > 200) {
    for (const [k, retryAt] of failedBackoffUntil.entries()) {
      if (now >= retryAt) failedBackoffUntil.delete(k);
    }
  }
}

async function checkAndSendNotifications() {
  if (isCheckingNotifications) return;
  isCheckingNotifications = true;
  const now = Date.now();
  let dirty = false;

  try {
    for (const [cloudKey, schedule] of schedules.entries()) {
      for (const boss of schedule) {
        // Auto-rollover boss yang sudah melewati grace period agar notifikasi terus berjalan saat web ditutup
        if (advanceScheduleBoss(boss, now)) {
          dirty = true;
          console.log(`[Scheduler] Auto-advanced ${boss.name} (${cloudKey}) -> ${new Date(boss.targetTimestamp).toISOString()}`);
        }

        const diffMs = boss.targetTimestamp - now;
        const diffSec = Math.floor(diffMs / 1000);

        // Window dibuat lebih lebar dari interval scheduler (5s) agar tidak pernah terlewat
        for (const { stage, matches } of NOTIFICATION_WINDOWS) {
          if (!matches(diffSec)) continue;
          const tag = generateNotificationTag(boss.id, boss.targetTimestamp, stage);
          if (hasBeenSent(tag) || inFlightTags.has(tag) || isInFailedBackoff(tag, Date.now())) continue;

          inFlightTags.add(tag);
          try {
            const notification = buildNotification(boss, stage);
            const result = await sendPushToSubscriptions(cloudKey, notification);
            if (result.sent > 0) {
              markSent(tag);
              failedBackoffUntil.delete(tag);
              dirty = true;
              console.log(`[Scheduler] Sent ${stage} notification for ${boss.name} (${cloudKey})`);
            } else if (result.failed > 0) {
              recordFailedBackoff(tag, Date.now());
            }
          } finally {
            inFlightTags.delete(tag);
          }
        }
      }
    }
  } finally {
    if (dirty) saveData();
    isCheckingNotifications = false;
  }
}

function parseTimestampMs(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
    const asNum = Number(val);
    if (Number.isFinite(asNum)) return asNum;
  }
  return 0;
}

// Fetch schedule from GAS cloud so Railway stays in sync even when all web tabs are closed
async function fetchScheduleFromCloud(cloudKey = CLOUD_KEY) {
  try {
    const url = `${CLOUD_WEBAPP_URL}?key=${encodeURIComponent(cloudKey)}&_=${Date.now()}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(url, { redirect: 'follow', signal: controller.signal });
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const raw = JSON.parse(text.replace(/^\/\*O_o\*\/\s*/, '').trim());
    if (raw && raw.ok === false) return null;
    const payload = raw?.data ?? raw;
    if (!payload || !Array.isArray(payload.bosses)) return null;

    const updatedAt = Math.max(parseTimestampMs(raw?.updatedAt), parseTimestampMs(payload?.updatedAt));
    const now = Date.now();
    const schedule = payload.bosses.map(b => {
      const meta = BOSS_META[b.id] || {};
      const boss = {
        id: b.id,
        name: b.name || meta.name || b.id,
        type: b.type || meta.type || 'MVP',
        element: b.element || meta.element || 'Neutral',
        map: b.map || meta.map || 'Unknown',
        targetTimestamp: Number(b.targetTimestamp)
      };
      advanceScheduleBoss(boss, now);
      return boss;
    }).filter(b => Number.isFinite(b.targetTimestamp) && b.targetTimestamp > 0);

    return { schedule, updatedAt };
  } catch (e) {
    console.warn('[Scheduler] Failed to fetch from cloud:', e.message);
    return null;
  }
}

async function syncScheduleFromCloud(cloudKey = CLOUD_KEY) {
  const result = await fetchScheduleFromCloud(cloudKey);
  if (!result || result.schedule.length === 0) return false;
  const existingUpdatedAt = scheduleUpdatedAt.get(cloudKey) || 0;
  if (result.updatedAt && existingUpdatedAt && result.updatedAt < existingUpdatedAt) {
    return false;
  }
  schedules.set(cloudKey, result.schedule);
  if (result.updatedAt) scheduleUpdatedAt.set(cloudKey, result.updatedAt);
  saveData();
  console.log(`[CloudSync] Synced ${result.schedule.length} bosses from GAS for ${cloudKey}`);
  return true;
}

// ---- Express App ----
const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    subscriptions: Array.from(subscriptions.entries()).map(([k, v]) => ({ key: k, count: v.length })),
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
    if (!subscription || !subscription.endpoint || !cloudKey) {
      return res.status(400).json({ error: 'subscription (with endpoint) and cloudKey required' });
    }

    const key = cloudKey || CLOUD_KEY;
    const list = subscriptions.get(key) || [];
    const existingIdx = list.findIndex(s => s.endpoint === subscription.endpoint);
    if (existingIdx >= 0) {
      list[existingIdx] = subscription;
    } else {
      list.push(subscription);
      console.log(`[Subscribe] New subscription for ${key} (total: ${list.length})`);
    }
    subscriptions.set(key, list);
    saveData();

    res.json({ success: true, count: list.length });
  } catch (e) {
    console.error('[Subscribe] Error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Unsubscribe endpoint (hapus hanya device yang diminta, bukan semua subscriber)
app.delete('/api/subscribe', async (req, res) => {
  try {
    const { cloudKey, endpoint, all } = req.body || {};
    const key = cloudKey || CLOUD_KEY;
    const list = subscriptions.get(key) || [];
    if (all === true) {
      subscriptions.delete(key);
    } else if (endpoint) {
      const next = list.filter(s => s.endpoint !== endpoint);
      subscriptions.set(key, next);
      console.log(`[Unsubscribe] Removed 1 subscription for ${key} (remaining: ${next.length})`);
    } else {
      return res.status(400).json({ error: 'endpoint required (or all: true)' });
    }
    saveData();
    const remaining = (subscriptions.get(key) || []).length;
    res.json({ success: true, count: remaining });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Receive schedule from frontend
app.post('/api/schedule', async (req, res) => {
  try {
    const { cloudKey, schedule, updatedAt } = req.body;
    const key = cloudKey || CLOUD_KEY;
    if (!Array.isArray(schedule)) {
      return res.status(400).json({ error: 'schedule must be an array' });
    }
    const incomingUpdatedAt = parseTimestampMs(updatedAt);
    const existingUpdatedAt = scheduleUpdatedAt.get(key) || 0;
    if (existingUpdatedAt > 0 && incomingUpdatedAt < existingUpdatedAt) {
      const reason = incomingUpdatedAt === 0 ? 'missing_updated_at' : 'stale';
      console.log(`[Schedule] Ignored ${reason} update for ${key}: ${incomingUpdatedAt} < ${existingUpdatedAt}`);
      return res.json({
        success: true,
        skipped: true,
        reason,
        updatedAt: existingUpdatedAt,
        count: (schedules.get(key) || []).length
      });
    }
    const now = Date.now();
    const normalized = schedule.map(b => {
      const meta = BOSS_META[b.id] || {};
      const boss = {
        id: b.id,
        name: b.name || meta.name || b.id,
        type: b.type || meta.type || 'MVP',
        element: b.element || meta.element || 'Neutral',
        map: b.map || meta.map || 'Unknown',
        targetTimestamp: Number(b.targetTimestamp)
      };
      advanceScheduleBoss(boss, now);
      return boss;
    }).filter(b => Number.isFinite(b.targetTimestamp) && b.targetTimestamp > 0);

    schedules.set(key, normalized);
    if (incomingUpdatedAt) scheduleUpdatedAt.set(key, incomingUpdatedAt);
    saveData();
    console.log(`[Schedule] Updated for ${key}: ${normalized.length} bosses`);
    res.json({ success: true, count: normalized.length, updatedAt: scheduleUpdatedAt.get(key) || 0 });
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
  const subs = subscriptions.get(key) || [];
  res.json({ cloudKey: key, count: subs.length });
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
║  Scheduler: Every 5s checking 5m/2m/spawn windows        ║
║  Cloud Sync: Every 2m pulling from GAS                   ║
╚══════════════════════════════════════════════════════════╝
  `);

  // Sinkronisasi awal dari GAS & jadwal berkala agar tetap akurat meski web ditutup
  syncScheduleFromCloud(CLOUD_KEY);
  setInterval(() => syncScheduleFromCloud(CLOUD_KEY), CLOUD_SYNC_INTERVAL_MS);

  // Start scheduler (every 5 seconds)
  setInterval(checkAndSendNotifications, SCHEDULER_INTERVAL_MS);
  console.log('[Scheduler] Started (5s interval) + Cloud sync (2m interval)');
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n[Server] Shutting down...');
  saveData();
  process.exit(0);
});