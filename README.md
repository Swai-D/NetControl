```markdown
<div align="center">

# 🔌 NetControl

### Advanced CPE Router Management Interface & Dashboard

**A comprehensive single-page web application for managing ZLT X25 and compatible CPE routers via a clean JSON API middleware layer.**

[![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)](https://github.com/your-username/netcontrol/releases)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18.0-brightgreen.svg)](https://nodejs.org)
[![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20macOS%20%7C%20Windows-lightgrey.svg)]()

[Features](#-features) · [Architecture](#-architecture) · [Quick Start](#-quick-start) · [API Reference](#-api-reference) · [Command Map](#-command-reference) · [Security](#-security)

</div>

---

## ✨ Features

| Domain | Capabilities |
|--------|-------------|
| **Dashboard** | Real-time overview, traffic stats, uptime, connected device count |
| **Live Signal** | RSRP / SINR / RSRQ monitoring, band locking (4G & 5G) |
| **Network** | WAN / LAN / DHCP / DNS configuration, Multi-WAN, VLAN, IP Passthrough |
| **Wireless** | Dual-band (2.4 GHz & 5 GHz) SSID & key management, WPS, Mesh, Smart WiFi, MAC Filtering |
| **Cellular** | LTE / 5G management, Band Lock, PLMN scan/lock, eSIM, Cell/PCI Lock |
| **Security** | Firewall, IP / MAC / URL / Port filtering, DDOS Protection, ACL, UPnP, DMZ |
| **VPN** | GRE, PPTP, L2TP, L2TPv3, IPSec, VXLAN |
| **SMS & USSD** | Inbox, send/delete, status reports, USSD gateway for bundle purchases |
| **IoT / Industry** | MQTT, Modbus (TCP/Serial), JT808, GNSS, DIDO, Serial port bridging |
| **Voice** | VoIP, SIP, VoLTE, phone book management |
| **Management** | TR-069, SNMP, DM, Remote Control, FOTA |
| **Parental** | Per-device speed limits, URL filtering, time-based access controls |
| **Identity** | IMEI masking, TTL spoofing (tethering bypass) |
| **System** | Logs, diagnostics, online/local upgrades, backup & restore, factory reset |

---

## 🏗 Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Browser (Client)                             │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │              NetControl SPA (index.html)                    │   │
│  │   Dashboard · Signal · WiFi · Devices · SMS · VPN · ...    │   │
│  └──────────────────────────┬──────────────────────────────────┘   │
│                             │ JSON / REST                          │
└─────────────────────────────┼───────────────────────────────────────┘
                              ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    Middleware Backend (Node.js)                     │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────────────┐    │
│  │ Auth Layer   │  │ Cache Layer  │  │ Input Validation      │    │
│  │ (API Key)    │  │ (TTL-based)  │  │ (Sanitize & Verify)   │    │
│  └──────┬───────┘  └──────┬───────┘  └───────────┬───────────┘    │
│         └─────────────────┼──────────────────────┘                 │
│                           ▼                                        │
│  ┌────────────────────────────────────────────────────────────┐    │
│  │              Router Command Translator                      │    │
│  │   Normalizes responses · Handles session management        │    │
│  └──────────────────────────┬─────────────────────────────────┘    │
└─────────────────────────────┼──────────────────────────────────────┘
                              │ POST /cgi-bin/http.cgi
                              ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     ZLT X25 CPE Router                             │
│              (192.168.0.1 · CGI JSON API)                         │
│  ┌────────────┐ ┌──────────┐ ┌──────────┐ ┌───────────────────┐  │
│  │ Cellular   │ │ Wireless │ │ Firewall │ │ VPN / VoIP / IoT │  │
│  │ Modem      │ │ Radio    │ │ Engine   │ │ Modules           │  │
│  └────────────┘ └──────────┘ └──────────┘ └───────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

### Core Design Principles

- **Single CGI Endpoint** — All router communication routes through `POST /cgi-bin/http.cgi`. The `cmd` field in the JSON body determines the operation.
- **Middleware Isolation** — The router is never exposed to the public internet. All commands pass through the backend which validates input, manages sessions, and normalizes responses.
- **Session-Based Auth** — Login returns a `sessionId` + `token` stored in `sessionStorage`; every subsequent request includes these credentials.
- **Client-Side Rendering** — The frontend is a lightweight SPA that loads partial HTML pages and renders them via the `Page` controller.

---

## 🚀 Quick Start

### Prerequisites

- **Node.js** ≥ 18.0
- **ZLT X25 Router** (or compatible CPE with the same CGI API)
- Router accessible at `192.168.0.1` (default) from the middleware host

### Installation

```bash
# Clone the repository
git clone https://github.com/Swai-D/NetControl.git
cd NetControl

# Install dependencies
npm install

# Copy the environment template
cp .env.example .env

# Edit .env with your router credentials
nano .env
```

### Environment Configuration

Edit `.env` with your specific values:

```env
# ─── Router Connection ───────────────────────────────
ROUTER_URL="http://192.168.0.1"
ROUTER_USERNAME="admin"
ROUTER_PASSWORD="your_password_here"

# ─── Middleware Server ───────────────────────────────
PORT=5000
API_SECRET_KEY="nc_live_xxxxxxxxxxxxxxxxxxxx"

# ─── Performance ─────────────────────────────────────
CACHE_TIMEOUT_SECONDS=3
```

> ⚠️ **Never commit `.env` to version control.** Use a secrets manager (Doppler, Vault, or your hosting provider's environment variable store) in production.

### Run

```bash
# Development (with hot reload)
npm run dev

# Production
npm run build
npm start
```

Open [http://localhost:5000](http://localhost:5000) in your browser.

---

## 🔐 Authentication Flow

```
┌──────────┐     POST /cgi-bin/http.cgi      ┌──────────┐
│  Client  │  ─────────────────────────────►  │  Router  │
│          │  { cmd: 100, username, pwd }     │          │
│          │  ◄─────────────────────────────  │          │
│          │  { sessionId, token, success }   │          │
└──────────┘                                   └──────────┘
       │
       ▼
┌──────────────────────────────────┐
│  Store in sessionStorage:        │
│  • sessionId                     │
│  • token                         │
└──────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────┐
│  Redirect to /index.html         │
│  (Initialize page with cmd: 80)  │
└──────────────────────────────────┘
```

**Login request example:**

```javascript
Page.postJSON({
  json: {
    cmd: RequestCmd.LOGIN,            // 100
    username: "admin",
    password: Md5.md5("password123"), // MD5 hashed — always!
    method: JSONMethod.POST           // "POST"
  },
  success: function(response) {
    if (response.success) {
      sessionStorage.sessionId = response.sessionId;
      sessionStorage.token = response.token;
      window.location.href = Url.INDEX;
    }
  }
});
```

### Session Lifecycle Commands

| CMD | Operation | Description |
|-----|-----------|-------------|
| 100 | `LOGIN` | Authenticate and obtain session |
| 101 | `LOGOUT` | Terminate session |
| 232 | `GET_NEXT_LOGIN_TIME` | Check when session expires |
| 233 | `RESET_LOGIN_TIME` | Refresh session timeout |
| 269 | `SET_HASH` | Update session hash for security |
| 499 | `RESET_FIRST_LOGIN_FLAG` | Clear first-login indicator |

> **Every middleware request** must include `API_SECRET_KEY` for authentication. The middleware handles router session management transparently — if a `SessionID` expires, it re-authenticates automatically before retrying.

---

## 📡 Dashboard Integration Guide

### Overview Panel

Displays network status, operator name, uptime, and daily traffic.

| | Detail |
|---|---|
| **Router CMD** | `113` (status), `115` (traffic) |
| **Polling** | Every 5 s while dashboard is visible |
| **Processing** | Uptime: `seconds ÷ 3600 → hours`. Traffic: `bytes ÷ 1,073,741,824 → GB` |

```json
// Request
{ "isPost": "1", "cmd": 113 }

// Clean response (middleware → frontend)
{
  "status": "online",
  "network_type": "4G+",
  "operator": "Airtel Tanzania",
  "uptime_hours": 24.2,
  "today_traffic_gb": { "download": 1.8, "upload": 0.6 }
}
```

---

### Live Signal Monitor & Band Locking

Real-time RSRP / SINR / RSRQ display with frequency band lock controls.

| | Detail |
|---|---|
| **Read CMD** | `104` — returns `rsrp`, `sinr`, `rsrq`, `pci`, `band` |
| **Lock CMD** | `134` — applies band lock |
| **Polling** | Every 3 s **only** on the signal page; stops on navigate away |

```json
// Lock to LTE B1/B3 + 5G N3/N78
{
  "isPost": "1",
  "cmd": 134,
  "lte_band": "1,3",
  "nr_band": "3,78"
}
```

---

### Wi-Fi Configuration

Manage dual-band SSID and WPA2 passwords.

| | Detail |
|---|---|
| **Read CMD** | `120` |
| **Write CMD** | `121` |
| **Polling** | Fetch once on page load — no polling |

```json
{
  "isPost": "1",
  "cmd": 121,
  "wlan2g_ssid": "MyNetwork_2.4G",
  "wlan2g_wpapsk": "********",
  "wlan5g_ssid": "MyNetwork_5G",
  "wlan5g_wpapsk": "********"
}
```

> 🔒 Wi-Fi passwords are **never** echoed back or logged in plaintext.

---

### Connected Devices & Access Control

List connected clients with MAC/IP/name and block unwanted devices.

| | Detail |
|---|---|
| **List CMD** | `105` — returns `ip`, `mac`, `dev_name`, `associated_wlan` |
| **Block CMD** | `106` — MAC blacklist |

```json
// Block a device
{
  "isPost": "1",
  "cmd": 106,
  "mac_filter_enable": "1",
  "mac_filter_policy": "0",
  "mac_filter_list": "DE:AD:BE:EF:00:01"
}
```
*`policy: "0"` = blacklist mode — blocks only listed MACs.*

---

### USSD & SMS Gateway

Read SMS, forward to WhatsApp/Telegram, send USSD codes for bundle purchases.

| | Detail |
|---|---|
| **Read SMS CMD** | `118` — supports pagination (`page_index`, `read_count`) |
| **Send USSD CMD** | `116` |

```json
// Send USSD (e.g. buy a data bundle)
{
  "isPost": "1",
  "cmd": 116,
  "ussd_string": "*149*01#"
}
```

---

### IMEI Changer & Identity Masking

Flash a custom IMEI to make the router appear as a smartphone (for accessing cheaper data plans).

| | Detail |
|---|---|
| **Read CMD** | `140` |
| **Flash CMD** | `141` |
| **Post-flash** | Middleware **must** auto-send reboot (`cmd: 136`) |

```json
{
  "isPost": "1",
  "cmd": 141,
  "imei": "358942109876543"
}
```

---

### TTL Spoofing (Tethering Bypass)

Alter the IP TTL value to prevent ISP tethering detection.

| | Detail |
|---|---|
| **CMD** | `152` |

```json
{
  "isPost": "1",
  "cmd": 152,
  "ttl_enable": "1",
  "ttl_value": "64"
}
```

---

## 📖 Command Reference

All commands are sent as `POST` to `/cgi-bin/http.cgi`. The `cmd` integer in the JSON body selects the operation. Full list below.

<details>
<summary><strong>System & Authentication (0–102, 232–233, 269, 499)</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 0 | `SYS_INFO` | System information |
| 5 | `SYS_UPDATE` | System update |
| 6 | `SYS_REBOOT` | System reboot |
| 11 | `SET_DATETIME` | Set date/time |
| 17 | `SYS_LOG` | System log |
| 18 | `FLOW_INFO` | Flow / data usage |
| 19 | `MODULE_LOG` | Module log |
| 50 | `GET_HTML` | Get HTML page |
| 51 | `MODEM_CMD` | Modem command |
| 80 | `INIT_PAGE` | Initialize page (SPA bootstrap) |
| 97 | `CHANGE_LANGUAGE` | Change UI language |
| 98 | `CHANGE_USERNAME` | Change username |
| 99 | `REBOOT` | Reboot device |
| 100 | `LOGIN` | User login |
| 101 | `LOGOUT` | User logout |
| 102 | `CHANGE_PASSWD` | Change password |
| 232 | `GET_NEXT_LOGIN_TIME` | Get session expiry time |
| 233 | `RESET_LOGIN_TIME` | Refresh session timeout |
| 269 | `SET_HASH` | Update session hash |
| 499 | `RESET_FIRST_LOGIN_FLAG` | Clear first-login flag |

</details>

<details>
<summary><strong>Network Configuration</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 3 | `NETWORK_CONFIG` | Network configuration |
| 48 | `NET_CONNECT` | Connect network |
| 49 | `NET_DISCONNECT` | Disconnect network |
| 115 | `STATIC_LEASE` | DHCP static lease |
| 130 | `MULTI_APN_INFO` | Multi-APN information |
| 133 | `ROUTER_INFO` | Router information |
| 164 | `ROUTER_TABLE` | Routing table |
| 168 | `NETWORK_TOOLS` | Ping / Traceroute / DNS lookup |
| 169 | `DDNS` | Dynamic DNS |
| 172 | `NETWORK_SERVICE` | Network service toggle |
| 175 | `DNS_CONFIG` | DNS configuration |
| 205 | `SYS_INFO_NETWORK` | System network info |
| 206 | `WAN_INFO` | WAN information |
| 207 | `DEVICE_INFO` | Device information |
| 208 | `LAN_INFO` | LAN information |
| 213 | `APN_CONFIG` | APN configuration |
| 218 | `NETWORKSET_MODE` | Network mode setting |
| 222 | `AUTO_DIAL` | Auto dial toggle |
| 223 | `DHCPCLIENT_INFO` | DHCP client list |
| 251 | `IP_PASSTHROUGH` | IP passthrough |
| 258 | `SET_ARP_AGING` | ARP aging time |
| 277 | `NETWORKMODE_SWITCH` | Network mode switch |
| 285 | `WAN_WLAN_MODE` | WAN-WLAN mode |
| 288 | `RESCAN_NETWORK` | Rescan networks |
| 289 | `MUTIL_NETWORK_CONFIG` | Multi-network config |
| 290 | `MUTIL_VLAN_CONFIG` | Multi-VLAN config |
| 291 | `MULTI_WAN_INFO` | Multi-WAN info |
| 302 | `BROADBAND_SETTING` | Broadband (PPPoE) settings |
| 315 | `NETWORK_TOPOLOPY` | Network topology |
| 336 | `WAN_LINK_DETECT_SETTING` | WAN link detect |
| 443 | `DHCP_IPV6_SETTING` | DHCPv6 settings |
| 458 | `MULTI_IP_PASSTHROUGH` | Multi-IP passthrough |
| 459 | `TKLAN_CONFIG` | TKLAN configuration |
| 524 | `NETWORK_TOOLS_NAT_LIST` | NAT session list |
| 548 | `SYS_WORKING_MODE` | System working mode |

</details>

<details>
<summary><strong>Wireless</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 2 | `WIRELESS_CONFIG` | 2.4G wireless config |
| 103 | `FIND_AP` | Scan access points |
| 132 | `WPS_CONFIG` | WPS configuration |
| 209 | `WIFI_INFO` | 2.4G WiFi info |
| 210 | `WIFI5G_INFO` | 5G WiFi info |
| 211 | `WIRELESS5G_CONFIG` | 5G wireless config |
| 224 | `WIFI24G_LIST_INFO` | 2.4G connected clients |
| 225 | `WIFI5G_LIST_INFO` | 5G connected clients |
| 230 | `WIRELESS_ADVANCE` | 2.4G advanced settings |
| 231 | `WIRELESS5G_ADVANCE` | 5G advanced settings |
| 242 | `WLAN_5G_TPC` | 5G transmit power control |
| 243 | `WPS_PIN_CODE` | WPS PIN code |
| 244 | `OPEN_RANDOM_PIN` | Random WPS PIN |
| 278 | `WIRELESS_MACFILTER` | Wireless MAC filter |
| 314 | `MESH_SETTING` | Mesh network settings |
| 325 | `SET_WPS_SUCCESS_FLAG` | WPS success flag |
| 412 | `GET_AROUND_SSID` | Nearby SSIDs |
| 417 | `WIFI_INIT_STATUS` | WiFi init status |
| 423 | `WIRELESS_CONFIG_OD` | Wireless config (overdrive) |
| 424 | `WIRELESS_ADVANCE_OD` | Wireless advanced (OD) |
| 460 | `SMART_WIFI_SETTING` | Smart WiFi settings |
| 463 | `WIRELESS_SELECT` | Band selection |

</details>

<details>
<summary><strong>Firewall & Security</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 10 | `FIREWALL` | Firewall settings |
| 20 | `APPLY_FILTER` | Apply filter rules |
| 21 | `PORT_FILTER` | Port filter |
| 22 | `IP_FILTER` | IP filter |
| 23 | `MAC_FILTER` | MAC filter |
| 24 | `IP_MAC_BINDING` | IP-MAC binding |
| 25 | `SPEED_LIMIT` | Speed limit |
| 26 | `URL_FILTER` | URL filter |
| 27 | `OTHER_FILTER` | Other filter |
| 28 | `DEFAULT_FILTER` | Default filter |
| 29 | `URL_DEFAULT_FILTER` | URL default filter |
| 30 | `MAC_DEFAULT_FILTER` | MAC default filter |
| 31 | `FIRWALL_ACL_FILTER` | ACL filter |
| 32 | `IP_PORT_FILTER` | IP-port filter |
| 33 | `FIRWALL_UPNP` | Firewall UPnP |
| 83 | `ARP_BINDING` | ARP binding |
| 202 | `UPNP` | UPnP settings |
| 214 | `GET_DMZ` | DMZ settings |
| 215 | `FW_UPNP` | Firewall UPnP |
| 216 | `STATIC_ARP_BINDING` | Static ARP binding |
| 217 | `ACL_FILTER` | ACL filter |
| 275 | `DDOS_PROTECTION` | DDoS protection |
| 333 | `FW_UPNP_STATUS` | UPnP status |
| 345 | `FW_ACCESS_CONTROL_SIMPLE` | Simple access control |
| 367 | `FW_SWITCH_SETTING` | Firewall on/off |
| 427 | `CONE_NAT_SETTINGS` | Cone NAT |
| 428 | `ACCELERATE_PORT_EXCLUDE` | Acceleration port exclude |

</details>

<details>
<summary><strong>SMS & USSD</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 12 | `SMS_INFO` | Read SMS inbox |
| 13 | `SMS_SEND` | Send SMS |
| 14 | `SMS_DELETE` | Delete SMS |
| 15 | `SMS_DELETE_ALL` | Delete all SMS |
| 16 | `SMS_SETTING` | SMS settings |
| 125 | `GET_SMS_STATUS_REPORT` | SMS status report |
| 126 | `SET_SMS_STATUS_REPORT` | Set status report |
| 350 | `USSD_SEND` | Send USSD code |

</details>

<details>
<summary><strong>VPN</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 135 | `GRE_VPN` | GRE VPN |
| 167 | `PPTP_VPN` | PPTP VPN |
| 253 | `L2TP_SETTING` | L2TP settings |
| 259 | `PPTP_SETTING` | PPTP settings |
| 260 | `GRE_SETTING` | GRE settings |
| 272 | `VPN_CONFIG` | General VPN config |
| 279 | `L2TPV3_CONFIG` | L2TPv3 config |
| 281 | `IPSEC_CONFIG` | IPSec config |
| 332 | `VXLAN_SETTING` | VXLAN settings |
| 398 | `GET_L2TPV3_STATUS` | L2TPv3 status |
| 425 | `VPN_ONLY_ONE` | Enforce single VPN |

</details>

<details>
<summary><strong>Cellular / LTE / 5G</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 43 | `DEVICE_VERSION_INFO` | Device/firmware version |
| 45 | `LTE_AT` | Raw AT command |
| 82 | `GET_LTE_STATUS` | LTE connection status |
| 114 | `GET_PLMN_NUMBERS` | PLMN list |
| 116 | `SEARCH_PLMN` | Scan PLMNs |
| 131 | `IMSI_PREFIX_LIST` | IMSI prefix list |
| 134 | `QUERY_SIM_STATUS` | SIM card status |
| 157 | `GET_SUPPORT_BANDS` | Supported bands |
| 160 | `LOCK_PHY_CELL` | Lock physical cell |
| 161 | `LOCK_BAND` | Lock frequency band |
| 219 | `LOCK_PLMN` | Lock to PLMN |
| 220 | `DATA_ROAMING` | Data roaming toggle |
| 226 | `FLIGHT_MODE_INFO` | Flight mode |
| 227 | `DATA_SWITCH` | Mobile data on/off |
| 228 | `SCCAN_PLMN` | Scan PLMNs |
| 246 | `CHANGE_CARD_TYPE` | Change SIM card type |
| 247 | `GET_ESIM_INFO` | eSIM information |
| 248 | `APN_INFO_PROCESS` | APN info process |
| 249 | `RESET_ESIM_INFO` | Reset eSIM |
| 250 | `DOWNLOAD_ESIM_INFO` | Download eSIM profile |
| 261 | `ESIM_URL_SETTING` | eSIM download URL |
| 266 | `LTE_CALIBRATION` | LTE calibration |
| 267 | `NR_CALIBRATION` | 5G NR calibration |
| 270 | `SEND_AT` | Send AT command |
| 273 | `GET_ENDC_INFO` | EN-DC (4G+5G) info |
| 286 | `CELL_PUNISHMENT` | Cell punishment / blacklist |
| 287 | `UE_CONFIG` | UE configuration |
| 293 | `NR_RSRP_THRESHOLD` | 5G RSRP threshold |
| 340 | `UNLOCK_SIM` | SIM unlock |
| 341 | `PCI_LOCK_ENABLE` | PCI lock enable |
| 342 | `PCI_SCAN` | PCI scan |
| 374 | `SIM_UNLOCK_RESET` | SIM unlock reset |
| 418 | `SCG_SETTING` | Secondary cell group |
| 437 | `MAIN_APN_MOVE_MULTI_APN` | APN to multi-APN |
| 461 | `DATA_SELF_REGISTRATION` | Data self-registration |

</details>

<details>
<summary><strong>IoT / Industrial</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 252 | `ONENET_SETTING` | OneNET platform |
| 254 | `SLICE_CONIFIG` | Network slicing |
| 255 | `SFP_IPA_SETTING` | SFP IPA settings |
| 299 | `MQTT_CONFIG` | MQTT configuration |
| 339 | `LINKDM_SETTING` | LinkDM settings |
| 353 | `DIDO_SETTING` | Digital I/O (DIDO) |
| 379 | `INDUSTRY_NETWORK_SET` | Industrial network |
| 380 | `MODBUS_SLAVE_SET` | Modbus TCP slave |
| 381 | `MODBUS_SLAVE_MODULE_SET` | Modbus module config |
| 387 | `MODBUS_SLAVE_SERIAL_DATA_DEBUG` | Modbus serial debug |
| 388 | `SERIAL_SETTING` | Serial port settings |
| 403 | `MQTT_SETTING` | MQTT runtime settings |
| 404 | `SERIAL_DATA_OPER` | Serial data operations |
| 416 | `UIS_MANAGEMENT_SETTING` | UIS management |
| 429 | `GNSS_CONFIG` | GNSS / GPS config |
| 438 | `IP_PACK` | IP pack settings |
| 467 | `AEP_CONFIG` | AEP platform config |
| 469 | `JT808_SETTING` | JT808 telematics protocol |

</details>

<details>
<summary><strong>VoIP / Telephony</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 283 | `GET_SIP_CONFIG` | SIP configuration |
| 284 | `SIP_ADVANCED_SETTING` | SIP advanced |
| 294 | `VOICE_ADVANCE_CONFIG` | Voice advanced |
| 295 | `VOICE_BASIC_CONFIG` | Voice basic |
| 296 | `VOLTE_CONFIG` | VoLTE configuration |
| 297 | `VOIP_ADVANCED_CONFIG` | VoIP advanced |
| 298 | `VOIP_CALL_CIPHER` | VoIP call encryption |
| 360 | `SET_PHONE_BOOK` | Save phone book entry |
| 361 | `GET_PHONE_BOOK` | Read phone book |
| 362 | `DEL_PHONE_BOOK` | Delete phone book entry |
| 426 | `SIP_ALG` | SIP ALG toggle |

</details>

<details>
<summary><strong>Parental Control</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 382 | `PARENTAL_CONTROL_SPEED` | Per-device speed limit |
| 383 | `PARENTAL_CONTROL_URL` | URL blacklist/whitelist |
| 385 | `PARENTAL_CONTROL_TIME` | Time-based access rules |
| 391 | `PARENT_MODEL` | Parent model config |

</details>

<details>
<summary><strong>TR-069 / Remote Management</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 166 | `TR069_REG` | TR-069 registration |
| 212 | `TR069_CONFIG` | TR-069 configuration |
| 268 | `TR069_LOG_SWITCH` | TR-069 log toggle |
| 344 | `SNMP_SETTING` | SNMP settings |
| 434 | `TR069_CONFIG_BRIEF` | TR-069 brief config |

</details>

<details>
<summary><strong>Firmware & Configuration Management</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 106 | `UPDATE_PARTIAL` | Partial OTA update |
| 112 | `RESTORE_DEFAULT` | Factory reset |
| 170 | `WRITE_TIME` | Write system time |
| 180 | `CONFIG_EXPORT` | Export config backup |
| 184 | `CONFIG_UPDATE` | Import config backup |
| 196 | `ONLINE_UPGRADE_AUTO` | Auto online upgrade |
| 198 | `REMOTE_UPGRADE` | Remote firmware upgrade |
| 199 | `CONFIG_LOADER` | Config loader |
| 204 | `GET_FILE_DATA` | Get file data |
| 238 | `DETECTION_VERSION_INFO` | Version detection |
| 239 | `UPGRADE_IMMEDIATELY` | Immediate upgrade |
| 240 | `SYS_AUTO_UPGRADE` | Auto upgrade toggle |
| 373 | `FOTA_SETTINGS` | FOTA settings |
| 480 | `FOTA_SETTINGS_NEW` | New FOTA settings |

</details>

<details>
<summary><strong>Logging & Diagnostics</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 183 | `PPPOE_LOG` | PPPoE log |
| 236 | `MODEM_LOG_SWITCH` | Modem log toggle |
| 241 | `EXPORT_LOG` | Export system log |
| 262 | `COMMLOG_BACKUP_TIME` | CommLog backup interval |
| 276 | `YOCTO_LOG_SWITCH` | Yocto log toggle |
| 321 | `SYNC_CLIENT_TIME` | Sync client clock |
| 322 | `LOG_INFO` | Log information |
| 366 | `EXPORT_HWSECURITY_LOG` | Hardware security log |
| 454 | `DIAL_LOG` | Dial log |
| 455 | `DEV_LOG` | Device log |
| 456 | `DEV_LOG_EXPORT` | Export device log |
| 457 | `DIAL_LOG_EXPORT` | Export dial log |
| 484 | `DEVICE_SELF_CHECK` | Self-diagnostic |

</details>

<details>
<summary><strong>Traffic & Monitoring</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 203 | `FLOW_MONITORING` | Real-time flow monitor |
| 337 | `TRAFFIC_LIMIT_SETTING` | Traffic limit rules |
| 405 | `TRAFFIC_SETTING` | Traffic settings |
| 406 | `TRAFFIC_INTERFACE_LIST` | Interface list |
| 407 | `TRAFFIC_DAY_STAT` | Daily statistics |
| 408 | `TRAFFIC_HOUR_STAT` | Hourly statistics |

</details>

<details>
<summary><strong>Hardware & Remote Control</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 234 | `SYS_SERVICE_SET` | System service toggle |
| 237 | `ADB_SWITCH` | ADB debug toggle |
| 245 | `REMOTE_PACKET_CAPTURE` | Remote packet capture |
| 257 | `DM_SETTING` | DM settings |
| 271 | `TELECOM_DM` | Telecom DM |
| 334 | `REMOTE_WEBPORT_SETTING` | Remote web port |
| 335 | `IPV6_REMOTElOGIN_CONTROL` | IPv6 remote login |
| 363 | `CHANGE_ANTENNA_STATUS` | Antenna control |
| 371 | `SLEEP_SETTINGS` | Sleep mode |
| 376 | `NFC_SETTING` | NFC settings |
| 378 | `LIGHTS_OUT_SETTING` | Lights-out mode |
| 419 | `REMOTE_CTRL_SET` | Remote control config |
| 420 | `REMOTE_CTRL_ACTION` | Remote control action |
| 441 | `OTG_ADAPTION` | USB OTG adaption |
| 514 | `FAKE_POWEROFF` | Fake power off |
| 518 | `USB_TUNING` | USB tuning |
| 527 | `BATTERY_CHARGE_ENABLE` | Battery charge toggle |
| 530 | `PING_PONG_TOGGLING` | Ping-pong toggle |
| 547 | `USB_NETWORK_PROTOCOL_SETTING` | USB NCM/RNDIS/EEM |
| 551 | `TA_LIMIT_SW` | Timing advance limit |

</details>

<details>
<summary><strong>Diagnostic & High-Level Status (1000+)</strong></summary>

| CMD | Constant | Description |
|-----|----------|-------------|
| 1001 | `GETDEVICEINFO` | Full device info |
| 1003 | `GETGLOBESTATUS` | Global status snapshot |
| 1014 | `BATTERYINFO` | Battery level & status |
| 1015 | `CPURATIOINFO` | CPU utilization |
| 1016 | `GET_TEMPERATURE_GRAPH_DATA` | Temperature history |

</details>

---

## 🛠 Frontend Reference

### Global Objects

| Object | Purpose |
|--------|---------|
| `Page` | Central SPA controller — API calls, rendering, state |
| `RequestCmd` | All command code constants |
| `Url` | Endpoint paths (`/cgi-bin/http.cgi`, `/index.html`, etc.) |
| `MenuItem` | Menu definitions with `cmd`, `url`, `label`, `order` |
| `AlertUtil` | Alert dialogs |
| `WlanPara` | WLAN parameter store |

### Utility Libraries

| Library | Key Methods |
|---------|-------------|
| `ConvertUtil` | `ip4ToNum()`, `parseSingalLevel()`, `parseUptime()`, `parseFindAp()` |
| `CheckUtil` | `checkIp()`, `checkMac()`, `checkPort()`, `checkMask()`, `checkForm()` |
| `FormatUtil` | `formatBytes()`, `formatIP()`, `formatMAC()` |
| `SysUtil` | `reboot(type)`, `parseJSON()` |
| `CookieUtil` | `get()`, `set()`, `delete()` |
| `Md5` | `md5(string)` — **always use for passwords** |

### UI Dialog Functions

```javascript
fyAlertMsgLoading("Applying settings...");   // Spinner modal
fyAlertMsgSuccess("Done!");                  // Green checkmark
fyAlertMsgFail("Something went wrong.");     // Red X icon
fyConfirmMsg("Are you sure?", onOk, onCancel); // OK / Cancel dialog
fyAlertDestory();                             // Close any open dialog
```

### Standard API Call Pattern

```javascript
fyAlertMsgLoading("Fetching data...");

Page.postJSON({
  json: {
    cmd: RequestCmd.WAN_INFO,
    method: JSONMethod.GET
  },
  success: function(response) {
    fyAlertDestory();
    if (response.success) {
      // render data
    } else {
      fyAlertMsgFail(response.message);
    }
  },
  error: function() {
    fyAlertDestory();
    fyAlertMsgFail("Network error");
  }
});
```

### Constants

| Constant | Value | Use |
|----------|-------|-----|
| `ProgressTime.REBOOT` | 120 s | Reboot timeout |
| `ProgressTime.FIND_AP` | 15 s | AP scan timeout |
| `ProgressTime.SEARCH_PLMN` | 120 s | PLMN scan timeout |
| `ProgressTime.REMOTE_UPGRADE` | 240 s | Remote upgrade timeout |

### Enums

| Enum | Values |
|------|--------|
| `JSONMethod` | `GET`, `POST` |
| `Network` | `LAN`, `WAN` |
| `SortDirection` | `asc`, `desc` |
| `UpdateType` | `CLIENT`, `SERVER` |
| `RENOOTTYPE` | `NORMAL_REBOOT(1)`, `CONFIG_CHANGE(2)`, `RESTORE_SETTING(3)`, `UPDATE_REBOOT(5)` |

### User Levels

| Level | Role | Access |
|-------|------|--------|
| 1 | Admin | Full access |
| 2 | User | Standard access |
| 3 | Guest | Read-only |

---

## 🗺 Navigation Map

```
Login (cmd: 100)
 └── Index (cmd: 80)
      ├── 📊 Dashboard (401)
      ├── ℹ️ System Info
      │    ├── System (0) · Device (207) · WAN (206)
      │    ├── LAN (208) · WiFi 2.4G (209) · WiFi 5G (210)
      ├── ⚙️ Network Settings
      │    ├── DHCP (3) · APN (213) · DNS (175) · Multi-WAN (291)
      ├── 📶 Wireless
      │    ├── 2.4G Config (2) · 5G Config (211) · WPS (132) · Mesh (314)
      ├── 🛡️ Security
      │    ├── Firewall (10) · IP Filter (22) · MAC Filter (23) · URL Filter (26)
      ├── 💬 SMS
      │    ├── Inbox (12) · Send (13) · Settings (16)
      ├── 🔒 VPN
      │    ├── GRE (260) · PPTP (259) · L2TP (253) · IPSec (281)
      ├── 🔧 Advanced
      │    ├── TR-069 (212) · SNMP (344) · DDNS (169) · Band Lock (161)
      └── 🖥️ System
           ├── Update (5) · Reboot (99) · Backup (180) · Logs (322)
```

---

## ⚙️ Engineering Best Practices

### 1. Session Expiry Recovery

Every router response includes `"success": true/false`. On `false`, the middleware must check whether the `SessionID` expired before retrying — re-authenticate via `cmd: 100` first, then replay the original command.

### 2. Polling Discipline

| Data | Strategy |
|------|----------|
| Live signal (`cmd: 104`) | Poll every **3 s**, **only** while signal page is visible |
| Dashboard overview (`cmd: 113`) | Poll every **5 s**, **only** while dashboard is visible |
| Traffic stats (`cmd: 115`) | Poll every **30 s** |
| Wi-Fi config (`cmd: 120`) | Fetch **once** on page load |
| IMEI / Identity (`cmd: 140`) | Fetch **once** on page load |

### 3. Caching

Respect `CACHE_TIMEOUT_SECONDS` from `.env` for all read-only endpoints. Multiple concurrent dashboard users should share cached responses rather than hammering the router.

### 4. Error Normalization

Always return a consistent error shape to the frontend regardless of router behavior:

```json
{
  "success": false,
  "error_code": "SESSION_EXPIRED",
  "message": "Session expired. Please retry."
}
```

### 5. Input Validation

**Never** pass raw client input to the router. Validate server-side:

- `ussd_string` — regex: `^\*\d{1,5}(\*\d+)*#$`
- `mac_filter_list` — `CheckUtil.checkMac()`
- `imei` — exactly 15 digits
- `ttl_value` — integer between 1–255
- All IP fields — `CheckUtil.checkIp()`

---

## 🔒 Security

| Measure | Implementation |
|---------|---------------|
| **Middleware auth** | Every API request requires `API_SECRET_KEY` header |
| **Password hashing** | Router passwords are MD5-hashed client-side before transmission |
| **Secret rotation** | Rotate `ROUTER_PASSWORD` and `API_SECRET_KEY` periodically |
| **Log sanitization** | Wi-Fi passwords, IMEI, and session tokens are never logged |
| **Rate limiting** | IMEI flash, band lock, and MAC block endpoints are rate-limited |
| **Input sanitization** | All user input validated server-side before forwarding |
| **No direct exposure** | Router CGI is never accessible from the public internet |
| **Session isolation** | Each browser session gets its own `sessionId` + `token` |

---

## 📁 Project Structure

```
netcontrol/
├── .env.example              # Environment variable template
├── .gitignore
├── LICENSE
├── README.md
├── package.json
├── server/
│   ├── index.js              # Express entry point
│   ├── middleware/
│   │   ├── auth.js           # API key validation
│   │   ├── cache.js          # In-memory TTL cache
│   │   └── validate.js       # Input sanitization
│   ├── routes/
│   │   ├── dashboard.js      # Overview, traffic, status
│   │   ├── signal.js         # Signal monitor, band lock
│   │   ├── wifi.js           # SSID/password management
│   │   ├── devices.js        # Connected clients, MAC filter
│   │   ├── sms.js            # SMS & USSD gateway
│   │   ├── identity.js       # IMEI, TTL spoofing
│   │   ├── network.js        # WAN, LAN, DNS, DHCP
│   │   ├── firewall.js       # Filters, ACL, UPnP
│   │   ├── vpn.js            # GRE, PPTP, L2TP, IPSec
│   │   ├── system.js         # Logs, upgrade, backup
│   │   └── iot.js            # MQTT, Modbus, Serial, GNSS
│   └── utils/
│       ├── router.js         # Router session & command sender
│       └── helpers.js        # Data transformers
├── public/
│   ├── index.html            # SPA shell
│   ├── login.html            # Login page
│   ├── css/
│   ├── js/
│   │   ├── app.js            # Page controller & globals
│   │   ├── commands.js       # RequestCmd constants
│   │   ├── urls.js           # Url endpoint constants
│   │   ├── utils.js          # Convert/Check/Format/Sys/Cookie/Md5
│   │   └── i18n/
│   │       ├── en.js
│   │       └── cn.js
│   └── html/
│       ├── dashboard/
│       ├── info/
│       ├── config/
│       ├── firewall/
│       ├── sms/
│       ├── vpn/
│       └── system/
└── docs/
    ├── API_REFERENCE.md
    └── COMMAND_DOCUMENTATION.md
```

---

## 🌍 Multi-Language Support

The interface supports multiple languages via the `CHANGE_LANGUAGE` command (`cmd: 97`) and i18n dictionaries under `public/js/i18n/`.

| Code | Language |
|------|----------|
| `cn` | Chinese (Simplified) |
| `en` | English |

Additional languages can be added by creating a new dictionary file and registering it with the `Page.language` property.

---

## 🤝 Contributing

1. **Fork** the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m 'Add my feature'`
4. Push to the branch: `git push origin feature/my-feature`
5. Open a **Pull Request**

### Development Guidelines

- Follow existing code style (ESLint config included)
- Add JSDoc comments for new utility functions
- Test all router commands against a live device before submitting
- Never hardcode credentials — use `.env`
- Sanitize all new input fields server-side

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

---

<div align="center">

**Built for the ZLT X25 · Compatible with CGi-API CPE routers**

Made with ⚡ by [Your Name](https://github.com/your-username)

</div>
```

