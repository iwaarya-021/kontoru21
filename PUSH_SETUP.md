# Web Push Notification Setup Guide

## Overview
This adds **system-level push notifications** to your RO Yggdrasil Timer that work even when:
- Browser tab is closed
- Phone screen is off / locked
- App is not actively open

Architecture:
```
┌─────────────┐     HTTPS      ┌──────────────┐     web-push      ┌─────────────┐
│  Frontend   │◄──────────────►│  Push Server │◄─────────────────►│  Browser/   │
│  (Netlify)  │  Subscribe/    │  (Node.js)   │  VAPID + Push API │  HP (SW)    │
│             │  Schedule      │              │                   │             │
└─────────────┘                └──────────────┘                   └─────────────┘
       │                             ▲
       │ Cloud Sync                  │ Scheduler (15s)
       ▼                             │
┌─────────────┐                      │
│ Google Apps │                      │
│ Script      │                      │
│ (Sheets)    │                      │
└─────────────┘                      │
```

---

## 1. Generate VAPID Keys

```bash
cd push-server
npx web-push generate-vapid-keys
```

Output example:
```
Public Key:  BEl62iUYgUw... (long base64 string)
Private Key: UUxI4O8-FbR... (long base64 string)
```

**Save both keys!** Public key goes to frontend, private key stays on server only.

---

## 2. Configure Push Server

```bash
cd push-server
cp .env.example .env
# Edit .env with your keys
```

Required `.env` values:
```env
PORT=3000
VAPID_PUBLIC_KEY=BEl62iUYgUw...your-public-key
VAPID_PRIVATE_KEY=UUxI4O8-FbR...your-private-key
VAPID_SUBJECT=mailto:your-email@example.com
CLOUD_KEY=roy_yggdrasil_ch1
CLOUD_WEBAPP_URL=https://script.google.com/macros/s/.../exec
```

---

## 3. Run Push Server Locally (Test)

```bash
cd push-server
npm install
npm start
```

Server runs on `http://localhost:3000`

Test endpoints:
```bash
# Health check
curl http://localhost:3000/health

# Get VAPID public key
curl http://localhost:3000/api/vapid-public-key

# Test push (after frontend subscribes)
curl -X POST http://localhost:3000/api/test-push \
  -H "Content-Type: application/json" \
  -d '{"cloudKey":"roy_yggdrasil_ch1","stage":"spawn"}'
```

---

## 4. Deploy Push Server (Production)

### Option A: Railway (Recommended - Free tier)
1. Push `push-server/` folder to GitHub
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub
3. Add environment variables in Railway dashboard (same as `.env`)
4. Get public URL: `https://your-app.up.railway.app`

### Option B: Render (Free tier)
1. Connect GitHub repo to [render.com](https://render.com)
2. Build command: `npm install`
3. Start command: `npm start`
4. Add env vars in dashboard

### Option C: Fly.io
```bash
fly launch --no-deploy
fly secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=...
fly deploy
```

### Option D: VPS (Docker)
```dockerfile
# Dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
```
```bash
docker build -t roy-push .
docker run -d -p 3000:3000 --env-file .env roy-push
```

---

## 5. Update Frontend Configuration

Edit `timer_mvp_mini_ro_yggdrasil_4.html` and update these constants:

```javascript
// Line ~274 - REPLACE with your VAPID public key from step 1
const PUSH_VAPID_PUBLIC_KEY = "BEl62iUYgUw...your-public-key";

// Line ~275 - REPLACE with your deployed push server URL
const PUSH_SERVER_URL = "https://your-push-server.up.railway.app";
```

**Important:** The push server URL must be HTTPS (not localhost) for production use on mobile.

---

## 6. Deploy Frontend to Netlify

1. Push updated HTML to your GitHub repo
2. Netlify auto-deploys (or drag-drop the HTML file)
3. Ensure HTTPS is enabled (Netlify does this automatically)

---

## 7. Test on Mobile (HP)

### Android (Chrome)
1. Open your Netlify URL in Chrome
2. Tap **📲 Push Notif** button
3. Allow notifications when prompted
4. Badge should change to **"Push: On"**
5. Lock screen / close tab / switch apps
6. Wait for boss spawn (or use **📲 Push Notif** → test push from server)

### iOS (Safari) - iOS 16.4+
1. Open in Safari
2. Tap **Share** → **Add to Home Screen** (required for push on iOS)
3. Open from Home Screen icon
4. Tap **📲 Push Notif** → Allow
5. Works in background after adding to Home Screen

### Battery Optimization (Critical for Android)
**Must disable battery optimization for your browser:**
- Settings → Apps → Chrome/Safari → Battery → **Unrestricted** / **Allow background activity**
- Or: Settings → Battery → Battery Optimization → Chrome → **Don't optimize**

Without this, Android may kill the service worker when screen is off.

---

## 8. Verify It Works

### From Push Server Logs
```
[Scheduler] Sent 5m notification for Eddga (roy_yggdrasil_ch1)
[Scheduler] Sent 2m notification for Eddga (roy_yggdrasil_ch1)
[Scheduler] Sent spawn notification for Eddga (roy_yggdrasil_ch1)
```

### From Browser DevTools (Application → Service Workers)
- Status: "activated and running"
- Push: "subscribed" with valid endpoint

### Test Push Manually
```bash
curl -X POST https://your-push-server.up.railway.app/api/test-push \
  -H "Content-Type: application/json" \
  -d '{"cloudKey":"roy_yggdrasil_ch1","stage":"spawn"}'
```

Should show notification on your phone immediately.

---

## 9. Notification Format

Each notification includes:
- **Title**: `[RO Yggdrasil] ⏰ 5 Menit Lagi!` / `🚨 2 Menit Lagi!` / `🎯 SPAWN!`
- **Body**: 
  ```
  Eddga (MVP) spawn dalam ~5 menit
  📍 Payon East Forest | ⚡ Fire | ⏰ 5m 0s | Spawn: 14:30:00 WIB
  ```
- **Actions**: "Buka Timer" / "Tutup"
- **Vibration**: Custom pattern
- **Tag**: Unique per boss + timestamp + stage (prevents duplicates)

---

## 10. Troubleshooting

| Issue | Fix |
|-------|-----|
| "Push: Off" stays | Check VAPID public key matches server; check HTTPS |
| Permission denied | Browser settings → Site permissions → Notifications → Allow |
| No notification on locked phone | Disable battery optimization for browser |
| CORS error | Push server CORS allows all origins; check HTTPS |
| Duplicate notifications | Tag system prevents; check `sentNotifications` map |
| iOS not working | Must "Add to Home Screen" first (iOS 16.4+) |
| Subscription lost | Frontend auto-reconnects on load if `localStorage` has `roy_push_enabled=true` |

---

## 11. Production Checklist

- [ ] VAPID keys generated and stored securely
- [ ] Push server deployed with HTTPS
- [ ] Frontend `PUSH_VAPID_PUBLIC_KEY` updated
- [ ] Frontend `PUSH_SERVER_URL` updated to production URL
- [ ] Frontend deployed to Netlify (HTTPS)
- [ ] Tested on Android (Chrome) with battery optimization OFF
- [ ] Tested on iOS (Safari + Home Screen)
- [ ] GAS cloud sync still works (unchanged)
- [ ] `push-server/data.json` persists subscriptions (survives restart)

---

## 12. Scaling Notes

Current in-memory storage works for **~1000 users**. For more:
- Replace `Map` with **Redis** (Upstash, Railway Redis)
- Add **rate limiting** on `/api/subscribe`
- Add **authentication** (API key per user)
- Use **PM2** or Docker for process management

---

## Files Created

```
TimerMvpROYGG/
├── sw.js                              # Service Worker
├── timer_mvp_mini_ro_yggdrasil_4.html # Updated frontend
├── push-server/
│   ├── package.json
│   ├── server.js
│   ├── .env.example
│   └── data.json (auto-created)
└── PUSH_SETUP.md                      # This guide
```

---

## Support

Check server logs for debugging:
```bash
# Railway
railway logs

# Render
# Dashboard → Logs

# Docker
docker logs <container>
```

Common log prefixes:
- `[Push]` - Subscription/push events
- `[Scheduler]` - Notification triggers
- `[Subscribe]` - New device registered
- `[Schedule]` - Frontend sent boss timers