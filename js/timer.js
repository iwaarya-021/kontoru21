// ========== TIMER CORE LOGIC ==========
// Logika timer murni (deterministik) — tidak bergantung pada DOM atau state lain
// Dipakai oleh: cloud.js, ui.js, scan.js, main.js

import { GRACE_PERIOD_MS } from './config.js';

/**
 * Mengembalikan respawn interval dalam ms berdasarkan tipe boss
 * MVP = 4 jam, Mini = 3 jam
 */
export function getBossRespawnMs(boss) {
  return (boss.type === "MVP" ? 4 : 3) * 3600 * 1000;
}

/**
 * Memajukan timer boss secara deterministik berdasarkan siklus respawn + grace period 1 menit.
 * Hasil selalu sama di semua device tanpa drift waktu dan tanpa double-counting.
 * 
 * @param {Object} boss - Boss object dengan targetTimestamp, gracePeriodStart
 * @param {number} now - Current timestamp (Date.now())
 * @returns {{changed: boolean, cycled: boolean}} - changed: apakah ada perubahan, cycled: apakah boss melewati siklus penuh
 */
export function advanceBossIfExpired(boss, now) {
  const respawnMs = getBossRespawnMs(boss);
  const cycleMs = respawnMs + GRACE_PERIOD_MS;
  const targetTs = Number(boss.targetTimestamp);
  
  if (!Number.isFinite(targetTs) || targetTs <= 0) {
    return { changed: false, cycled: false };
  }

  // Belum waktunya spawn
  if (now < targetTs) {
    const changed = boss.gracePeriodStart !== null;
    boss.gracePeriodStart = null;
    return { changed, cycled: false };
  }

  // Masih dalam jendela grace period [targetTs, targetTs + GRACE_PERIOD_MS)
  if (now < targetTs + GRACE_PERIOD_MS) {
    const changed = boss.gracePeriodStart !== targetTs;
    boss.gracePeriodStart = targetTs;
    return { changed, cycled: false };
  }

  // Melewati grace period (mis. web sempat ditutup beberapa jam/hari)
  const missedCycles = Math.floor((now - targetTs - GRACE_PERIOD_MS) / cycleMs) + 1;
  boss.targetTimestamp = targetTs + missedCycles * cycleMs;
  
  if (now >= boss.targetTimestamp && now < boss.targetTimestamp + GRACE_PERIOD_MS) {
    boss.gracePeriodStart = boss.targetTimestamp;
  } else {
    boss.gracePeriodStart = null;
  }
  
  return { changed: true, cycled: true };
}

/**
 * Mengembalikan sisa detik effectif untuk boss (untuk display)
 * @param {Object} boss - Boss object
 * @param {number} now - Current timestamp
 * @returns {number} Sisa detik (>= 0)
 */
export function getEffectiveRemainingSec(boss, now = Date.now()) {
  return Math.max(0, Math.floor((boss.targetTimestamp - now) / 1000));
}

// Re-export GRACE_PERIOD_MS untuk kemudahan import
export { GRACE_PERIOD_MS };