// ========== SCAN SS TIMER (AI Vision) ==========
// Lazy-loaded saat user buka modal scan

import { PUSH_SERVER_URL, INITIAL_BOSSES } from './config.js';
import { state } from './state.js';
import { getEffectiveRemainingSec } from './timer.js';
import { markLocalChange, pushToCloud } from './cloud.js';

const SCAN_MAX_DIMENSION = 1280;
const SCAN_MAX_BASE64_CHARS = 2 * 1024 * 1024; // ~1.5MB JPEG
const SCAN_REQUEST_TIMEOUT_MS = 35000;
const SCAN_JPEG_QUALITY = 0.85;

export function revokeScanPreviewUrl() {
  if (state.scanPreviewObjectUrl) {
    URL.revokeObjectURL(state.scanPreviewObjectUrl);
    state.scanPreviewObjectUrl = null;
  }
}

export function setScanModalState(stateName, message = "") {
  const modal = document.getElementById("scanModal");
  const previewWrap = document.getElementById("scanPreviewWrap");
  const loadingBox = document.getElementById("scanLoadingBox");
  const loadingText = document.getElementById("scanLoadingText");
  const errorBox = document.getElementById("scanErrorBox");
  const resultsSection = document.getElementById("scanResultsSection");
  const footerLoading = document.getElementById("scanModalFooterLoading");
  const footerError = document.getElementById("scanModalFooterError");
  const footerResults = document.getElementById("scanModalFooterResults");

  if (!modal) return;
  modal.classList.add("open");

  if (previewWrap) previewWrap.style.display = document.getElementById("scanPreviewImg")?.src ? "flex" : "none";
  if (loadingBox) loadingBox.style.display = stateName === "loading" ? "flex" : "none";
  if (loadingText && stateName === "loading" && message) loadingText.textContent = message;
  if (errorBox) {
    errorBox.style.display = stateName === "error" ? "block" : "none";
    errorBox.textContent = stateName === "error" ? (message || "Gagal memindai screenshot.") : "";
  }
  if (resultsSection) resultsSection.style.display = stateName === "results" ? "block" : "none";
  if (footerLoading) footerLoading.style.display = stateName === "loading" ? "grid" : "none";
  if (footerError) footerError.style.display = stateName === "error" ? "grid" : "none";
  if (footerResults) footerResults.style.display = stateName === "results" ? "grid" : "none";
}

export function closeScanModal() {
  state.scanRequestSeq++;
  if (state.scanAbortController) {
    state.scanAbortController.abort();
    state.scanAbortController = null;
  }
  const modal = document.getElementById("scanModal");
  if (modal) modal.classList.remove("open");
  const img = document.getElementById("scanPreviewImg");
  if (img) img.removeAttribute("src");
  revokeScanPreviewUrl();
  state.scanDetectedItems = [];
  const fileInput = document.getElementById("scanImageInput");
  if (fileInput) fileInput.value = "";
}

export function triggerScanImageUpload() {
  if (!state.isOnlineReady) {
    alert("Aplikasi belum terhubung ke cloud. Silakan tunggu atau klik Coba Lagi.");
    return;
  }
  const input = document.getElementById("scanImageInput");
  if (input) {
    input.value = "";
    input.click();
  }
}

export function handleScanImageFileChange(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  processScanImageFile(file);
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Gambar tidak dapat dibaca. Gunakan format PNG/JPG/WEBP."));
    img.src = src;
  });
}

function canvasToJpegBase64(img, maxDim, quality) {
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDim || height > maxDim) {
    const scale = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const commaIdx = dataUrl.indexOf(",");
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

async function compressImageFileToBase64(file) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    let base64 = canvasToJpegBase64(img, SCAN_MAX_DIMENSION, SCAN_JPEG_QUALITY);
    if (base64.length > SCAN_MAX_BASE64_CHARS) {
      // Jika masih terlalu besar, coba kompres lebih agresif (quality 0.7)
      base64 = canvasToJpegBase64(img, SCAN_MAX_DIMENSION, 0.7);
    }
    return { imageBase64: base64, mimeType: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function parseHMSString(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  if (h < 0 || h > 99 || m < 0 || m > 59 || s < 0 || s > 59) return null;
  return h * 3600 + m * 60 + s;
}

function normalizeHMSInput(value) {
  const total = parseHMSString(value);
  if (total === null) return null;
  const h = String(Math.floor(total / 3600)).padStart(2, "0");
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export function renderScanResults(items) {
  const listEl = document.getElementById("scanResultsList");
  const countEl = document.getElementById("scanResultsCount");
  const emptyBox = document.getElementById("scanEmptyBox");
  const applyBtn = document.getElementById("scanApplyBtn");
  const offsetInput = document.getElementById("scanOffsetInput");

  if (!listEl || !countEl || !emptyBox || !applyBtn) return;

  state.scanDetectedItems = Array.isArray(items) ? items : [];
  listEl.innerHTML = "";
  if (offsetInput) offsetInput.value = "0";

  const bossByName = new Map(state.bosses.map(b => [b.name.toLowerCase(), b]));
  const validItems = state.scanDetectedItems.filter(item =>
    item && typeof item.name === "string" && bossByName.has(item.name.trim().toLowerCase())
  );

  countEl.textContent = `${validItems.length} boss terdeteksi`;

  if (validItems.length === 0) {
    emptyBox.style.display = "block";
    listEl.style.display = "none";
    applyBtn.disabled = true;
    return;
  }

  emptyBox.style.display = "none";
  listEl.style.display = "flex";
  applyBtn.disabled = false;

  validItems.forEach((item, idx) => {
    const boss = bossByName.get(item.name.trim().toLowerCase());
    const row = document.createElement("div");
    row.className = "scan-result-row";
    row.dataset.bossId = boss.id;

    const left = document.createElement("label");
    left.className = "scan-result-left";
    left.style.cursor = "pointer";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "scan-result-checkbox";
    checkbox.checked = true;
    checkbox.dataset.index = String(idx);
    checkbox.addEventListener("change", () => {
      row.classList.toggle("unchecked", !checkbox.checked);
      updateScanApplyButtonState();
    });

    const nameWrap = document.createElement("span");
    nameWrap.className = "scan-result-name-wrap";

    const typeBadge = document.createElement("span");
    typeBadge.className = `scan-type-badge ${boss.type === "MVP" ? "scan-type-mvp" : "scan-type-mini"}`;
    typeBadge.textContent = boss.type;

    const nameSpan = document.createElement("span");
    nameSpan.className = "scan-result-name";
    nameSpan.textContent = boss.name;

    nameWrap.appendChild(typeBadge);
    nameWrap.appendChild(nameSpan);
    left.appendChild(checkbox);
    left.appendChild(nameWrap);

    const timeInput = document.createElement("input");
    timeInput.type = "text";
    timeInput.className = "scan-time-input";
    timeInput.value = normalizeHMSInput(String(item.time || "")) || String(item.time || "00:00:00");
    timeInput.placeholder = "HH:MM:SS";
    timeInput.inputMode = "numeric";
    timeInput.maxLength = 8;
    timeInput.setAttribute("aria-label", `Waktu ${boss.name}`);
    timeInput.addEventListener("input", () => {
      timeInput.classList.remove("invalid");
    });

    row.appendChild(left);
    row.appendChild(timeInput);
    listEl.appendChild(row);
  });
}

export function setAllScanCheckboxes(checked) {
  const listEl = document.getElementById("scanResultsList");
  if (!listEl) return;
  listEl.querySelectorAll(".scan-result-row").forEach(row => {
    const cb = row.querySelector(".scan-result-checkbox");
    if (cb) {
      cb.checked = checked;
      row.classList.toggle("unchecked", !checked);
    }
  });
  updateScanApplyButtonState();
}

export function updateScanApplyButtonState() {
  const listEl = document.getElementById("scanResultsList");
  const applyBtn = document.getElementById("scanApplyBtn");
  if (!listEl || !applyBtn) return;
  const anyChecked = Array.from(listEl.querySelectorAll(".scan-result-checkbox")).some(cb => cb.checked);
  applyBtn.disabled = !anyChecked;
}

export async function processScanImageFile(file) {
  if (!file || !file.type || !file.type.startsWith("image/")) {
    alert("File harus berupa gambar (PNG/JPG/WEBP).");
    return;
  }
  if (!navigator.onLine) {
    alert("Tidak ada koneksi internet untuk melakukan Scan SS.");
    return;
  }

  const myReqId = ++state.scanRequestSeq;
  if (state.scanAbortController) {
    state.scanAbortController.abort();
    state.scanAbortController = null;
  }

  revokeScanPreviewUrl();
  state.scanPreviewObjectUrl = URL.createObjectURL(file);
  const previewImg = document.getElementById("scanPreviewImg");
  if (previewImg) previewImg.src = state.scanPreviewObjectUrl;

  setScanModalState("loading", "Mengompres screenshot...");

  try {
    const { imageBase64, mimeType } = await compressImageFileToBase64(file);
    if (myReqId !== state.scanRequestSeq) return;

    setScanModalState("loading", "Menganalisis screenshot dengan AI...");

    const activeBossNames = (state.bosses.length ? state.bosses : INITIAL_BOSSES).map(b => b.name);
    const controller = new AbortController();
    state.scanAbortController = controller;
    const timeoutId = setTimeout(() => controller.abort(), SCAN_REQUEST_TIMEOUT_MS);

    let res;
    try {
      res = await fetch(`${PUSH_SERVER_URL}/scan-timer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          bossNames: activeBossNames
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (myReqId !== state.scanRequestSeq) return;
    state.scanAbortController = null;

    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      throw new Error(`Respons server tidak valid (HTTP ${res.status}).`);
    }

    if (!res.ok) {
      const errMsg = data?.error || `Server mengembalikan error HTTP ${res.status}.`;
      // Bedakan error berdasarkan prefix dari server
      if (errMsg.startsWith('QUOTA_EXCEEDED:')) {
        throw new Error('Kuota Gemini API habis. Silakan coba lagi nanti atau hubungi admin.');
      }
      if (errMsg.startsWith('AUTH_FAILED:')) {
        throw new Error('Konfigurasi server error (API key). Hubungi admin.');
      }
      if (errMsg.startsWith('BAD_REQUEST:')) {
        throw new Error('Gambar tidak valid atau rusak. Coba screenshot lain.');
      }
      throw new Error(errMsg);
    }
    if (!Array.isArray(data)) {
      throw new Error("Format hasil AI tidak valid (diharapkan array). Coba ulangi dengan screenshot lebih jelas.");
    }

    renderScanResults(data);
    setScanModalState("results");
  } catch (e) {
    if (myReqId !== state.scanRequestSeq) return;
    state.scanAbortController = null;
    const message = e && e.name === "AbortError"
      ? "Waktu analisis habis (timeout). Coba lagi atau gunakan gambar lebih kecil."
      : (e?.message || "Gagal menghubungi server Scan SS.");
    setScanModalState("error", message);
  }
}

export async function applyScanTimers() {
  const listEl = document.getElementById("scanResultsList");
  const offsetInput = document.getElementById("scanOffsetInput");
  if (!listEl) return;

  const koreksiRaw = offsetInput ? parseInt(offsetInput.value || "0", 10) : 0;
  const koreksiDetik = Number.isFinite(koreksiRaw) ? koreksiRaw : 0;

  const rows = Array.from(listEl.querySelectorAll(".scan-result-row"));
  const updates = [];
  let hasInvalid = false;

  rows.forEach(row => {
    const cb = row.querySelector(".scan-result-checkbox");
    const timeInput = row.querySelector(".scan-time-input");
    if (!cb || !cb.checked || !timeInput) return;
    const totalDetik = parseHMSString(timeInput.value);
    if (totalDetik === null) {
      timeInput.classList.add("invalid");
      hasInvalid = true;
      return;
    }
    updates.push({ bossId: row.dataset.bossId, totalDetik });
  });

  if (hasInvalid) {
    alert("Format waktu tidak valid. Gunakan format HH:MM:SS (contoh: 01:25:30).");
    return;
  }
  if (updates.length === 0) {
    alert("Centang minimal 1 boss untuk diterapkan.");
    return;
  }

  const now = Date.now();
  let appliedCount = 0;

  updates.forEach(({ bossId, totalDetik }) => {
    const target = state.bosses.find(b => b.id === bossId);
    if (!target) return;
    const effectiveSec = Math.max(0, totalDetik + koreksiDetik);
    const targetTimestamp = now + (totalDetik + koreksiDetik) * 1000;
    target.targetTimestamp = Math.max(now, targetTimestamp);
    target.gracePeriodStart = null;
    if (effectiveSec > 300) state.notified5MinIds.delete(target.id);
    if (effectiveSec > 0) state.notifiedSpawnIds.delete(target.id);
    appliedCount++;
  });

  if (appliedCount > 0) {
    markLocalChange();
    closeScanModal();
    import('./ui.js').then(m => m.renderList());
    await pushToCloud();
  }
}