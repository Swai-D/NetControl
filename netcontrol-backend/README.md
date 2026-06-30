# NetControl Dashboard — ZLT X25 Backend

## 🐛 Matatizo Yaliyopatikana & Maelezo

### 1. SESSION_SECRET ilikuwa TUPU (Tatizo Kuu la Login)
**Katika .env yako:**
```
SESSION_SECRET=    ← TUPU — hii ndiyo sababu ya kushindwa login!
JWT_SECRET=        ← TUPU
```
Session haziwezi kusign/verify bila secret. Weka:
```
SESSION_SECRET=weka-random-string-ndefu-hapa-angalau-64-chars
```

### 2. Router Auth — Password lazima iwe MD5
ZLT X25 haipokei plaintext password. Flow sahihi:
```
POST /cgi-bin/http.cgi
Body: { cmd:1, method:"POST", language:"en", username:"admin", password:"<MD5(admin)>" }
```
`MD5("admin")` = `21232f297a57a5a743894a0e4a801fc3`

### 3. Session Cookie — credentials:true
Frontend lazima itume cookies kwa kila request:
```js
fetch('/api/router/status', { credentials: 'include' })
//                                         ↑ MUHIMU!
```

---

## 🚀 Kuanza

### 1. Weka .env (haraka)
```bash
# Badilisha SESSION_SECRET na password yako halisi:
SESSION_SECRET=badilisha-hii-na-random-string-64-chars
JWT_SECRET=badilisha-hii-pia
ADMIN_DASHBOARD_PASSWORD=nenosiri-lako
ROUTER_ADMIN_PASSWORD=admin
ROUTER_ADMIN_HOST=192.168.1.1
DATABASE_URL=postgresql://postgres:davyswai1995@localhost:5432/router_zlt_x25_db
```

### 2. Washa database
```bash
psql -U postgres -c "CREATE DATABASE router_zlt_x25_db;"
psql -U postgres -d router_zlt_x25_db -f db.sql
```

### 3. Run server
```bash
node server.js
# au kwa development:
npx nodemon server.js
```

---

## 📡 API Endpoints

### Auth (Public — hazihitaji login)
```
POST /auth/login          Body: { "password": "admin" }
POST /auth/logout
GET  /auth/status         → { authenticated: true/false }
```

### Router Data (Zinahitaji dashboard session)
```
GET  /api/router/status   → cmd 113 (network, signal, SIM, uptime)
GET  /api/router/devices  → cmd 128 (vifaa vilivyounganika)
GET  /api/router/traffic  → cmd 148 (upload/download stats)
GET  /api/router/wan      → cmd 176 (WAN IP, DNS, gateway)
GET  /api/router/sms      → cmd 161 (SMS inbox)
POST /api/router/reboot   → cmd 194 (reboot)
POST /api/router/cmd      Body: { "cmd": 113 } (raw command)
```

### Vouchers/Sessions (Zinahitaji dashboard session)
```
GET    /api/vouchers              → orodha yote
POST   /api/vouchers              Body: { plan_name, price, duration_hours }
DELETE /api/vouchers/:id
GET    /api/vouchers/sessions     → active sessions
POST   /api/vouchers/sessions/terminate/:id
```

---

## 🔐 Login Flow (Frontend)

```js
// 1. Login
const res = await fetch('http://localhost:3000/auth/login', {
  method: 'POST',
  credentials: 'include',   // ← MUHIMU kwa cookies
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ password: 'nenosiri-lako' })
});
const data = await res.json();
// data.success === true → umefanikiwa

// 2. Tumia API (cookie inatumwa automatically)
const status = await fetch('http://localhost:3000/api/router/status', {
  credentials: 'include'    // ← MUHIMU
});
```

---

## 📁 Muundo wa Files
```
netcontrol-backend/
├── server.js                          ← Entry point
├── package.json
├── .env                               ← Config (weka SESSION_SECRET!)
├── db.sql                             ← Database schema
└── src/
    ├── middleware/
    │   └── dashboardAuth.js           ← Dashboard login/session
    └── services/
        └── routerAuth.js             ← ZLT X25 MD5 auth + session mgmt
    └── routes/
        ├── router.routes.js          ← /api/router/* endpoints
        └── vouchers.routes.js        ← /api/vouchers/* endpoints
```
