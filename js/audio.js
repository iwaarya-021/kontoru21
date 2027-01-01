// ========== AUDIO / SOUND ==========
// Audio context & suara (beep, milestone, chime)

import { state } from './state.js';

let sharedAudioCtx = null;

/**
 * Get or create shared AudioContext
 */
export function getAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
  if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume().catch(() => {});
  return sharedAudioCtx;
}

/**
 * Countdown beep (detik terakhir ≤ 10)
 */
export function playCountdownBeep(remSec) {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc1.type = "square";
    osc2.type = "sawtooth";
    const baseFreq = remSec <= 3 ? 1318.51 : 1046.50;
    osc1.frequency.setValueAtTime(baseFreq, now);
    osc2.frequency.setValueAtTime(baseFreq * 1.5, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.45, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc1.connect(gain); osc2.connect(gain); gain.connect(ctx.destination);
    osc1.start(now); osc2.start(now);
    osc1.stop(now + 0.25); osc2.stop(now + 0.25);
  } catch (e) {}
}

/**
 * Milestone alarm (5 menit / 2 menit sebelum spawn)
 * stage: 5 untuk 5 menit, 2 untuk 2 menit
 */
export function playMilestoneAlarm(stage) {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pulses = stage === 2 ? [0, 0.24, 0.48] : [0, 0.28];
    pulses.forEach((offset, idx) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = "square"; osc2.type = "triangle";
      const freq = stage === 2 ? (987.77 + idx * 165) : (880 + idx * 166.5);
      osc1.frequency.setValueAtTime(freq, now + offset);
      osc2.frequency.setValueAtTime(freq * 2, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.48, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.22);
      osc1.connect(gain); osc2.connect(gain); gain.connect(ctx.destination);
      osc1.start(now + offset); osc2.start(now + offset);
      osc1.stop(now + offset + 0.23); osc2.stop(now + offset + 0.23);
    });
  } catch (e) {}
}

/**
 * Chime saat boss spawn (00:00)
 */
export function playChime() {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc1.type = "square"; osc2.type = "sawtooth";
    osc1.frequency.setValueAtTime(880.0, now);
    osc1.frequency.setValueAtTime(1174.66, now + 0.14);
    osc1.frequency.setValueAtTime(1567.98, now + 0.28);
    osc2.frequency.setValueAtTime(1318.51, now);
    osc2.frequency.setValueAtTime(1567.98, now + 0.14);
    osc2.frequency.setValueAtTime(2093.0, now + 0.28);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.55, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc1.connect(gain); osc2.connect(gain); gain.connect(ctx.destination);
    osc1.start(now); osc2.start(now);
    osc1.stop(now + 0.74); osc2.stop(now + 0.74);
  } catch (e) {}
}

/**
 * Toggle sound ON/OFF
 */
export function toggleSound() {
  state.soundEnabled = !state.soundEnabled;
  updateSoundButtonUI();
  // Trigger cloud sync untuk simpan preferensi suara
  import('./cloud.js').then(m => { m.markLocalChange(); m.triggerCloudSync(); });
  if (state.soundEnabled) { getAudioContext(); playChime(); }
}

/**
 * Update sound button UI
 */
export function updateSoundButtonUI() {
  const btn = document.getElementById("soundToggleBtn");
  const icon = document.getElementById("soundIcon");
  const label = document.getElementById("soundLabel");
  if (!btn || !icon || !label) return;
  if (state.soundEnabled) {
    icon.textContent = "🔔"; label.textContent = "Suara ON";
    btn.className = "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition active:scale-95 bg-slate-800/90 border-slate-700 text-emerald-400 hover:bg-slate-800";
  } else {
    icon.textContent = "🔕"; label.textContent = "Suara OFF";
    btn.className = "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition active:scale-95 bg-slate-900 border-slate-800 text-slate-400 hover:bg-slate-800";
  }
}