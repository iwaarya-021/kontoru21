// ========== KONFIGURASI & KONSTANTA ==========
// File ini hanya berisi konstanta immutable — tidak boleh di-mutate oleh modul lain

// --- Cloud (Google Apps Script) ---
export const CLOUD_WEBAPP_URL = "https://script.google.com/macros/s/AKfycbw78sQ4pjtDRl-Wk2H3rLgOHcwm_ckumgmuEaVr-w_AbJcaVY7RBeemdTydeoWDnZ3T/exec";
export const CLOUD_KEY = "roy_yggdrasil_ch1";
export const CLOUD_SYNC_ENABLED_DEFAULT = true;

// --- Push Notifikasi (Railway) ---
export const PUSH_VAPID_PUBLIC_KEY = "BAswVhVN0qZvM7xCyhn4nunzatLxWHyabydSFtmdArMBkzdM7Aiv6Wd2UzB7YYEhEdQwn0DRCHhQ_rQEmms97xo";
export const PUSH_SERVER_URL = "https://kontoru21-production.up.railway.app";

// --- Timer & App ---
export const GRACE_PERIOD_MS = 1 * 60 * 1000; // 1 menit grace window setelah spawn
export const APP_BASE_URL = window.location.href.split('?')[0].split('#')[0];

// --- Auto-sync constants ---
export const AUTO_SYNC_COOLDOWN_MS = 10000;
export const LOCAL_CHANGE_GUARD_MS = 4000;
export const AUTO_SYNC_POLL_INTERVAL_MS = 45000;
export const CLOUD_PUSH_DEBOUNCE_MS = 350;

// --- Database Boss: 6 MVP (Respawn 4 Jam) & 6 Mini (Respawn 3 Jam) ---
export const INITIAL_BOSSES = [
  // MVP (4 Jam = 14.400 detik)
  { id: "eddga", name: "Eddga", type: "MVP", level: 25, race: "Brute", element: "Fire", size: "L", map: "Payon East Forest", initialSec: 2 * 3600 + 27 * 60 + 23 },
  { id: "phreeoni", name: "Phreeoni", type: "MVP", level: 25, race: "Brute", element: "Neutral", size: "L", map: "Sograt Desert", initialSec: 2 * 3600 + 42 * 60 + 15 },
  { id: "maya", name: "Maya", type: "MVP", level: 35, race: "Insect", element: "Earth", size: "M", map: "Ant Cavern", initialSec: 2 * 3600 + 53 * 60 + 12 },
  { id: "kraken", name: "Kraken", type: "MVP", level: 32, race: "Fish", element: "Water", size: "L", map: "Underwater Cave", initialSec: 3 * 3600 + 18 * 60 + 2 },
  { id: "mistress", name: "Mistress", type: "MVP", level: 25, race: "Insect", element: "Wind", size: "S", map: "Mjolnir Mountains", initialSec: 3 * 3600 + 29 * 60 + 14 },
  { id: "pharaoh", name: "Pharaoh", type: "MVP", level: 40, race: "Demi-Human", element: "Shadow", size: "M", map: "Sphinx Cavern", initialSec: 1 * 3600 + 20 * 60 + 55 },

  // Mini (3 Jam = 10.800 detik)
  { id: "dragonfly", name: "Dragon Fly", type: "MINI", level: 25, race: "Insect", element: "Wind", size: "S", map: "Sograt Desert", initialSec: 2 * 3600 + 30 * 60 + 59 },
  { id: "eclipse", name: "Eclipse", type: "MINI", level: 25, race: "Brute", element: "Neutral", size: "S", map: "Prontera South Gate", initialSec: 2 * 3600 + 35 * 60 + 3 },
  { id: "deviling", name: "Deviling", type: "MINI", level: 35, race: "Demon", element: "Shadow", size: "M", map: "Prontera West Gate", initialSec: 2 * 3600 + 41 * 60 + 7 },
  { id: "ghostring", name: "Ghostring", type: "MINI", level: 32, race: "Demon", element: "Ghost", size: "S", map: "Treasure Ship", initialSec: 1 * 3600 + 2 * 60 + 45 },
  { id: "angeling", name: "Angeling", type: "MINI", level: 40, race: "Angel", element: "Holy", size: "M", map: "Prontera South Gate", initialSec: 1 * 3600 + 12 * 60 + 23 },
  { id: "mastering", name: "Mastering", type: "MINI", level: 25, race: "Plant", element: "Water", size: "M", map: "Labyrinth Forest", initialSec: 1 * 3600 + 21 * 60 + 40 }
];

// --- Gaya warna & ikon elemen ---
export const ELEMENT_STYLES = {
  Fire:    { bg: "bg-rose-500/20 text-rose-300 border-rose-500/40", icon: "🔥" },
  Neutral: { bg: "bg-slate-600/35 text-slate-200 border-slate-500/40", icon: "⚪" },
  Earth:   { bg: "bg-amber-600/25 text-amber-300 border-amber-500/40", icon: "⛰️" },
  Water:   { bg: "bg-sky-500/20 text-sky-300 border-sky-500/40", icon: "💧" },
  Wind:    { bg: "bg-teal-500/20 text-teal-300 border-teal-500/40", icon: "🌀" },
  Poison:  { bg: "bg-lime-500/20 text-lime-300 border-lime-500/40", icon: "☣️" },
  Holy:    { bg: "bg-yellow-400/20 text-yellow-200 border-yellow-400/40", icon: "✨" },
  Shadow:  { bg: "bg-purple-500/25 text-purple-300 border-purple-500/40", icon: "💀" },
  Ghost:   { bg: "bg-indigo-500/25 text-indigo-300 border-indigo-400/40", icon: "👻" },
  Undead:  { bg: "bg-violet-500/20 text-violet-300 border-violet-500/40", icon: "☠️" }
};

// --- Counter elemen (>100% dmg) berdasarkan tabel elemen in-game RO Yggdrasil ---
export const ELEMENT_COUNTERS = {
  Neutral: [{ element: "Fire", pct: 100 }, { element: "Earth", pct: 100 }, { element: "Neutral", pct: 100 }, { element: "Shadow", pct: 125 }],
  Fire:    [{ element: "Neutral", pct: 100 }, { element: "Water", pct: 125 }, { element: "Poison", pct: 110 }],
  Water:   [{ element: "Earth", pct: 100 }, { element: "Neutral", pct: 100 }, { element: "Wind", pct: 125 }, { element: "Poison", pct: 110 }],
  Wind:    [{ element: "Earth", pct: 125 }, { element: "Poison", pct: 110 }],
  Earth:   [{ element: "Fire", pct: 125 }, { element: "Poison", pct: 110 }],
  Poison:  [{ element: "Fire", pct: 110 }, { element: "Ghost", pct: 105 }, { element: "Undead", pct: 105 }],
  Holy:    [{ element: "Neutral", pct: 100 }, { element: "Shadow", pct: 125 }, { element: "Undead", pct: 125 }],
  Shadow:  [{ element: "Holy", pct: 120 }, { element: "Earth", pct: 110 }],
  Ghost:   [{ element: "Fire", pct: 100 }, { element: "Earth", pct: 100 }, { element: "Neutral", pct: 100 }, { element: "Ghost", pct: 120 }, { element: "Wind", pct: 110 }],
  Undead:  [{ element: "Holy", pct: 120 }, { element: "Water", pct: 110 }]
};

// --- Ikon PNG lokal untuk setiap Boss (fallback ke ilustrasi SVG jika gagal dimuat) ---
export const BOSS_ICONS = {
  eddga: "/icons/eddga.png",
  phreeoni: "/icons/phreeoni.png",
  maya: "/icons/maya.png",
  kraken: "/icons/kraken.png",
  mistress: "/icons/mistress.png",
  pharaoh: "/icons/pharaoh.png",
  dragonfly: "/icons/dragon_fly.png",
  eclipse: "/icons/eclipse.png",
  deviling: "/icons/deviling.png",
  ghostring: "/icons/ghostring.png",
  angeling: "/icons/angeling.png",
  mastering: "/icons/mastering.png"
};

// --- Ilustrasi potret karakter khas untuk setiap MVP & Mini RO Yggdrasil ---
export function getBossIllustrationSVG(id) {
  switch (id) {
    case "eddga": return `<svg viewBox="0 0 80 80" class="w-full h-full"><defs><linearGradient id="bg-eddga" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#86efac"/><stop offset="100%" stop-color="#15803d"/></linearGradient></defs><rect width="80" height="80" fill="url(#bg-eddga)"/><circle cx="22" cy="24" r="9" fill="#ea580c" stroke="#431407" stroke-width="2"/><circle cx="58" cy="24" r="9" fill="#ea580c" stroke="#431407" stroke-width="2"/><ellipse cx="40" cy="43" rx="22" ry="20" fill="#f97316" stroke="#431407" stroke-width="2.2"/><path d="M27 52 Q40 61 53 52 L50 62 Q40 66 30 62 Z" fill="#fff7ed"/><path d="M35 24 L40 31 L45 24 M21 38 L29 40 M59 38 L51 40" stroke="#431407" stroke-width="2.5" stroke-linecap="round" fill="none"/><path d="M28 38 L35 40 M52 38 L45 40" stroke="#1c1917" stroke-width="3" stroke-linecap="round"/><polygon points="37,44 43,44 40,48" fill="#7c2d12"/><path d="M42 50 L24 58" stroke="#78350f" stroke-width="3" stroke-linecap="round"/><ellipse cx="22" cy="57" rx="4.5" ry="5.5" fill="#d97706" stroke="#451a03" stroke-width="1.5"/></svg>`;
    case "phreeoni": return `<svg viewBox="0 0 80 80" class="w-full h-full"><defs><linearGradient id="bg-phree" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fde68a"/><stop offset="100%" stop-color="#d97706"/></linearGradient></defs><rect width="80" height="80" fill="url(#bg-phree)"/><path d="M33 21 L28 11 M40 20 L40 9 M47 21 L52 11" stroke="#16a34a" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="40" cy="45" rx="24" ry="22" fill="#f472b6" stroke="#831843" stroke-width="2"/><ellipse cx="32" cy="29" rx="5" ry="3.2" fill="#ffffff" stroke="#831843" stroke-width="1.2"/><circle cx="32" cy="29" r="2" fill="#15803d"/><ellipse cx="48" cy="29" rx="5" ry="3.2" fill="#ffffff" stroke="#831843" stroke-width="1.2"/><circle cx="48" cy="29" r="2" fill="#15803d"/><rect x="21" y="36" width="38" height="17" rx="8" fill="#fef3c7" stroke="#831843" stroke-width="2"/><path d="M27 36 V53 M33 36 V53 M40 36 V53 M47 36 V53 M53 36 V53" stroke="#92400e" stroke-width="1.8"/></svg>`;
    case "maya": return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#b45309"/><circle cx="40" cy="40" r="36" fill="#fef3c7" opacity="0.15"/><path d="M28 24 Q20 12 16 14 M52 24 Q60 12 64 14" stroke="#422006" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M20 42 Q20 20 40 20 Q60 20 60 42 Z" fill="#65a30d" stroke="#365314" stroke-width="2"/><ellipse cx="29" cy="29" rx="6" ry="4.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.5"/><ellipse cx="51" cy="29" rx="6" ry="4.5" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.5"/><circle cx="40" cy="46" r="14" fill="#fde68a" stroke="#78350f" stroke-width="1.8"/><circle cx="35" cy="45" r="2.2" fill="#451a03"/><circle cx="45" cy="45" r="2.2" fill="#451a03"/><path d="M37 51 Q40 54 43 51" stroke="#b91c1c" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>`;
    case "kraken": return `<svg viewBox="0 0 80 80" class="w-full h-full"><defs><linearGradient id="bg-kraken" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#0369a1"/></linearGradient></defs><rect width="80" height="80" fill="url(#bg-kraken)"/><path d="M24 38 L40 12 L56 38 Z" fill="#fde68a" stroke="#78350f" stroke-width="2" stroke-linejoin="round"/><ellipse cx="40" cy="28" rx="3.5" ry="5.5" fill="#fef08a" stroke="#78350f" stroke-width="1.5"/><line x1="40" y1="24" x2="40" y2="32" stroke="#451a03" stroke-width="1.8"/><rect x="23" y="36" width="34" height="19" rx="9" fill="#fef3c7" stroke="#78350f" stroke-width="2"/><ellipse cx="33" cy="45" rx="5" ry="4" fill="#1e293b"/><circle cx="33" cy="45" r="2" fill="#facc15"/><ellipse cx="47" cy="45" rx="5" ry="4" fill="#1e293b"/><circle cx="47" cy="45" r="2" fill="#facc15"/><path d="M22 55 Q40 62 58 55" stroke="#92400e" stroke-width="5" stroke-linecap="round" fill="none"/></svg>`;
    case "mistress": return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#4d7c0f"/><ellipse cx="18" cy="44" rx="13" ry="6" transform="rotate(-20 18 44)" fill="#f472b6" opacity="0.85"/><ellipse cx="62" cy="44" rx="13" ry="6" transform="rotate(20 62 44)" fill="#f472b6" opacity="0.85"/><line x1="33" y1="25" x2="29" y2="15" stroke="#fde047" stroke-width="2.5"/><line x1="47" y1="25" x2="51" y2="15" stroke="#fde047" stroke-width="2.5"/><circle cx="29" cy="14" r="4" fill="#fef08a" stroke="#ca8a04" stroke-width="1.2"/><circle cx="51" cy="14" r="4" fill="#fef08a" stroke="#ca8a04" stroke-width="1.2"/><circle cx="40" cy="41" r="16" fill="#fde68a" stroke="#854d0e" stroke-width="2"/><ellipse cx="33" cy="41" rx="4.5" ry="5.5" fill="#db2777"/><ellipse cx="47" cy="41" rx="4.5" ry="5.5" fill="#db2777"/><polygon points="40,28 43,32 40,36 37,32" fill="#e11d48"/></svg>`;
    case "pharaoh": return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#92400e"/><path d="M21 56 L26 22 Q40 14 54 22 L59 56 Z" fill="#1e3a8a" stroke="#facc15" stroke-width="2"/><path d="M24 30 H56 M23 38 H57 M22 46 H58" stroke="#facc15" stroke-width="2"/><path d="M30 32 H50 V48 Q40 56 30 48 Z" fill="#a16207" stroke="#451a03" stroke-width="1.5"/><line x1="33" y1="39" x2="38" y2="40" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round"/><line x1="47" y1="39" x2="42" y2="40" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round"/><rect x="38" y="51" width="4" height="11" rx="1.5" fill="#facc15"/></svg>`;
    case "dragonfly": return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#d97706"/><ellipse cx="22" cy="27" rx="14" ry="5.5" transform="rotate(-25 22 27)" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/><ellipse cx="58" cy="27" rx="14" ry="5.5" transform="rotate(25 58 27)" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/><ellipse cx="40" cy="46" rx="14" ry="17" fill="#4d7c0f" stroke="#1a2e05" stroke-width="2"/><circle cx="33" cy="37" r="8" fill="#d1fae5" stroke="#065f46" stroke-width="1.8"/><circle cx="47" cy="37" r="8" fill="#d1fae5" stroke="#065f46" stroke-width="1.8"/><rect x="38" y="48" width="4" height="7" rx="2" fill="#f472b6"/></svg>`;
    case "eclipse": return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#16a34a"/><path d="M31 34 L21 12 Q29 14 36 31 Z" fill="#e0f2fe" stroke="#3b82f6" stroke-width="1.8"/><path d="M49 34 L59 12 Q51 14 44 31 Z" fill="#e0f2fe" stroke="#3b82f6" stroke-width="1.8"/><ellipse cx="40" cy="47" rx="20" ry="16" fill="#f0f9ff" stroke="#3b82f6" stroke-width="2"/><circle cx="33" cy="46" r="2.8" fill="#ef4444"/><circle cx="47" cy="46" r="2.8" fill="#ef4444"/><path d="M38 51 Q40 53 42 51" stroke="#64748b" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>`;
    case "deviling": return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#312e81"/><path d="M21 38 L8 28 L12 42 L18 45 Z" fill="#581c87" stroke="#3b0764" stroke-width="1.5"/><path d="M59 38 L72 28 L68 42 L62 45 Z" fill="#581c87" stroke="#3b0764" stroke-width="1.5"/><path d="M40 22 Q58 26 58 46 Q58 60 40 60 Q22 60 22 46 Q22 26 40 22 Z" fill="#7e22ce" stroke="#3b0764" stroke-width="2"/><polygon points="28,41 37,44 31,48" fill="#1e1b4b"/><polygon points="52,41 43,44 49,48" fill="#1e1b4b"/><path d="M36 52 Q40 55 44 52" stroke="#1e1b4b" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
    case "ghostring": return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#1e293b"/><path d="M40 16 Q54 32 56 54 L48 58 L40 54 L32 58 L24 54 Q26 32 40 16 Z" fill="#cbd5e1" stroke="#64748b" stroke-width="2"/><ellipse cx="34" cy="39" rx="4" ry="2.6" transform="rotate(-12 34 39)" fill="#334155"/><ellipse cx="46" cy="39" rx="4" ry="2.6" transform="rotate(12 46 39)" fill="#334155"/><path d="M36 48 Q40 45 44 48" stroke="#334155" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>`;
    case "angeling": return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#15803d"/><path d="M22 38 Q10 28 13 42 Q17 46 23 44 Z" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"/><path d="M58 38 Q70 28 67 42 Q63 46 57 44 Z" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"/><path d="M40 25 Q58 29 58 48 Q58 61 40 61 Q22 61 22 48 Q22 29 40 25 Z" fill="#fda4af" stroke="#e11d48" stroke-width="1.8"/><ellipse cx="40" cy="22" rx="12" ry="3.2" fill="none" stroke="#facc15" stroke-width="3"/><circle cx="33" cy="43" r="2.6" fill="#1e293b"/><circle cx="47" cy="43" r="2.6" fill="#1e293b"/><path d="M36 49 Q38 52 40 49 Q42 52 44 49" stroke="#9f1239" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>`;
    case "mastering":
    default: return `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#166534"/><path d="M40 24 Q59 28 59 48 Q59 61 40 61 Q21 61 21 48 Q21 28 40 24 Z" fill="#fb7185" stroke="#9f1239" stroke-width="2"/><polygon points="31,25 34,15 40,21 46,15 49,25" fill="#facc15" stroke="#a16207" stroke-width="1.5"/><line x1="30" y1="39" x2="36" y2="41" stroke="#1e293b" stroke-width="2.4" stroke-linecap="round"/><line x1="50" y1="39" x2="44" y2="41" stroke="#1e293b" stroke-width="2.4" stroke-linecap="round"/><circle cx="33" cy="44" r="2.3" fill="#1e293b"/><circle cx="47" cy="44" r="2.3" fill="#1e293b"/><path d="M31 50 Q36 47 40 50 Q44 47 49 50" stroke="#1e293b" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
  }
}