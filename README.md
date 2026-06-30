# 🔌 NetControl — ZLT X25 Dashboard Integration Documentation

This document describes how to integrate every section of the **NetControl** dashboard frontend with the **ZLT X25** router through your custom API (backend middleware).

---

## 📑 Table of Contents
1. [Environment Setup (.env)](#1-environment-setup-env)
2. [Dashboard Sections Guide](#2-dashboard-sections-guide)
    * [📊 Dashboard Overview](#-dashboard-overview)
    * [📡 Live Signal Monitor & Band Locking](#-live-signal-monitor--band-locking)
    * [📶 Wi-Fi Configuration](#-wi-fi-configuration)
    * [📱 Connected Devices & Access Control](#-connected-devices--access-control)
    * [💬 USSD & SMS Gateway](#-ussd--sms-gateway)
    * [🛡 IMEI Changer & Identity Masking](#-imei-changer--identity-masking)
    * [🛠 TTL Spoofing (Bypass Controls)](#-ttl-spoofing-bypass-controls)
3. [Engineering Best Practices](#3-engineering-best-practices)
4. [Security Notes](#4-security-notes)

---

## 1. Environment Setup (.env)

For your backend to communicate with the router securely and reliably, your `.env` file must define the following variables:

```env
ROUTER_URL="http://192.168.0.1"
ROUTER_USERNAME="admin"
ROUTER_PASSWORD="your_password_here"
CACHE_TIMEOUT_SECONDS=3
API_SECRET_KEY="nc_live_xxxxxxxxxxxxxxxxxxxx"
PORT=5000
```

> ⚠️ Never commit `.env` to version control. Use a secrets manager (e.g. Doppler, Vault, or your hosting provider's environment variable store) in production.

---

## 2. Dashboard Sections Guide

### 📊 Dashboard Overview

Displays overall network status, connected device count, router uptime, and traffic statistics.

- **Router commands:** `cmd: 113` (Overview), `cmd: 115` (Traffic)
- **Request payload (POST):**
  ```json
  { "isPost": "1", "cmd": 113 }
  ```
- **Backend processing logic:**
  - **Uptime:** convert seconds to hours — `hours = data.uptime / 3600`
  - **Network type:** read `data.network_type_str` (e.g. `"4G+"`)
  - **Data usage (`cmd: 115`):** router returns bytes; divide by `1,073,741,824` to get **GB**
- **Clean response sent to the frontend:**
  ```json
  {
    "status": "online",
    "network_type": "4G+",
    "operator": "Airtel Tanzania",
    "uptime_hours": 24.2,
    "today_traffic_gb": { "download": 1.8, "upload": 0.6 }
  }
  ```

---

### 📡 Live Signal Monitor & Band Locking

Displays real-time signal strength (RSRP, SINR, RSRQ) and allows locking the SIM to specific frequency bands.

- **Router commands:** `cmd: 104` (Signal stats), `cmd: 134` (Band lock)
- **Read signal payload (POST `cmd: 104`):**
  ```json
  { "isPost": "1", "cmd": 104 }
  ```
- **Expected data from router:** raw values for `rsrp`, `sinr`, `rsrq`, `pci` (Cell ID), and `band`.
- **Band lock payload (POST `cmd: 134`):**
  To lock the router to specific bands (e.g. N3 and N78, as set in the template):
  ```json
  {
    "isPost": "1",
    "cmd": 134,
    "lte_band": "1,3",
    "nr_band": "3,78"
  }
  ```
  *(`lte_band` = 4G frequencies, `nr_band` = 5G frequencies)*

---

### 📶 Wi-Fi Configuration

Section for changing the Wi-Fi name (SSID), password, and toggling the guest network.

- **Router commands:** `cmd: 120` (Read Wi-Fi config), `cmd: 121` (Update Wi-Fi config)
- **Read payload (POST `cmd: 120`):**
  ```json
  { "isPost": "1", "cmd": 120 }
  ```
- **Save new settings payload (`cmd: 121`):**
  Triggered when the user clicks "Save 2.4 GHz Settings" or "Save 5 GHz Settings":
  ```json
  {
    "isPost": "1",
    "cmd": 121,
    "wlan2g_ssid": "Airtel_X25A_2927",
    "wlan2g_wpapsk": "********",
    "wlan5g_ssid": "Airtel_X25A_2927_5G",
    "wlan5g_wpapsk": "********"
  }
  ```
  > 🔒 Never log or echo Wi-Fi passwords back to the client in plaintext API responses.

---

### 📱 Connected Devices & Access Control

Lists devices connected to the network and allows kicking/blocking a device.

- **Router commands:** `cmd: 105` (Device list), `cmd: 106` (Block MAC address)
- **Read devices payload (POST `cmd: 105`):**
  ```json
  { "isPost": "1", "cmd": 105 }
  ```
- **Backend processing logic:** the router returns an array of devices with `ip`, `mac`, `dev_name`, and `associated_wlan` (2.4G or 5G).
- **Block device payload (Kick — POST `cmd: 106`):**
  To block a device by its MAC address:
  ```json
  {
    "isPost": "1",
    "cmd": 106,
    "mac_filter_enable": "1",
    "mac_filter_policy": "0",
    "mac_filter_list": "DE:AD:BE:EF:00:01"
  }
  ```
  *(`policy: "0"` = blacklist mode — blocks only the MAC addresses listed)*

---

### 💬 USSD & SMS Gateway

Reads incoming SMS messages, forwards them to WhatsApp/Telegram, and sends USSD codes (e.g. for purchasing bundles).

- **Router commands:** `cmd: 118` (Read SMS), `cmd: 116` (Send USSD)
- **Read SMS payload (POST `cmd: 118`):**
  ```json
  { "isPost": "1", "cmd": 118, "page_index": 1, "read_count": 10 }
  ```
- **Send USSD payload (POST `cmd: 116`):**
  Triggered when the user enters a code like `*149*01#` and clicks "Send USSD":
  ```json
  {
    "isPost": "1",
    "cmd": 116,
    "ussd_string": "*149*01#"
  }
  ```
  *The router's response contains the network's reply text (e.g. "Press 1 to buy a bundle").*

---

### 🛡 IMEI Changer & Identity Masking

Changes the router's IMEI to mask its device identity (appearing as a smartphone) — typically used to access cheaper data bundles.

- **Router commands:** `cmd: 140` (Read current IMEI), `cmd: 141` (Flash new IMEI)
- **Flash new IMEI payload (POST `cmd: 141`):**
  ```json
  {
    "isPost": "1",
    "cmd": 141,
    "imei": "358942109876543"
  }
  ```
  > ⚙️ **Technical note:** after this command succeeds, the backend must automatically send a follow-up reboot command (`cmd: 136`) so the router restarts and picks up the new IMEI.

---

### 🛠 TTL Spoofing (Bypass Controls)

Modifies the Time-To-Live (TTL) value to prevent the ISP from detecting hotspot/tethering usage.

- **Router commands:** `cmd: 152` (TTL config)
- **Save TTL payload (POST `cmd: 152`):**
  ```json
  {
    "isPost": "1",
    "cmd": 152,
    "ttl_enable": "1",
    "ttl_value": "64"
  }
  ```

---

## 3. Engineering Best Practices

1. **Command failure handling:**
   Every router response includes a `"success": true/false` field. On `false`, do not blindly retry — first check whether the `SessionID` has expired, and if so, re-authenticate via the login endpoint (`cmd: 145`) before retrying the original command.

2. **Polling vs. one-time fetch:**
   - **Live signal data** (`cmd: 104`) should be polled every 3 seconds, and **only** while the user is on the "Live Signal" page. Stop polling when the user navigates away.
   - **Wi-Fi config and identity data** (`cmd: 120`, `cmd: 140`) should be fetched **once**, when the page loads — no repeated polling needed.

3. **Caching:**
   Respect `CACHE_TIMEOUT_SECONDS` from `.env` for read-only endpoints (overview, traffic, signal) to avoid hammering the router with redundant requests from multiple concurrent dashboard users.

4. **Error responses to the frontend:**
   Normalize all router errors into a consistent shape, e.g.:
   ```json
   { "success": false, "error_code": "SESSION_EXPIRED", "message": "Please retry" }
   ```
   so the frontend doesn't need to know router-specific quirks.

---

## 4. Security Notes

- Treat `ROUTER_PASSWORD` and `API_SECRET_KEY` as production secrets — rotate them periodically.
- Require `API_SECRET_KEY` (or a proper auth token) on every request to your middleware; never expose router commands directly to the public internet without authentication.
- Mask or omit sensitive fields (Wi-Fi passwords, IMEI, raw session tokens) in logs.
- Rate-limit sensitive actions (IMEI flashing, band locking, MAC blocking) to prevent abuse or accidental router lockup.
- Validate all user input server-side (e.g. `ussd_string`, `mac_filter_list`, `imei`) before forwarding to the router — never pass raw client input straight through.
