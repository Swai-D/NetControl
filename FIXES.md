# NetControl Backend — Bug Fixes & Setup Guide

## 🐛 Root Causes of the Silent Crash

### Bug #1 (PRIMARY) — Wrong Express Version
**File:** `package.json`
**Problem:** `"express": "^5.0.0"` was declared. Express 5 has breaking changes in how async errors are handled and how middleware ordering works. It's not yet stable for production and causes subtle incompatibilities with `cors` and `cookie-parser`.
**Fix:** Downgrade to `"express": "^4.21.2"` — the last stable Express 4 release with full ecosystem compatibility.

---

### Bug #2 (PRIMARY) — Missing `cookie-parser` dependency
**Files:** `package.json`, `server.js`
**Problem:** `res.cookie()` in Express requires the `cookie-parser` middleware to be installed AND registered via `app.use(cookieParser())`. Without it, calling `res.cookie()` inside `handleLogin` throws a synchronous error inside an async route handler. Express 5 swallows this silently (exiting the process). Express 4 without the handler also exits.
**Fix:**
1. Add `"cookie-parser": "^1.4.7"` to `package.json` dependencies.
2. Add `const cookieParser = require('cookie-parser');` to `server.js`.
3. Register it: `app.use(cookieParser());` — BEFORE any route definitions.

---

### Bug #3 (SECONDARY) — Manual cookie parsing was fragile
**File:** `src/middleware/dashboardAuth.js`
**Problem:** The original `parseCookies(req)` function manually parsed `req.headers.cookie`. This is error-prone (edge cases with `=` in values, whitespace, etc.) and redundant once `cookie-parser` is added.
**Fix:** Remove `parseCookies()`. Use `req.cookies.dashboard_session` everywhere (populated by `cookie-parser`).

---

### Bug #4 (MINOR) — Axios headers duplicated across functions
**File:** `src/middleware/dashboardAuth.js`
**Problem:** The required `Referer` and `User-Agent` headers were copy-pasted into both `getDomainValue()` and `authenticateWithRouter()`.
**Fix:** Extract into a shared `ROUTER_HEADERS` constant at the top of the file.

---

## 🚀 Setup Instructions

### 1. Install dependencies
```bash
cd netcontrol-backend
npm install
```
This will install the corrected Express 4, cookie-parser, and all other deps.

### 2. Configure environment
The `.env` file already has sensible defaults. Key values:
- `ROUTER_ADMIN_HOST=192.168.1.1` — your ZLT X25 IP
- `ROUTER_ADMIN_PASSWORD=admin` — your router's plain-text password (sent from frontend)
- `SESSION_SECRET=netcontrol_super_secret_key_12345` — change this in production!
- `ADMIN_DASHBOARD_PASSWORD=admin` — the password users type in the login form

### 3. Start the server
```bash
npm start
# or for development with auto-reload:
npm run dev
```
Expected output:
```
🚀 NetControl Backend imewashwa!
   URL:    http://localhost:3000
   ENV:    development
   Router: http://192.168.1.1
```

---

## 🔬 Testing the MD5 Login Flow

### Test 1: Health check
```bash
curl http://localhost:3000/health
# Expected: {"status":"ok","app":"NetControl","time":"..."}
```

### Test 2: Login (with router connected)
```bash
curl -c cookies.txt -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"password":"admin"}'
# Expected: {"success":true,"message":"Login imefanikiwa!"}
# The response will also Set-Cookie: dashboard_session=...
```

### Test 3: Auth status
```bash
curl -b cookies.txt http://localhost:3000/auth/status
# Expected: {"authenticated":true}
```

### Test 4: Protected route
```bash
curl -b cookies.txt http://localhost:3000/api/router/status
# Expected: router signal/status data from cmd 113
```

### Test: When router is unreachable
```bash
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"password":"admin"}'
# Expected: {"success":false,"error":"Imeshindwa kufikia router (192.168.1.1): ECONNREFUSED"}
# (Clean error — no silent crash!)
```

---

## 📁 Files Changed

| File | Change |
|------|--------|
| `package.json` | Express 4.21.2 (was 5.x), added cookie-parser |
| `server.js` | Added `cookie-parser` import + `app.use(cookieParser())` |
| `src/middleware/dashboardAuth.js` | Removed `parseCookies()`, use `req.cookies`, extracted `ROUTER_HEADERS`, improved error messages |

**Unchanged (no bugs found):**
- `src/services/routerAuth.js` ✅
- `src/routes/router.routes.js` ✅
- `src/routes/vouchers.routes.js` ✅
