// Push Notification Server for RO Yggdrasil Timer
// Handles subscriptions, schedules, and sends push notifications via web-push

import express from 'express';
import cors from 'cors';
import webpush from 'web-push';
import { readFileSync, writeFileSync, existsSync, renameSync, unlinkSync, mkdirSync } from 'fs';
import { timingSafeEqual } from 'crypto';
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
const GRACE_PERIOD_MS = 1 * 60 * 1000; // 1 menit grace window setelah spawn
const SCHEDULER_INTERVAL_MS = 5000;    // cek tiap 5 detik (lebih rapat dari lebar window)
const CLOUD_SYNC_INTERVAL_MS = 120000; // tarik ulang jadwal dari GAS tiap 2 menit
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim();
const WRITE_TOKEN = (process.env.WRITE_TOKEN || '').trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
const MAX_SUBSCRIPTIONS_PER_KEY = Math.max(1, Number(process.env.MAX_SUBSCRIPTIONS_PER_KEY) || 50);
const MAX_SCHEDULE_ITEMS = 100;
const ALLOWED_SCAN_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif'
]);
const MAX_SCAN_BASE64_LENGTH = 10 * 1024 * 1024; // ~7.5MB raw image
const GEMINI_TIMEOUT_MS = 30000;
const NETLIFY_ORIGIN_PATTERN = /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.netlify\.app$/i;
const DEFAULT_ALLOWED_ORIGINS = [
  'https://royggmvpminitimer.ourwebsite.site',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5500',
  'http://127.0.0.1:5500'
];
const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(Boolean)
    : DEFAULT_ALLOWED_ORIGINS
  ).map(o => o.replace(/\/+$/, ''))
);

function isOriginAllowed(origin) {
  if (!origin) return true;
  const normalized = origin.replace(/\/+$/, '');
  return ALLOWED_ORIGINS.has(normalized) || NETLIFY_ORIGIN_PATTERN.test(normalized);
}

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

// Memajukan timer boss secara deterministik saat sudah melewati grace period 1 menit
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
if (/example\.com/i.test(VAPID_SUBJECT)) {
  console.warn('[Config] WARNING: VAPID_SUBJECT still uses example.com placeholder — set a real mailto: or https:// in Railway Variables!');
}

// ---- In-memory storage (persisted to data.json) ----
const subscriptions = new Map();     // cloudKey -> Array of subscriptions (deduped by endpoint)
const schedules = new Map();         // cloudKey -> schedule array
const scheduleUpdatedAt = new Map(); // cloudKey -> epoch ms
const sentNotifications = new Map(); // tag -> timestamp (for deduplication)

// ---- Persistence helpers ----
const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname;
const DATA_FILE = process.env.DATA_FILE || join(DATA_DIR, 'data.json');
const USING_VOLUME_PATH = Boolean(process.env.DATA_DIR || process.env.DATA_FILE || process.env.RAILWAY_VOLUME_MOUNT_PATH);

function dedupeSubscriptions(subs) {
  const byEndpoint = new Map();
  for (const s of subs || []) {
    if (s && s.endpoint) byEndpoint.set(s.endpoint, s);
  }
  return Array.from(byEndpoint.values());
}

function loadData() {
  console.log(`[Persistence] Data file: ${DATA_FILE} (persistent path configured: ${USING_VOLUME_PATH ? 'yes' : 'no'})`);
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
  const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
  try {
    mkdirSync(dirname(DATA_FILE), { recursive: true });
    const data = {
      subscriptions: Object.fromEntries(subscriptions.entries()),
      schedules: Object.fromEntries(schedules.entries()),
      scheduleUpdatedAt: Object.fromEntries(scheduleUpdatedAt.entries()),
      sentNotifications: Object.fromEntries(sentNotifications.entries())
    };
    writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
    renameSync(tmpFile, DATA_FILE);
  } catch (e) {
    try {
      if (existsSync(tmpFile)) unlinkSync(tmpFile);
    } catch (_) {}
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
        // Auto-rollover boss yang sudah melewati grace period 1 menit agar notifikasi terus berjalan saat web ditutup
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

// ---- Security & validation helpers ----
const CLOUD_KEY_PATTERN = /^[a-zA-Z0-9_-]{3,64}$/;

function isValidCloudKey(key) {
  return typeof key === 'string' && CLOUD_KEY_PATTERN.test(key);
}

function validateSubscription(sub) {
  if (!sub || typeof sub !== 'object') return null;
  if (typeof sub.endpoint !== 'string' || sub.endpoint.length > 1024) return null;
  let parsedUrl;
  try {
    parsedUrl = new URL(sub.endpoint);
  } catch (e) {
    return null;
  }
  if (parsedUrl.protocol !== 'https:') return null;
  if (!sub.keys || typeof sub.keys !== 'object') return null;
  if (typeof sub.keys.p256dh !== 'string' || !sub.keys.p256dh || sub.keys.p256dh.length > 256) return null;
  if (typeof sub.keys.auth !== 'string' || !sub.keys.auth || sub.keys.auth.length > 256) return null;
  const clean = {
    endpoint: sub.endpoint,
    keys: {
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth
    }
  };
  if (sub.expirationTime === null || (typeof sub.expirationTime === 'number' && Number.isFinite(sub.expirationTime))) {
    clean.expirationTime = sub.expirationTime;
  }
  return clean;
}

function extractRequestToken(req) {
  const headerToken = req.get('x-api-token');
  if (headerToken) return headerToken.trim();
  const authHeader = req.get('authorization') || '';
  if (/^Bearer\s+/i.test(authHeader)) return authHeader.replace(/^Bearer\s+/i, '').trim();
  return '';
}

function tokensMatch(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function createRateLimiter(maxRequests, windowMs = 60000) {
  const buckets = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    let entry = buckets.get(ip);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(ip, entry);
    }
    entry.count++;
    if (buckets.size > 1000) {
      for (const [k, v] of buckets.entries()) {
        if (now >= v.resetAt) buckets.delete(k);
      }
    }
    if (entry.count > maxRequests) {
      return res.status(429).json({ error: 'Too many requests, please try again later' });
    }
    next();
  };
}

const subscribeRateLimit = createRateLimiter(20, 60000);
const scheduleRateLimit = createRateLimiter(60, 60000);
const adminRateLimit = createRateLimiter(10, 60000);
const scanTimerRateLimit = createRateLimiter(15, 60000);

// ---- Gemini Vision OCR helpers ----
function stripDataUrlPrefix(input) {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  const match = trimmed.match(/^data:[^;]+;base64,([\s\S]+)$/i);
  return match ? match[1].replace(/\s+/g, '') : trimmed.replace(/\s+/g, '');
}

function normalizeScanTime(rawTime) {
  if (typeof rawTime !== 'string') return null;
  const trimmed = rawTime.trim();
  if (!trimmed) return null;

  if (/^(spawn|alive|ready|now|sekarang)$/i.test(trimmed)) {
    return '00:00:00';
  }

  // Format HH:MM:SS atau H:M:S
  let match = trimmed.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
  if (match) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    const s = Number(match[3]);
    if (h >= 0 && h <= 99 && m >= 0 && m <= 59 && s >= 0 && s <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return null;
  }

  // Format MM:SS -> 00:MM:SS
  match = trimmed.match(/^(\d{1,2}):(\d{1,2})$/);
  if (match) {
    const m = Number(match[1]);
    const s = Number(match[2]);
    if (m >= 0 && m <= 59 && s >= 0 && s <= 59) {
      return `00:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return null;
  }

  return null;
}

function parseJsonArrayFromModelText(text) {
  if (typeof text !== 'string') return null;
  // Hapus wrapper markdown ```json ... ``` dan whitespace di sekitarnya
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '');
  cleaned = cleaned.replace(/\s*```$/i, '');
  cleaned = cleaned.trim();

  try {
    const parsed = JSON.parse(cleaned);
    return Array.isArray(parsed) ? parsed : null;
  } catch (e) {
    // Fallback: cari blok array JSON pertama di dalam teks
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(cleaned.slice(start, end + 1));
        return Array.isArray(parsed) ? parsed : null;
      } catch (_) {}
    }
    // Log raw output untuk debugging di Railway
    console.warn('[ScanTimer] Failed to parse Gemini response as JSON array. Raw text (first 500 chars):', cleaned.slice(0, 500));
    return null;
  }
}

function sanitizeScanResults(rawItems, bossNames) {
  if (!Array.isArray(rawItems) || !Array.isArray(bossNames)) return [];
  const lookup = new Map();
  for (const name of bossNames) {
    const key = String(name).toLowerCase().replace(/\s+/g, ' ').trim();
    if (key && !lookup.has(key)) lookup.set(key, name);
  }
  const seen = new Set();
  const output = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const rawName = typeof item.name === 'string' ? item.name.toLowerCase().replace(/\s+/g, ' ').trim() : '';
    const canonicalName = lookup.get(rawName);
    if (!canonicalName || seen.has(canonicalName)) continue;
    const time = normalizeScanTime(item.time);
    if (!time) continue;
    seen.add(canonicalName);
    output.push({ name: canonicalName, time });
  }
  return output;
}

// ---- Express App ----
const app = express();
app.set('trust proxy', 1);
app.use(cors({
  origin(origin, callback) {
    return callback(null, isOriginAllowed(origin));
  },
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-API-Token', 'Authorization']
}));

const defaultJsonParser = express.json({ limit: '1mb' });
const scanJsonParser = express.json({ limit: '12mb' });
app.use((req, res, next) => {
  if (req.path === '/scan-timer') return scanJsonParser(req, res, next);
  return defaultJsonParser(req, res, next);
});

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Ukuran gambar terlalu besar. Kompres atau perkecil screenshot lalu coba lagi.' });
  }
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Body JSON tidak valid.' });
  }
  return next(err);
});

// Health check (tanpa membocorkan daftar nama cloudKey)
app.get('/health', (req, res) => {
  let totalSubscriptions = 0;
  for (const list of subscriptions.values()) totalSubscriptions += list.length;
  let totalBosses = 0;
  for (const sched of schedules.values()) totalBosses += sched.length;
  res.json({
    status: 'ok',
    subscriptionKeys: subscriptions.size,
    totalSubscriptions,
    scheduleKeys: schedules.size,
    totalBosses,
    persistence: USING_VOLUME_PATH ? 'volume' : 'local',
    uptime: process.uptime()
  });
});

// Get VAPID public key (for frontend)
app.get('/api/vapid-public-key', (req, res) => {
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

// Subscribe endpoint
app.post('/api/subscribe', subscribeRateLimit, async (req, res) => {
  try {
    const { subscription, cloudKey } = req.body || {};
    if (!isValidCloudKey(cloudKey)) {
      return res.status(400).json({ error: 'Invalid or missing cloudKey' });
    }
    const cleanSub = validateSubscription(subscription);
    if (!cleanSub) {
      return res.status(400).json({ error: 'Invalid subscription (https endpoint and keys.p256dh/auth required)' });
    }

    const list = subscriptions.get(cloudKey) || [];
    const existingIdx = list.findIndex(s => s.endpoint === cleanSub.endpoint);
    if (existingIdx >= 0) {
      list[existingIdx] = cleanSub;
    } else {
      if (list.length >= MAX_SUBSCRIPTIONS_PER_KEY) {
        return res.status(429).json({ error: 'Subscription limit reached for this key' });
      }
      list.push(cleanSub);
      console.log(`[Subscribe] New subscription for ${cloudKey} (total: ${list.length})`);
    }
    subscriptions.set(cloudKey, list);
    saveData();

    res.json({ success: true, count: list.length });
  } catch (e) {
    console.error('[Subscribe] Error:', e);
    res.status(500).json({ error: e.message });
  }
});

// Unsubscribe endpoint (hapus hanya device yang diminta; all: true wajib ADMIN_TOKEN)
app.delete('/api/subscribe', subscribeRateLimit, async (req, res) => {
  try {
    const { cloudKey, endpoint, all } = req.body || {};
    const key = cloudKey === undefined ? CLOUD_KEY : cloudKey;
    if (!isValidCloudKey(key)) {
      return res.status(400).json({ error: 'Invalid cloudKey' });
    }
    const list = subscriptions.get(key) || [];
    if (all === true) {
      if (!ADMIN_TOKEN || !tokensMatch(extractRequestToken(req), ADMIN_TOKEN)) {
        return res.status(403).json({ error: 'Valid ADMIN_TOKEN required to delete all subscriptions' });
      }
      subscriptions.delete(key);
    } else if (typeof endpoint === 'string' && endpoint.length > 0 && endpoint.length <= 1024) {
      const next = list.filter(s => s.endpoint !== endpoint);
      subscriptions.set(key, next);
      console.log(`[Unsubscribe] Removed 1 subscription for ${key} (remaining: ${next.length})`);
    } else {
      return res.status(400).json({ error: 'endpoint required' });
    }
    saveData();
    const remaining = (subscriptions.get(key) || []).length;
    res.json({ success: true, count: remaining });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Receive schedule from frontend
app.post('/api/schedule', scheduleRateLimit, async (req, res) => {
  try {
    if (WRITE_TOKEN && !tokensMatch(extractRequestToken(req), WRITE_TOKEN)) {
      return res.status(401).json({ error: 'Unauthorized: invalid API token' });
    }
    const { cloudKey, schedule, updatedAt } = req.body || {};
    const key = cloudKey === undefined ? CLOUD_KEY : cloudKey;
    if (!isValidCloudKey(key)) {
      return res.status(400).json({ error: 'Invalid cloudKey' });
    }
    if (!Array.isArray(schedule) || schedule.length > MAX_SCHEDULE_ITEMS) {
      return res.status(400).json({ error: `schedule must be an array (max ${MAX_SCHEDULE_ITEMS} items)` });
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
    const normalized = schedule
      .filter(b => b && typeof b.id === 'string' && b.id.trim().length > 0 && b.id.length <= 64)
      .map(b => {
        const id = b.id.trim();
        const meta = BOSS_META[id] || {};
        const boss = {
          id,
          name: (typeof b.name === 'string' && b.name.trim()) ? b.name.trim().slice(0, 64) : (meta.name || id),
          type: (b.type === 'MVP' || b.type === 'MINI') ? b.type : (meta.type || 'MVP'),
          element: (typeof b.element === 'string' && b.element.trim()) ? b.element.trim().slice(0, 32) : (meta.element || 'Neutral'),
          map: (typeof b.map === 'string' && b.map.trim()) ? b.map.trim().slice(0, 64) : (meta.map || 'Unknown'),
          targetTimestamp: Number(b.targetTimestamp)
        };
        advanceScheduleBoss(boss, now);
        return boss;
      })
      .filter(b => Number.isFinite(b.targetTimestamp) && b.targetTimestamp > 0);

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

// Test push endpoint (wajib ADMIN_TOKEN agar tidak bisa di-spam publik)
app.post('/api/test-push', adminRateLimit, async (req, res) => {
  try {
    if (!ADMIN_TOKEN) {
      return res.status(403).json({ error: 'ADMIN_TOKEN not configured on server' });
    }
    if (!tokensMatch(extractRequestToken(req), ADMIN_TOKEN)) {
      return res.status(401).json({ error: 'Unauthorized: invalid ADMIN_TOKEN' });
    }
    const { cloudKey, stage = 'spawn' } = req.body || {};
    const key = cloudKey === undefined ? CLOUD_KEY : cloudKey;
    if (!isValidCloudKey(key)) {
      return res.status(400).json({ error: 'Invalid cloudKey' });
    }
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
  if (!isValidCloudKey(key)) {
    return res.status(400).json({ error: 'Invalid cloudKey' });
  }
  const schedule = schedules.get(key) || [];
  res.json({ cloudKey: key, schedule });
});

// Get subscriptions count
app.get('/api/subscriptions/:cloudKey?', (req, res) => {
  const key = req.params.cloudKey || CLOUD_KEY;
  if (!isValidCloudKey(key)) {
    return res.status(400).json({ error: 'Invalid cloudKey' });
  }
  const subs = subscriptions.get(key) || [];
  res.json({ cloudKey: key, count: subs.length });
});

// Scan screenshot timer menggunakan Gemini Vision API
app.post('/scan-timer', scanTimerRateLimit, async (req, res) => {
  try {
    if (!GEMINI_API_KEY) {
      return res.status(503).json({ error: 'GEMINI_API_KEY belum dikonfigurasi di server.' });
    }

    const { imageBase64, mimeType, bossNames } = req.body || {};
    const cleanBase64 = stripDataUrlPrefix(imageBase64);
    if (!cleanBase64) {
      return res.status(400).json({ error: 'imageBase64 wajib diisi.' });
    }
    if (cleanBase64.length > MAX_SCAN_BASE64_LENGTH) {
      return res.status(413).json({ error: 'Ukuran gambar melebihi batas server. Gunakan gambar lebih kecil.' });
    }
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
      return res.status(400).json({ error: 'Format imageBase64 tidak valid.' });
    }

    let normalizedMime = typeof mimeType === 'string' && mimeType.trim()
      ? mimeType.trim().toLowerCase()
      : 'image/jpeg';
    if (!ALLOWED_SCAN_MIME_TYPES.has(normalizedMime)) {
      return res.status(400).json({ error: `mimeType tidak didukung: ${normalizedMime}` });
    }
    if (normalizedMime === 'image/jpg') normalizedMime = 'image/jpeg';

    if (!Array.isArray(bossNames) || bossNames.length === 0 || bossNames.length > 100) {
      return res.status(400).json({ error: 'bossNames harus berupa array berisi 1-100 nama boss.' });
    }
    const cleanBossNames = Array.from(new Set(
      bossNames
        .filter(n => typeof n === 'string')
        .map(n => n.trim().slice(0, 64))
        .filter(Boolean)
    ));
    if (cleanBossNames.length === 0) {
      return res.status(400).json({ error: 'bossNames tidak berisi nama boss yang valid.' });
    }

    const prompt = [
      'Kamu adalah OCR akurat untuk membaca screenshot daftar timer MVP & Mini Boss game Ragnarok Origin / RO Yggdrasil.',
      'Tugas: ekstrak daftar boss yang terlihat pada gambar beserta sisa waktunya.',
      '',
      `Daftar nama boss yang valid (bossNames): ${cleanBossNames.join(', ')}`,
      '',
      'Aturan ketat:',
      '1. Hanya sertakan boss yang benar-benar terlihat di gambar DAN cocok dengan salah satu nama di bossNames. Gunakan ejaan nama persis seperti di bossNames.',
      '2. Abaikan boss yang tidak terlihat di gambar atau tidak memiliki timer/status respawn yang jelas.',
      '3. Format sisa waktu WAJIB "HH:MM:SS" (contoh: "02:15:09", "00:04:30"). Jika tertulis "MM:SS", konversi menjadi "00:MM:SS". Jika tertulis "1h 5m 20s" atau "1j 5m", konversi ke "HH:MM:SS".',
      '4. Jika status menunjukkan sudah spawn / "SPAWN" / "Alive" / "00:00:00", gunakan "00:00:00".',
      '5. Jangan duplikat nama boss.',
      '6. Kembalikan HANYA JSON array murni dengan struktur: [{ "name": "...", "time": "HH:MM:SS" }]. Jika tidak ada yang cocok, kembalikan [].'
    ].join('\n');

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

    let geminiRes;
    try {
      geminiRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_API_KEY
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: normalizedMime,
                    data: cleanBase64
                  }
                }
              ]
            }
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  time: { type: 'STRING' }
                },
                required: ['name', 'time']
              }
            }
          }
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!geminiRes.ok) {
      const errBody = await geminiRes.text().catch(() => '');
      console.error(`[ScanTimer] Gemini API error (${geminiRes.status}):`, errBody.slice(0, 400));
      if (geminiRes.status === 429) {
        return res.status(429).json({ error: 'QUOTA_EXCEEDED: Kuota atau rate limit Gemini API tercapai. Coba beberapa saat lagi.' });
      }
      if (geminiRes.status === 401 || geminiRes.status === 403) {
        return res.status(502).json({ error: 'AUTH_FAILED: GEMINI_API_KEY ditolak oleh Google API. Periksa konfigurasi key di server.' });
      }
      if (geminiRes.status === 400) {
        return res.status(400).json({ error: 'BAD_REQUEST: Permintaan ke Gemini API tidak valid (gambar rusak/format salah).' });
      }
      return res.status(502).json({ error: `Gemini API mengembalikan error HTTP ${geminiRes.status}.` });
    }

    const geminiJson = await geminiRes.json();
    const parts = geminiJson?.candidates?.[0]?.content?.parts;
    const rawText = Array.isArray(parts)
      ? parts.map(p => (typeof p?.text === 'string' ? p.text : '')).join('\n')
      : '';

    if (!rawText.trim()) {
      const finishReason = geminiJson?.candidates?.[0]?.finishReason || 'unknown';
      console.warn('[ScanTimer] Empty Gemini response, finishReason:', finishReason);
      return res.status(502).json({ error: `AI tidak mengembalikan hasil (status: ${finishReason}).` });
    }

    const parsedArray = parseJsonArrayFromModelText(rawText);
    if (!parsedArray) {
      // Error sudah di-log di parseJsonArrayFromModelText
      return res.status(502).json({ error: 'Format respons AI tidak valid (bukan JSON array). Coba ulangi dengan screenshot lebih jelas.' });
    }

    const results = sanitizeScanResults(parsedArray, cleanBossNames);
    console.log(`[ScanTimer] Parsed ${results.length} boss timer(s) via ${GEMINI_MODEL}`);
    return res.json(results);
  } catch (e) {
    if (e && e.name === 'AbortError') {
      return res.status(504).json({ error: 'Permintaan ke Gemini API timeout. Coba lagi.' });
    }
    console.error('[ScanTimer] Error:', e);
    return res.status(500).json({ error: 'Gagal memproses scan gambar di server.' });
  }
});

// Start server
loadData();

let cloudSyncTimer = null;
let schedulerTimer = null;
let isShuttingDown = false;

const server = app.listen(PORT, () => {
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
║  POST /scan-timer                - AI Vision timer OCR   ║
║                                                          ║
║  Scheduler: Every 5s checking 5m/spawn windows           ║
║  Cloud Sync: Every 2m pulling from GAS                   ║
╚══════════════════════════════════════════════════════════╝
  `);

  // Sinkronisasi awal dari GAS & jadwal berkala agar tetap akurat meski web ditutup
  syncScheduleFromCloud(CLOUD_KEY);
  cloudSyncTimer = setInterval(() => syncScheduleFromCloud(CLOUD_KEY), CLOUD_SYNC_INTERVAL_MS);

  // Start scheduler (every 5 seconds)
  schedulerTimer = setInterval(checkAndSendNotifications, SCHEDULER_INTERVAL_MS);
  console.log('[Scheduler] Started (5s interval) + Cloud sync (2m interval)');
});

// Graceful shutdown (SIGINT local & SIGTERM Railway/Docker)
function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\n[Server] Received ${signal}, shutting down...`);
  if (cloudSyncTimer) clearInterval(cloudSyncTimer);
  if (schedulerTimer) clearInterval(schedulerTimer);
  saveData();
  const forceExitTimer = setTimeout(() => process.exit(0), 5000);
  if (typeof forceExitTimer.unref === 'function') forceExitTimer.unref();
  server.close(() => {
    clearTimeout(forceExitTimer);
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));