# Deploy Push Server ke Railway — Panduan Lengkap

## 📋 Prasyarat
- Akun GitHub
- Akun Railway (gratis di [railway.app](https://railway.app))
- VAPID keys sudah digenerate (lihat langkah 1)
- Frontend sudah diupdate dengan `PUSH_VAPID_PUBLIC_KEY` dan `PUSH_SERVER_URL`

---

## 1. Generate VAPID Keys (Hanya Sekali)

```bash
cd push-server
npx web-push generate-vapid-keys
```

**Output contoh:**
```
Public Key:  BEl62iUYgUw... (panjang ~88 karakter)
Private Key: UUxI4O8-FbR... (panjang ~44 karakter)
```

**Simpan keduanya!** Public key untuk frontend, private key hanya untuk server.

---

## 2. Persiapkan Repository GitHub

### A. Inisialisasi Git (jika belum)
```bash
cd TimerMvpROYGG
git init
git add .
git commit -m "Initial commit: timer + push server"
```

### B. Push ke GitHub
1. Buat repo baru di GitHub (mis. `roy-timer`)
2. Push:
```bash
git remote add origin https://github.com/USERNAME/roy-timer.git
git branch -M main
git push -u origin main
```

---

## 3. Deploy ke Railway (Via GitHub — Direkomendasikan)

### Langkah 1: Buka Railway
1. Login ke [railway.app](https://railway.app) dengan GitHub
2. Klik **"New Project"** → **"Deploy from GitHub repo"**
3. Pilih repo `roy-timer` → **"Deploy Now"**

### Langkah 2: Konfigurasi Service
Railway otomatis mendeteksi `package.json`. Pastikan:
- **Root Directory**: `push-server` (klik service → Settings → Root Directory → isi `push-server`)
- **Build Command**: kosong (atau `npm ci`)
- **Start Command**: `npm start` (sudah di package.json)

### Langkah 3: Isi Environment Variables
Di service `push-server` → **Variables** → **New Variable**, tambahkan:

| Variable | Value | Catatan |
|----------|-------|---------|
| `VAPID_PUBLIC_KEY` | `BEl62iUYgUw...` | Public key dari langkah 1 |
| `VAPID_PRIVATE_KEY` | `UUxI4O8-FbR...` | Private key dari langkah 1 |
| `VAPID_SUBJECT` | `mailto:email-anda@gmail.com` | Email Anda |
| `CLOUD_WEBAPP_URL` | `https://script.google.com/macros/s/.../exec` | URL GAS Anda |
| `CLOUD_KEY` | `roy_yggdrasil_ch1` | Sama dengan frontend |

> ⚠️ **Jangan** tambahkan `PORT` — Railway mengisinya otomatis.

### Langkah 4: Deploy & Ambil URL
1. Klik **Deploy** (atau tunggu auto-deploy)
2. Tunggu hingga **Status: Active** (hijau)
3. Buka tab **Settings** → **Domains** → klik **"Generate Domain"**
4. URL akan berbentuk: `https://roy-timer-push-production-xxxx.up.railway.app`
5. **Salin URL ini!** → akan dipakai di frontend.

### Langkah 5: Test Health Check
```bash
curl https://YOUR-RAILWAY-URL.up.railway.app/health
```

Response harus:
```json
{
  "status": "ok",
  "subscriptions": [...],
  "schedules": [...],
  "uptime": 123.45
}
```

---

## 4. Update Frontend & Deploy ke Netlify

### A. Edit `timer_mvp_mini_ro_yggdrasil_4.html`
Cari baris ~293-294 dan ganti:

```javascript
// SEBELUM:
const PUSH_VAPID_PUBLIC_KEY = "YOUR_VAPID_PUBLIC_KEY_HERE";
const PUSH_SERVER_URL = "http://localhost:3000";

// SESUDAH (ganti dengan nilai Anda):
const PUSH_VAPID_PUBLIC_KEY = "BEl62iUYgUw...";  // Public key dari langkah 1
const PUSH_SERVER_URL = "https://roy-timer-push-production-xxxx.up.railway.app";  // URL Railway
```

### B. Deploy ke Netlify
**Opsi 1: Drag & Drop (Cepat)**
1. Buka [app.netlify.com/drop](https://app.netlify.com/drop)
2. Tarik file `timer_mvp_mini_ro_yggdrasil_4.html` ke area drop
3. Tunggu deploy selesai → dapat URL `https://random-name.netlify.app`

**Opsi 2: GitHub Integration (Auto-deploy)**
1. Netlify → **Add new site** → **Import from GitHub**
2. Pilih repo `roy-timer`
3. Build command: (kosong) / Publish directory: `.` (root)
4. Deploy → Netlify akan serve file HTML langsung

---

## 5. Uji Coba di HP (Android/iOS)

### A. Buka Frontend di HP
1. Buka URL Netlify di **Chrome (Android)** atau **Safari (iOS)**
2. Pastikan HTTPS (Netlify otomatis HTTPS)

### B. Aktifkan Push Notif
1. Tap tombol **📲 Push Notif** di header
2. Browser minta izin → **Allow / Izinkan**
3. Badge berubah ke **"Push: On"** (hijau)

### C. **WAJIB: Matikan Optimasi Baterai (Android)**
Tanpa ini, notifikasi **tidak akan muncul saat layar mati**:

| Brand | Cara |
|-------|------|
| **Samsung** | Settings → Apps → Chrome → Battery → **Unrestricted** |
| **Xiaomi** | Settings → Battery → App battery saver → Chrome → **No restrictions** |
| **Oppo/Vivo** | Settings → Battery → App power management → Chrome → **Allow background** |
| **Pixel/Stock** | Settings → Apps → Chrome → Battery → **Unrestricted** |
| **Umum** | Settings → Battery → Battery Optimization → Chrome → **Don't optimize** |

### D. iOS (Safari) — Tambahan
1. Buka di Safari → **Share** (kotak + panah) → **Add to Home Screen**
2. Buka dari ikon Home Screen (bukan Safari tab)
3. Tap **Push Notif** → Allow

### E. Test Notifikasi
**Dari Push Server (Railway):**
```bash
curl -X POST https://YOUR-RAILWAY-URL.up.railway.app/api/test-push \
  -H "Content-Type: application/json" \
  -d '{"cloudKey":"roy_yggdrasil_ch1","stage":"spawn"}'
```

**Dari Frontend:**
1. Klik **Mati** pada salah satu boss → timer reset ke 3/4 jam
2. Tunggu 5 menit / 2 menit / spawn → notifikasi muncul otomatis

---

## 6. Verifikasi Alur Lengkap

| Komponen | Test | Expected |
|----------|------|----------|
| **GAS Cloud** | `GET /exec?key=roy_yggdrasil_ch1` | JSON `{ok:true, data:{bosses:[...]}}` |
| **Push Server** | `GET /health` | `{"status":"ok",...}` |
| **Frontend → Push Server** | Klik Push Notif → Allow | Badge "Push: On" |
| **Push Server → HP** | `POST /api/test-push` | Notifikasi sistem muncul |
| **Scheduler** | Tunggu 5m/2m/spawn | Notifikasi otomatis muncul |
| **Cloud Sync** | Klik ☁️ Sync Cloud | Badge "Cloud: Tersinkron HH:MM:SS" |

---

## 7. Troubleshooting Cepat

| Masalah | Solusi |
|---------|--------|
| `VAPID keys not set` di Railway logs | Cek Variables → `VAPID_PUBLIC_KEY` & `VAPID_PRIVATE_KEY` terisi |
| `403 Forbidden` saat subscribe | Pastikan `PUSH_SERVER_URL` di frontend pakai **HTTPS** Railway |
| Notifikasi tidak muncul saat HP lock | Matikan battery optimization untuk browser (lihat langkah 5C) |
| `subscription expired` / 410 | Server auto-hapus subscription rusak; user klik Push Notif lagi |
| CORS error | Railway sudah pakai `cors()` — pastikan frontend HTTPS |
| Data hilang restart server | `data.json` persist di Railway volume (gratis); untuk produksi pakai Redis |

---

## 8. (Opsional) Deploy Via Railway CLI

```bash
# Install CLI
npm i -g @railway/cli

# Login
railway login

# Init project di folder push-server
cd push-server
railway init

# Set variables
railway variables set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:... CLOUD_KEY=roy_yggdrasil_ch1 CLOUD_WEBAPP_URL=...

# Deploy
railway up

# Lihat logs
railway logs

# Buka URL
railway open
```

---

## 9. File Yang Perlu Di-commit ke GitHub

```
TimerMvpROYGG/
├── .gitignore                          # (sudah ada di root)
├── timer_mvp_mini_ro_yggdrasil_4.html  # Frontend (sudah diupdate PUSH_* constants)
├── sw.js                               # Service Worker
├── icon-192.svg / badge-72.svg         # Icons (convert ke PNG untuk produksi)
├── push-server/
│   ├── package.json
│   ├── server.js
│   ├── .env.example                    # Template saja
│   ├── .gitignore                      # ← BARU (ignore .env, node_modules)
│   └── data.json                       # Auto-generated, optional
├── PUSH_SETUP.md                       # Panduan teknis lengkap
└── RAILWAY_DEPLOY.md                   # File ini
```

---

## 10. Catatan Penting

1. **`data.json` di Railway**: Railway free tier memiliki **ephemeral filesystem** — file `data.json` akan hilang saat redeploy/restart. Untuk produksi nyata, ganti ke **Redis** (Railway provide Redis gratis) atau database.

2. **VAPID Keys**: Simpan private key aman. Jika kompromi, generate baru dan update di Railway + frontend.

3. **HTTPS Wajib**: Push API **hanya berfungsi di HTTPS** (kecuali `localhost`). Netlify & Railway sudah HTTPS otomatis.

4. **Cloud Sync Tetap Jalan**: Alur `fetchFromCloud` → `applyCloudData` → `pushToCloud` ke GAS **tidak berubah**. Push server hanya menerima jadwal tambahan via `sendScheduleToPushServer()`.

---

## 🎉 Selesai!

Setelah langkah 1-5 selesai:
- ✅ Push server jalan di Railway HTTPS
- ✅ Frontend di Netlify HTTPS dengan config benar
- ✅ HP menerima notifikasi spawn MVP/Mini (5m, 2m, spawn)
- ✅ Notifikasi muncul meski tab tertutup / layar mati
- ✅ Cloud sync GAS + Sheets tetap berfungsi normal