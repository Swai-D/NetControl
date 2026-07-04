```markdown
# CPE Router Management Interface — Complete Technical Documentation

 **Version:** 1.0  
 **Last Updated:** 2024  
 **Scope:** Full API reference, architecture guide, and implementation handbook for the Customer Premises Equipment (CPE) web management interface.

---

## Table of Contents

1. [Overview](#1-overview)
2. [Architecture & Global Objects](#2-architecture--global-objects)
3. [URL Endpoints](#3-url-endpoints)
4. [Authentication & Session Management](#4-authentication--session-management)
5. [RequestCmd — Complete Command Reference](#5-requestcmd--complete-command-reference)
   - 5.1 [Full Command Table](#51-full-command-table)
   - 5.2 [Category Groupings](#52-category-groupings)
6. [Constants & Configuration Values](#6-constants--configuration-values)
7. [Enumerations & Types](#7-enumerations--types)
8. [Status Codes & Descriptors](#8-status-codes--descriptors)
9. [Utility Functions Reference](#9-utility-functions-reference)
10. [Page Controller — Properties & Methods](#10-page-controller--properties--methods)
11. [Menu Structure & Navigation](#11-menu-structure--navigation)
12. [UI Components & Dialog Functions](#12-ui-components--dialog-functions)
13. [Common Usage Patterns](#13-common-usage-patterns)
14. [Error Handling & System Messages](#14-error-handling--system-messages)
15. [Multi-Language Support](#15-multi-language-support)
16. [Quick Reference Cheat Sheet](#16-quick-reference-cheat-sheet)

---

## 1. Overview

This document provides a comprehensive reference for the CPE (Customer Premises Equipment) router management interface. The application is a single-page web application that communicates with the router's backend via JSON API calls through a common CGI endpoint.

### Feature Coverage

| Domain | Capabilities |
|--------|-------------|
| **Network** | WAN/LAN/DHCP configuration, DNS, Multi-WAN, VLAN, IP Passthrough |
| **Wireless** | 2.4 GHz & 5 GHz WiFi, WPS, Mesh, Smart WiFi, MAC Filtering |
| **Cellular** | LTE/5G management, Band Lock, PLMN, eSIM, Cell Lock |
| **Security** | Firewall, IP/MAC/URL/Port filtering, DDOS Protection, ACL, UPnP |
| **VPN** | GRE, PPTP, L2TP, L2TPv3, IPSec |
| **IoT/Industry** | MQTT, Modbus, Serial, JT808, GNSS, DIDO |
| **Voice** | VoIP, SIP, VoLTE |
| **Management** | TR-069, SNMP, DM, Remote Control, FOTA |
| **Parental** | Speed limits, URL filtering, Time controls |
| **System** | Logs, Diagnostics, Upgrades, Backup/Restore |

---

## 2. Architecture & Global Objects

The application relies on several global singleton objects that provide utilities, state management, and configuration throughout the interface.

### 2.1 Core Global Variables

| Variable | Type | Description |
|----------|------|-------------|
| `AlertUtil` | Object | Alert utility functions (`alertMsg`, `confirm`) |
| `WlanPara` | Object | WLAN parameter storage |
| `Page` | Object | Main page controller object (see [Section 10](#10-page-controller--properties--methods)) |
| `ProgressTime` | Object | Progress time constants (see [Section 6.1](#61-progress-time-constants)) |
| `seniorHide` | Object | Hide settings for web pages |
| `RequestCmd` | Object | All command codes (see [Section 5](#5-requestcmd--complete-command-reference)) |
| `Url` | Object | URL endpoints (see [Section 3](#3-url-endpoints)) |
| `MenuItem` | Object | Menu item definitions (see [Section 11](#11-menu-structure--navigation)) |
| `SortDirection` | Object | Sort directions (`asc`, `desc`) |
| `UpdateType` | Object | Update types (`CLIENT`, `SERVER`) |
| `Network` | Object | Network types (`LAN`, `WAN`) |
| `JSONMethod` | Object | JSON request methods (`GET`, `POST`) |

### 2.2 Utility Objects

| Utility | Purpose | Key Methods |
|---------|---------|-------------|
| `ConvertUtil` | Data type conversions | `ip4ToNum`, `ip4ToBytes`, `parseSingalLevel`, `parseHex`, `parseFindAp`, `parseUptime`, `parseUptime2` |
| `SysUtil` | System-level operations | Reboot, JSON parsing |
| `FormatUtil` | Data formatting | Bytes, IP addresses, MAC addresses |
| `CheckUtil` | Input validation | `checkIp`, `checkMac`, `checkPort`, `checkNumber`, `checkPwd`, `checkSSID`, `checkMask`, `checkRange`, `checkForm` |
| `CookieUtil` | Cookie management | Get, set, delete cookies |
| `DivUtil` | DOM manipulation | Show/hide/toggle elements |
| `StatusUtil` | Status display | Format and display status indicators |
| `StringBuilder` | String operations | Efficient string concatenation |
| `DoubleInt` | Large number handling | Double integer arithmetic |
| `Uri` | URL parsing | Parse, build, manipulate URLs |
| `Md5` | Cryptographic hashing | MD5 hash generation |

### 2.3 Session Storage Variables

These values are stored in `sessionStorage` and persist for the duration of the browser session:

| Variable | Description |
|----------|-------------|
| `sessionId` | Current session identifier — required for authenticated API calls |
| `token` | Authentication token — sent with requests for validation |
| `signal_lvl` | Current signal level value (1–6) |
| `sim_info` | SIM information status |
| `flowLimitFlag` | Flow limit flag — indicates if data limits are active |
| `theme` | UI theme setting |
| `fake_version` | Fake/override firmware version |
| `real_fwversion` | Actual firmware version from device |

---

## 3. URL Endpoints

All endpoints are relative to the device's base URL (typically `http://192.168.0.1` or `http://192.168.1.1`).

| Constant | Path | Description |
|----------|------|-------------|
| `Url.LOGIN` | `/login.html` | Login page — entry point for unauthenticated users |
| `Url.INDEX` | `/index.html` | Main dashboard — SPA root after authentication |
| `Url.PASSWD` | `/html/changePasswd.html` | Password change page |
| `Url.DEFAULT_CGI` | `/cgi-bin/http.cgi` | **Default CGI endpoint** — all JSON API calls route through this |

**Important:** All `Page.postJSON()` calls are sent as POST requests to `/cgi-bin/http.cgi` regardless of whether the logical method is `GET` or `POST`. The `method` field inside the JSON body determines the operation type.

---

## 4. Authentication & Session Management

### 4.1 Authentication Flow

```
┌──────────┐     POST /cgi-bin/http.cgi      ┌──────────┐
│  Client  │  ─────────────────────────────►  │  Server  │
│          │  { cmd: 100, username, password } │          │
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

### 4.2 Login Request

```javascript
Page.postJSON({
    json: {
        cmd: RequestCmd.LOGIN,          // 100
        username: username,
        password: Md5.md5(password),    // MD5 hashed
        method: JSONMethod.POST         // "POST"
    },
    success: function(response) {
        if (response.success) {
            sessionStorage.sessionId = response.sessionId;
            sessionStorage.token = response.token;
            window.location.href = Url.INDEX;
        }
    },
    error: function() {
        fyAlertMsgFail("Login failed");
    }
});
```

### 4.3 Session Lifecycle

| Operation | CMD | Description |
|-----------|-----|-------------|
| Login | 100 | Authenticate and obtain session |
| Logout | 101 | Terminate session |
| Get Next Login Time | 232 | Check when session expires |
| Reset Login Time | 233 | Refresh session timeout |
| Set Hash | 269 | Update session hash for security |
| Reset First Login Flag | 499 | Clear first-login indicator |

### 4.4 Password Management

| Operation | CMD | Description |
|-----------|-----|-------------|
| Change Password | 102 | Update user password |
| Change Username | 98 | Update username |

---

## 5. RequestCmd — Complete Command Reference

### 5.1 Full Command Table

| CMD Code | Function Name | Description |
|----------|---------------|-------------|
| 0 | `SYS_INFO` | System Information |
| 2 | `WIRELESS_CONFIG` | Wireless Configuration |
| 3 | `NETWORK_CONFIG` | Network Configuration |
| 5 | `SYS_UPDATE` | System Update |
| 6 | `SYS_REBOOT` | System Reboot |
| 10 | `FIREWALL` | Firewall Settings |
| 11 | `SET_DATETIME` | Set Date/Time |
| 12 | `SMS_INFO` | SMS Information |
| 13 | `SMS_SEND` | Send SMS |
| 14 | `SMS_DELETE` | Delete SMS |
| 15 | `SMS_DELETE_ALL` | Delete All SMS |
| 16 | `SMS_SETTING` | SMS Settings |
| 17 | `SYS_LOG` | System Log |
| 18 | `FLOW_INFO` | Flow/Data Usage Information |
| 19 | `MODULE_LOG` | Module Log |
| 20 | `APPLY_FILTER` | Apply Filter |
| 21 | `PORT_FILTER` | Port Filter |
| 22 | `IP_FILTER` | IP Filter |
| 23 | `MAC_FILTER` | MAC Filter |
| 24 | `IP_MAC_BINDING` | IP-MAC Binding |
| 25 | `SPEED_LIMIT` | Speed Limit |
| 26 | `URL_FILTER` | URL Filter |
| 27 | `OTHER_FILTER` | Other Filter |
| 28 | `DEFAULT_FILTER` | Default Filter |
| 29 | `URL_DEFAULT_FILTER` | URL Default Filter |
| 30 | `MAC_DEFAULT_FILTER` | MAC Default Filter |
| 31 | `FIRWALL_ACL_FILTER` | Firewall ACL Filter |
| 32 | `IP_PORT_FILTER` | IP Port Filter |
| 33 | `FIRWALL_UPNP` | Firewall UPNP |
| 43 | `DEVICE_VERSION_INFO` | Device Version Information |
| 45 | `LTE_AT` | LTE AT Commands |
| 48 | `NET_CONNECT` | Network Connect |
| 49 | `NET_DISCONNECT` | Network Disconnect |
| 50 | `GET_HTML` | Get HTML Page |
| 51 | `MODEM_CMD` | Modem Command |
| 80 | `INIT_PAGE` | Initialize Page |
| 82 | `GET_LTE_STATUS` | Get LTE Status |
| 83 | `ARP_BINDING` | ARP Binding |
| 97 | `CHANGE_LANGUAGE` | Change Language |
| 98 | `CHANGE_USERNAME` | Change Username |
| 99 | `REBOOT` | Reboot Device |
| 100 | `LOGIN` | User Login |
| 101 | `LOGOUT` | User Logout |
| 102 | `CHANGE_PASSWD` | Change Password |
| 103 | `FIND_AP` | Find Access Points |
| 104 | `GET_DEVICE_NAME` | Get Device Name |
| 106 | `UPDATE_PARTIAL` | Partial Update |
| 112 | `RESTORE_DEFAULT` | Restore Default Settings |
| 113 | `GET_SYS_STATUS` | Get System Status |
| 114 | `GET_PLMN_NUMBERS` | Get PLMN Numbers |
| 115 | `STATIC_LEASE` | Static Lease (DHCP) |
| 116 | `SEARCH_PLMN` | Search PLMN |
| 125 | `GET_SMS_STATUS_REPORT` | Get SMS Status Report |
| 126 | `SET_SMS_STATUS_REPORT` | Set SMS Status Report |
| 130 | `MULTI_APN_INFO` | Multi-APN Information |
| 131 | `IMSI_PREFIX_LIST` | IMSI Prefix List |
| 132 | `WPS_CONFIG` | WPS Configuration |
| 133 | `ROUTER_INFO` | Router Information |
| 134 | `QUERY_SIM_STATUS` | Query SIM Status |
| 135 | `GRE_VPN` | GRE VPN Configuration |
| 157 | `GET_SUPPORT_BANDS` | Get Supported Bands |
| 160 | `LOCK_PHY_CELL` | Lock Physical Cell |
| 161 | `LOCK_BAND` | Lock Band |
| 164 | `ROUTER_TABLE` | Router Table |
| 166 | `TR069_REG` | TR-069 Registration |
| 167 | `PPTP_VPN` | PPTP VPN Configuration |
| 168 | `NETWORK_TOOLS` | Network Tools |
| 169 | `DDNS` | Dynamic DNS |
| 170 | `WRITE_TIME` | Write Time |
| 172 | `NETWORK_SERVICE` | Network Service |
| 175 | `DNS_CONFIG` | DNS Configuration |
| 180 | `CONFIG_EXPORT` | Export Configuration |
| 183 | `PPPOE_LOG` | PPPoE Log |
| 184 | `CONFIG_UPDATE` | Configuration Update |
| 196 | `ONLINE_UPGRADE_AUTO` | Online Auto Upgrade |
| 198 | `REMOTE_UPGRADE` | Remote Upgrade |
| 199 | `CONFIG_LOADER` | Configuration Loader |
| 202 | `UPNP` | UPNP Settings |
| 203 | `FLOW_MONITORING` | Flow Monitoring |
| 204 | `GET_FILE_DATA` | Get File Data |
| 205 | `SYS_INFO_NETWORK` | System Network Information |
| 206 | `WAN_INFO` | WAN Information |
| 207 | `DEVICE_INFO` | Device Information |
| 208 | `LAN_INFO` | LAN Information |
| 209 | `WIFI_INFO` | WiFi Information |
| 210 | `WIFI5G_INFO` | 5G WiFi Information |
| 211 | `WIRELESS5G_CONFIG` | 5G Wireless Configuration |
| 212 | `TR069_CONFIG` | TR-069 Configuration |
| 213 | `APN_CONFIG` | APN Configuration |
| 214 | `GET_DMZ` | Get DMZ Settings |
| 215 | `FW_UPNP` | Firewall UPNP |
| 216 | `STATIC_ARP_BINDING` | Static ARP Binding |
| 217 | `ACL_FILTER` | ACL Filter |
| 218 | `NETWORKSET_MODE` | Network Mode Setting |
| 219 | `LOCK_PLMN` | Lock PLMN |
| 220 | `DATA_ROAMING` | Data Roaming |
| 221 | `DDNS_DATA` | DDNS Data |
| 222 | `AUTO_DIAL` | Auto Dial |
| 223 | `DHCPCLIENT_INFO` | DHCP Client Information |
| 224 | `WIFI24G_LIST_INFO` | 2.4G WiFi List Information |
| 225 | `WIFI5G_LIST_INFO` | 5G WiFi List Information |
| 226 | `FLIGHT_MODE_INFO` | Flight Mode Information |
| 227 | `DATA_SWITCH` | Data Switch |
| 228 | `SCCAN_PLMN` | Scan PLMN |
| 229 | `INPUT_8198D_LOGIN` | 8198D Login Input |
| 230 | `WIRELESS_ADVANCE` | Wireless Advanced Settings |
| 231 | `WIRELESS5G_ADVANCE` | 5G Wireless Advanced Settings |
| 232 | `GET_NEXT_LOGIN_TIME` | Get Next Login Time |
| 233 | `RESET_LOGIN_TIME` | Reset Login Time |
| 234 | `SYS_SERVICE_SET` | System Service Settings |
| 235 | `DISPLAY_SOLUTION_MODE` | Display Solution Mode |
| 236 | `MODEM_LOG_SWITCH` | Modem Log Switch |
| 237 | `ADB_SWITCH` | ADB Switch |
| 238 | `DETECTION_VERSION_INFO` | Detection Version Information |
| 239 | `UPGRADE_IMMEDIATELY` | Upgrade Immediately |
| 240 | `SYS_AUTO_UPGRADE` | System Auto Upgrade |
| 241 | `EXPORT_LOG` | Export Log |
| 242 | `WLAN_5G_TPC` | WLAN 5G TPC |
| 243 | `WPS_PIN_CODE` | WPS PIN Code |
| 244 | `OPEN_RANDOM_PIN` | Open Random PIN |
| 245 | `REMOTE_PACKET_CAPTURE` | Remote Packet Capture |
| 246 | `CHANGE_CARD_TYPE` | Change Card Type |
| 247 | `GET_ESIM_INFO` | Get eSIM Information |
| 248 | `APN_INFO_PROCESS` | APN Information Process |
| 249 | `RESET_ESIM_INFO` | Reset eSIM Information |
| 250 | `DOWNLOAD_ESIM_INFO` | Download eSIM Information |
| 251 | `IP_PASSTHROUGH` | IP Passthrough |
| 252 | `ONENET_SETTING` | OneNET Settings |
| 253 | `L2TP_SETTING` | L2TP Settings |
| 254 | `SLICE_CONIFIG` | Slice Configuration |
| 255 | `SFP_IPA_SETTING` | SFP IPA Settings |
| 257 | `DM_SETTING` | DM Settings |
| 258 | `SET_ARP_AGING` | Set ARP Aging |
| 259 | `PPTP_SETTING` | PPTP Settings |
| 260 | `GRE_SETTING` | GRE Settings |
| 261 | `ESIM_URL_SETTING` | eSIM URL Settings |
| 262 | `COMMLOG_BACKUP_TIME` | CommLog Backup Time |
| 263 | `TIME_TO_RESTART` | Time to Restart |
| 266 | `LTE_CALIBRATION` | LTE Calibration |
| 267 | `NR_CALIBRATION` | NR Calibration |
| 268 | `TR069_LOG_SWITCH` | TR-069 Log Switch |
| 269 | `SET_HASH` | Set Hash |
| 270 | `SEND_AT` | Send AT Command |
| 271 | `TELECOM_DM` | Telecom DM |
| 272 | `VPN_CONFIG` | VPN Configuration |
| 273 | `GET_ENDC_INFO` | Get ENDC Information |
| 274 | `GET_MOUNT_INFO` | Get Mount Information |
| 275 | `DDOS_PROTECTION` | DDOS Protection |
| 276 | `YOCTO_LOG_SWITCH` | Yocto Log Switch |
| 277 | `NETWORKMODE_SWITCH` | Network Mode Switch |
| 278 | `WIRELESS_MACFILTER` | Wireless MAC Filter |
| 279 | `L2TPV3_CONFIG` | L2TPv3 Configuration |
| 281 | `IPSEC_CONFIG` | IPSec Configuration |
| 282 | `GET_NEIGHBOR_INFO` | Get Neighbor Information |
| 283 | `GET_SIP_CONFIG` | Get SIP Configuration |
| 284 | `SIP_ADVANCED_SETTING` | SIP Advanced Settings |
| 285 | `WAN_WLAN_MODE` | WAN WLAN Mode |
| 286 | `CELL_PUNISHMENT` | Cell Punishment |
| 287 | `UE_CONFIG` | UE Configuration |
| 288 | `RESCAN_NETWORK` | Rescan Network |
| 289 | `MUTIL_NETWORK_CONFIG` | Multi-Network Configuration |
| 290 | `MUTIL_VLAN_CONFIG` | Multi-VLAN Configuration |
| 291 | `MULTI_WAN_INFO` | Multi-WAN Information |
| 293 | `NR_RSRP_THRESHOLD` | NR RSRP Threshold |
| 294 | `VOICE_ADVANCE_CONFIG` | Voice Advanced Configuration |
| 295 | `VOICE_BASIC_CONFIG` | Voice Basic Configuration |
| 296 | `VOLTE_CONFIG` | VoLTE Configuration |
| 297 | `VOIP_ADVANCED_CONFIG` | VoIP Advanced Configuration |
| 298 | `VOIP_CALL_CIPHER` | VoIP Call Cipher |
| 299 | `MQTT_CONFIG` | MQTT Configuration |
| 302 | `BROADBAND_SETTING` | Broadband Settings |
| 314 | `MESH_SETTING` | Mesh Settings |
| 315 | `NETWORK_TOPOLOPY` | Network Topology |
| 321 | `SYNC_CLIENT_TIME` | Sync Client Time |
| 322 | `LOG_INFO` | Log Information |
| 325 | `SET_WPS_SUCCESS_FLAG` | Set WPS Success Flag |
| 328 | `UNORMAL_REBOOT_SWITCH` | Unnormal Reboot Switch |
| 332 | `VXLAN_SETTING` | VXLAN Settings |
| 333 | `FW_UPNP_STATUS` | Firewall UPNP Status |
| 334 | `REMOTE_WEBPORT_SETTING` | Remote Web Port Settings |
| 335 | `IPV6_REMOTElOGIN_CONTROL` | IPv6 Remote Login Control |
| 336 | `WAN_LINK_DETECT_SETTING` | WAN Link Detect Settings |
| 337 | `TRAFFIC_LIMIT_SETTING` | Traffic Limit Settings |
| 339 | `LINKDM_SETTING` | LinkDM Settings |
| 340 | `UNLOCK_SIM` | Unlock SIM |
| 341 | `PCI_LOCK_ENABLE` | PCI Lock Enable |
| 342 | `PCI_SCAN` | PCI Scan |
| 344 | `SNMP_SETTING` | SNMP Settings |
| 345 | `FW_ACCESS_CONTROL_SIMPLE` | Firewall Simple Access Control |
| 350 | `USSD_SEND` | Send USSD |
| 351 | `DST_SETTING` | DST Settings |
| 353 | `DIDO_SETTING` | DIDO Settings |
| 360 | `SET_PHONE_BOOK` | Set Phone Book |
| 361 | `GET_PHONE_BOOK` | Get Phone Book |
| 362 | `DEL_PHONE_BOOK` | Delete Phone Book |
| 363 | `CHANGE_ANTENNA_STATUS` | Change Antenna Status |
| 366 | `EXPORT_HWSECURITY_LOG` | Export Hardware Security Log |
| 367 | `FW_SWITCH_SETTING` | Firewall Switch Settings |
| 371 | `SLEEP_SETTINGS` | Sleep Settings |
| 372 | `CONTROLS_WARM` | Controls Warm |
| 373 | `FOTA_SETTINGS` | FOTA Settings |
| 374 | `SIM_UNLOCK_RESET` | SIM Unlock Reset |
| 376 | `NFC_SETTING` | NFC Settings |
| 378 | `LIGHTS_OUT_SETTING` | Lights Out Settings |
| 379 | `INDUSTRY_NETWORK_SET` | Industry Network Settings |
| 380 | `MODBUS_SLAVE_SET` | Modbus Slave Settings |
| 381 | `MODBUS_SLAVE_MODULE_SET` | Modbus Slave Module Settings |
| 382 | `PARENTAL_CONTROL_SPEED` | Parental Control Speed |
| 383 | `PARENTAL_CONTROL_URL` | Parental Control URL |
| 385 | `PARENTAL_CONTROL_TIME` | Parental Control Time |
| 387 | `MODBUS_SLAVE_SERIAL_DATA_DEBUG` | Modbus Slave Serial Data Debug |
| 388 | `SERIAL_SETTING` | Serial Settings |
| 391 | `PARENT_MODEL` | Parent Model |
| 394 | `GET_STATUS_BAR` | Get Status Bar |
| 398 | `GET_L2TPV3_STATUS` | Get L2TPv3 Status |
| 400 | `GET_SYSTEM_PORT` | Get System Port |
| 401 | `GET_DASHBOARD_INDEX` | Get Dashboard Index |
| 403 | `MQTT_SETTING` | MQTT Settings |
| 404 | `SERIAL_DATA_OPER` | Serial Data Operations |
| 405 | `TRAFFIC_SETTING` | Traffic Settings |
| 406 | `TRAFFIC_INTERFACE_LIST` | Traffic Interface List |
| 407 | `TRAFFIC_DAY_STAT` | Traffic Day Statistics |
| 408 | `TRAFFIC_HOUR_STAT` | Traffic Hour Statistics |
| 412 | `GET_AROUND_SSID` | Get Around SSID |
| 416 | `UIS_MANAGEMENT_SETTING` | UIS Management Settings |
| 417 | `WIFI_INIT_STATUS` | WiFi Init Status |
| 418 | `SCG_SETTING` | SCG Settings |
| 419 | `REMOTE_CTRL_SET` | Remote Control Settings |
| 420 | `REMOTE_CTRL_ACTION` | Remote Control Action |
| 421 | `WCDMA_CALIBRATION` | WCDMA Calibration |
| 423 | `WIRELESS_CONFIG_OD` | Wireless Configuration OD |
| 424 | `WIRELESS_ADVANCE_OD` | Wireless Advanced OD |
| 425 | `VPN_ONLY_ONE` | VPN Only One |
| 426 | `SIP_ALG` | SIP ALG |
| 427 | `CONE_NAT_SETTINGS` | Cone NAT Settings |
| 428 | `ACCELERATE_PORT_EXCLUDE` | Accelerate Port Exclude |
| 429 | `GNSS_CONFIG` | GNSS Configuration |
| 434 | `TR069_CONFIG_BRIEF` | TR-069 Brief Configuration |
| 437 | `MAIN_APN_MOVE_MULTI_APN` | Main APN Move Multi-APN |
| 438 | `IP_PACK` | IP Pack |
| 439 | `GET_BATTERY_INFO` | Get Battery Information |
| 441 | `OTG_ADAPTION` | OTG Adaption |
| 443 | `DHCP_IPV6_SETTING` | DHCP IPv6 Settings |
| 454 | `DIAL_LOG` | Dial Log |
| 455 | `DEV_LOG` | Device Log |
| 456 | `DEV_LOG_EXPORT` | Device Log Export |
| 457 | `DIAL_LOG_EXPORT` | Dial Log Export |
| 458 | `MULTI_IP_PASSTHROUGH` | Multi-IP Passthrough |
| 459 | `TKLAN_CONFIG` | TKLAN Configuration |
| 460 | `SMART_WIFI_SETTING` | Smart WiFi Settings |
| 461 | `DATA_SELF_REGISTRATION` | Data Self Registration |
| 463 | `WIRELESS_SELECT` | Wireless Select |
| 467 | `AEP_CONFIG` | AEP Configuration |
| 469 | `JT808_SETTING` | JT808 Settings |
| 480 | `FOTA_SETTINGS_NEW` | New FOTA Settings |
| 484 | `DEVICE_SELF_CHECK` | Device Self Check |
| 499 | `RESET_FIRST_LOGIN_FLAG` | Reset First Login Flag |
| 514 | `FAKE_POWEROFF` | Fake Power Off |
| 518 | `USB_TUNING` | USB Tuning |
| 524 | `NETWORK_TOOLS_NAT_LIST` | Network Tools NAT List |
| 527 | `BATTERY_CHARGE_ENABLE` | Battery Charge Enable |
| 530 | `PING_PONG_TOGGLING` | Ping Pong Toggling |
| 547 | `USB_NETWORK_PROTOCOL_SETTING` | USB Network Protocol Settings |
| 548 | `SYS_WORKING_MODE` | System Working Mode |
| 551 | `TA_LIMIT_SW` | TA Limit Switch |
| 1001 | `GETDEVICEINFO` | Get Device Information |
| 1003 | `GETGLOBESTATUS` | Get Global Status |
| 1014 | `BATTERYINFO` | Battery Information |
| 1015 | `CPURATIOINFO` | CPU Ratio Information |
| 1016 | `GET_TEMPERATURE_GRAPH_DATA` | Get Temperature Graph Data |

### 5.2 Category Groupings

#### System Commands (0–99)

| CMD | Function | Description |
|-----|----------|-------------|
| 0 | `SYS_INFO` | System Information |
| 5 | `SYS_UPDATE` | System Update |
| 6 | `SYS_REBOOT` | System Reboot |
| 11 | `SET_DATETIME` | Set Date/Time |
| 17 | `SYS_LOG` | System Log |
| 18 | `FLOW_INFO` | Flow/Data Usage Information |
| 19 | `MODULE_LOG` | Module Log |
| 50 | `GET_HTML` | Get HTML Page |
| 51 | `MODEM_CMD` | Modem Command |
| 80 | `INIT_PAGE` | Initialize Page |

#### Authentication & User Management (97–102, 231–233, 269, 499)

| CMD | Function | Description |
|-----|----------|-------------|
| 97 | `CHANGE_LANGUAGE` | Change Language |
| 98 | `CHANGE_USERNAME` | Change Username |
| 99 | `REBOOT` | Reboot Device |
| 100 | `LOGIN` | User Login |
| 101 | `LOGOUT` | User Logout |
| 102 | `CHANGE_PASSWD` | Change Password |
| 232 | `GET_NEXT_LOGIN_TIME` | Get Next Login Time |
| 233 | `RESET_LOGIN_TIME` | Reset Login Time |
| 269 | `SET_HASH` | Set Hash |
| 499 | `RESET_FIRST_LOGIN_FLAG` | Reset First Login Flag |

#### Network Configuration

| CMD | Function | Description |
|-----|----------|-------------|
| 3 | `NETWORK_CONFIG` | Network Configuration |
| 48 | `NET_CONNECT` | Network Connect |
| 49 | `NET_DISCONNECT` | Network Disconnect |
| 115 | `STATIC_LEASE` | Static Lease (DHCP) |
| 130 | `MULTI_APN_INFO` | Multi-APN Information |
| 133 | `ROUTER_INFO` | Router Information |
| 164 | `ROUTER_TABLE` | Router Table |
| 168 | `NETWORK_TOOLS` | Network Tools |
| 169 | `DDNS` | Dynamic DNS |
| 172 | `NETWORK_SERVICE` | Network Service |
| 175 | `DNS_CONFIG` | DNS Configuration |
| 205 | `SYS_INFO_NETWORK` | System Network Information |
| 206 | `WAN_INFO` | WAN Information |
| 207 | `DEVICE_INFO` | Device Information |
| 208 | `LAN_INFO` | LAN Information |
| 213 | `APN_CONFIG` | APN Configuration |
| 218 | `NETWORKSET_MODE` | Network Mode Setting |
| 222 | `AUTO_DIAL` | Auto Dial |
| 223 | `DHCPCLIENT_INFO` | DHCP Client Information |
| 251 | `IP_PASSTHROUGH` | IP Passthrough |
| 258 | `SET_ARP_AGING` | Set ARP Aging |
| 277 | `NETWORKMODE_SWITCH` | Network Mode Switch |
| 285 | `WAN_WLAN_MODE` | WAN WLAN Mode |
| 288 | `RESCAN_NETWORK` | Rescan Network |
| 289 | `MUTIL_NETWORK_CONFIG` | Multi-Network Configuration |
| 290 | `MUTIL_VLAN_CONFIG` | Multi-VLAN Configuration |
| 291 | `MULTI_WAN_INFO` | Multi-WAN Information |
| 302 | `BROADBAND_SETTING` | Broadband Settings |
| 315 | `NETWORK_TOPOLOPY` | Network Topology |
| 336 | `WAN_LINK_DETECT_SETTING` | WAN Link Detect Settings |
| 443 | `DHCP_IPV6_SETTING` | DHCP IPv6 Settings |
| 458 | `MULTI_IP_PASSTHROUGH` | Multi-IP Passthrough |
| 459 | `TKLAN_CONFIG` | TKLAN Configuration |
| 524 | `NETWORK_TOOLS_NAT_LIST` | Network Tools NAT List |
| 548 | `SYS_WORKING_MODE` | System Working Mode |

#### Wireless Commands

| CMD | Function | Description |
|-----|----------|-------------|
| 2 | `WIRELESS_CONFIG` | Wireless Configuration |
| 103 | `FIND_AP` | Find Access Points |
| 132 | `WPS_CONFIG` | WPS Configuration |
| 209 | `WIFI_INFO` | WiFi Information |
| 210 | `WIFI5G_INFO` | 5G WiFi Information |
| 211 | `WIRELESS5G_CONFIG` | 5G Wireless Configuration |
| 224 | `WIFI24G_LIST_INFO` | 2.4G WiFi List Information |
| 225 | `WIFI5G_LIST_INFO` | 5G WiFi List Information |
| 230 | `WIRELESS_ADVANCE` | Wireless Advanced Settings |
| 231 | `WIRELESS5G_ADVANCE` | 5G Wireless Advanced Settings |
| 242 | `WLAN_5G_TPC` | WLAN 5G TPC |
| 243 | `WPS_PIN_CODE` | WPS PIN Code |
| 244 | `OPEN_RANDOM_PIN` | Open Random PIN |
| 278 | `WIRELESS_MACFILTER` | Wireless MAC Filter |
| 314 | `MESH_SETTING` | Mesh Settings |
| 325 | `SET_WPS_SUCCESS_FLAG` | Set WPS Success Flag |
| 412 | `GET_AROUND_SSID` | Get Around SSID |
| 417 | `WIFI_INIT_STATUS` | WiFi Init Status |
| 423 | `WIRELESS_CONFIG_OD` | Wireless Configuration OD |
| 424 | `WIRELESS_ADVANCE_OD` | Wireless Advanced OD |
| 460 | `SMART_WIFI_SETTING` | Smart WiFi Settings |
| 463 | `WIRELESS_SELECT` | Wireless Select |

#### Firewall & Security Commands

| CMD | Function | Description |
|-----|----------|-------------|
| 10 | `FIREWALL` | Firewall Settings |
| 20 | `APPLY_FILTER` | Apply Filter |
| 21 | `PORT_FILTER` | Port Filter |
| 22 | `IP_FILTER` | IP Filter |
| 23 | `MAC_FILTER` | MAC Filter |
| 24 | `IP_MAC_BINDING` | IP-MAC Binding |
| 25 | `SPEED_LIMIT` | Speed Limit |
| 26 | `URL_FILTER` | URL Filter |
| 27 | `OTHER_FILTER` | Other Filter |
| 28 | `DEFAULT_FILTER` | Default Filter |
| 29 | `URL_DEFAULT_FILTER` | URL Default Filter |
| 30 | `MAC_DEFAULT_FILTER` | MAC Default Filter |
| 31 | `FIRWALL_ACL_FILTER` | Firewall ACL Filter |
| 32 | `IP_PORT_FILTER` | IP Port Filter |
| 33 | `FIRWALL_UPNP` | Firewall UPNP |
| 83 | `ARP_BINDING` | ARP Binding |
| 202 | `UPNP` | UPNP Settings |
| 214 | `GET_DMZ` | Get DMZ Settings |
| 215 | `FW_UPNP` | Firewall UPNP |
| 216 | `STATIC_ARP_BINDING` | Static ARP Binding |
| 217 | `ACL_FILTER` | ACL Filter |
| 275 | `DDOS_PROTECTION` | DDOS Protection |
| 333 | `FW_UPNP_STATUS` | Firewall UPNP Status |
| 345 | `FW_ACCESS_CONTROL_SIMPLE` | Firewall Simple Access Control |
| 367 | `FW_SWITCH_SETTING` | Firewall Switch Settings |
| 427 | `CONE_NAT_SETTINGS` | Cone NAT Settings |
| 428 | `ACCELERATE_PORT_EXCLUDE` | Accelerate Port Exclude |

#### SMS Commands

| CMD | Function | Description |
|-----|----------|-------------|
| 12 | `SMS_INFO` | SMS Information |
| 13 | `SMS_SEND` | Send SMS |
| 14 | `SMS_DELETE` | Delete SMS |
| 15 | `SMS_DELETE_ALL` | Delete All SMS |
| 16 | `SMS_SETTING` | SMS Settings |
| 125 | `GET_SMS_STATUS_REPORT` | Get SMS Status Report |
| 126 | `SET_SMS_STATUS_REPORT` | Set SMS Status Report |
| 350 | `USSD_SEND` | Send USSD |

#### VPN Commands

| CMD | Function | Description |
|-----|----------|-------------|
| 135 | `GRE_VPN` | GRE VPN Configuration |
| 167 | `PPTP_VPN` | PPTP VPN Configuration |
| 253 | `L2TP_SETTING` | L2TP Settings |
| 259 | `PPTP_SETTING` | PPTP Settings |
| 260 | `GRE_SETTING` | GRE Settings |
| 272 | `VPN_CONFIG` | VPN Configuration |
| 279 | `L2TPV3_CONFIG` | L2TPv3 Configuration |
| 281 | `IPSEC_CONFIG` | IPSec Configuration |
| 332 | `VXLAN_SETTING` | VXLAN Settings |
| 398 | `GET_L2TPV3_STATUS` | Get L2TPv3 Status |
| 425 | `VPN_ONLY_ONE` | VPN Only One |

#### Cellular / LTE / 5G Commands

| CMD | Function | Description |
|-----|----------|-------------|
| 43 | `DEVICE_VERSION_INFO` | Device Version Information |
| 45 | `LTE_AT` | LTE AT Commands |
| 82 | `GET_LTE_STATUS` | Get LTE Status |
| 114 | `GET_PLMN_NUMBERS` | Get PLMN Numbers |
| 116 | `SEARCH_PLMN` | Search PLMN |
| 131 | `IMSI_PREFIX_LIST` | IMSI Prefix List |
| 134 | `QUERY_SIM_STATUS` | Query SIM Status |
| 157 | `GET_SUPPORT_BANDS` | Get Supported Bands |
| 160 | `LOCK_PHY_CELL` | Lock Physical Cell |
| 161 | `LOCK_BAND` | Lock Band |
| 219 | `LOCK_PLMN` | Lock PLMN |
| 220 | `DATA_ROAMING` | Data Roaming |
| 226 | `FLIGHT_MODE_INFO` | Flight Mode Information |
| 227 | `DATA_SWITCH` | Data Switch |
| 228 | `SCCAN_PLMN` | Scan PLMN |
| 246 | `CHANGE_CARD_TYPE` | Change Card Type |
| 247 | `GET_ESIM_INFO` | Get eSIM Information |
| 248 | `APN_INFO_PROCESS` | APN Information Process |
| 249 | `RESET_ESIM_INFO` | Reset eSIM Information |
| 250 | `DOWNLOAD_ESIM_INFO` | Download eSIM Information |
| 261 | `ESIM_URL_SETTING` | eSIM URL Settings |
| 266 | `LTE_CALIBRATION` | LTE Calibration |
| 267 | `NR_CALIBRATION` | NR Calibration |
| 270 | `SEND_AT` | Send AT Command |
| 273 | `GET_ENDC_INFO` | Get ENDC Information |
| 286 | `CELL_PUNISHMENT` | Cell Punishment |
| 287 | `UE_CONFIG` | UE Configuration |
| 293 | `NR_RSRP_THRESHOLD` | NR RSRP Threshold |
| 340 | `UNLOCK_SIM` | Unlock SIM |
| 341 | `PCI_LOCK_ENABLE` | PCI Lock Enable |
| 342 | `PCI_SCAN` | PCI Scan |
| 374 | `SIM_UNLOCK_RESET` | SIM Unlock Reset |
| 418 | `SCG_SETTING` | SCG Settings |
| 437 | `MAIN_APN_MOVE_MULTI_APN` | Main APN Move Multi-APN |
| 461 | `DATA_SELF_REGISTRATION` | Data Self Registration |

#### Configuration Management & Logging

| CMD | Function | Description |
|-----|----------|-------------|
| 112 | `RESTORE_DEFAULT` | Restore Default Settings |
| 170 | `WRITE_TIME` | Write Time |
| 180 | `CONFIG_EXPORT` | Export Configuration |
| 183 | `PPPOE_LOG` | PPPoE Log |
| 184 | `CONFIG_UPDATE` | Configuration Update |
| 199 | `CONFIG_LOADER` | Configuration Loader |
| 204 | `GET_FILE_DATA` | Get File Data |
| 236 | `MODEM_LOG_SWITCH` | Modem Log Switch |
| 241 | `EXPORT_LOG` | Export Log |
| 262 | `COMMLOG_BACKUP_TIME` | CommLog Backup Time |
| 276 | `YOCTO_LOG_SWITCH` | Yocto Log Switch |
| 321 | `SYNC_CLIENT_TIME` | Sync Client Time |
| 322 | `LOG_INFO` | Log Information |
| 366 | `EXPORT_HWSECURITY_LOG` | Export Hardware Security Log |
| 454 | `DIAL_LOG` | Dial Log |
| 455 | `DEV_LOG` | Device Log |
| 456 | `DEV_LOG_EXPORT` | Device Log Export |
| 457 | `DIAL_LOG_EXPORT` | Dial Log Export |
| 484 | `DEVICE_SELF_CHECK` | Device Self Check |

#### Industry / IoT Commands

| CMD | Function | Description |
|-----|----------|-------------|
| 252 | `ONENET_SETTING` | OneNET Settings |
| 254 | `SLICE_CONIFIG` | Slice Configuration |
| 255 | `SFP_IPA_SETTING` | SFP IPA Settings |
| 299 | `MQTT_CONFIG` | MQTT Configuration |
| 339 | `LINKDM_SETTING` | LinkDM Settings |
| 353 | `DIDO_SETTING` | DIDO Settings |
| 379 | `INDUSTRY_NETWORK_SET` | Industry Network Settings |
| 380 | `MODBUS_SLAVE_SET` | Modbus Slave Settings |
| 381 | `MODBUS_SLAVE_MODULE_SET` | Modbus Slave Module Settings |
| 387 | `MODBUS_SLAVE_SERIAL_DATA_DEBUG` | Modbus Slave Serial Data Debug |
| 388 | `SERIAL_SETTING` | Serial Settings |
| 403 | `MQTT_SETTING` | MQTT Settings |
| 404 | `SERIAL_DATA_OPER` | Serial Data Operations |
| 416 | `UIS_MANAGEMENT_SETTING` | UIS Management Settings |
| 429 | `GNSS_CONFIG` | GNSS Configuration |
| 438 | `IP_PACK` | IP Pack |
| 467 | `AEP_CONFIG` | AEP Configuration |
| 469 | `JT808_SETTING` | JT808 Settings |

#### Parental Control

| CMD | Function | Description |
|-----|----------|-------------|
| 382 | `PARENTAL_CONTROL_SPEED` | Parental Control Speed |
| 383 | `PARENTAL_CONTROL_URL` | Parental Control URL |
| 385 | `PARENTAL_CONTROL_TIME` | Parental Control Time |
| 391 | `PARENT_MODEL` | Parent Model |

#### TR-069

| CMD | Function | Description |
|-----|----------|-------------|
| 166 | `TR069_REG` | TR-069 Registration |
| 212 | `TR069_CONFIG` | TR-069 Configuration |
| 268 | `TR069_LOG_SWITCH` | TR-069 Log Switch |
| 434 | `TR069_CONFIG_BRIEF` | TR-069 Brief Configuration |

#### VoIP / Telephony

| CMD | Function | Description |
|-----|----------|-------------|
| 283 | `GET_SIP_CONFIG` | Get SIP Configuration |
| 284 | `SIP_ADVANCED_SETTING` | SIP Advanced Settings |
| 294 | `VOICE_ADVANCE_CONFIG` | Voice Advanced Configuration |
| 295 | `VOICE_BASIC_CONFIG` | Voice Basic Configuration |
| 296 | `VOLTE_CONFIG` | VoLTE Configuration |
| 297 | `VOIP_ADVANCED_CONFIG` | VoIP Advanced Configuration |
| 298 | `VOIP_CALL_CIPHER` | VoIP Call Cipher |
| 426 | `SIP_ALG` | SIP ALG |
| 360 | `SET_PHONE_BOOK` | Set Phone Book |
| 361 | `GET_PHONE_BOOK` | Get Phone Book |
| 362 | `DEL_PHONE_BOOK` | Delete Phone Book |

#### Diagnostic & Status (1000+)

| CMD | Function | Description |
|-----|----------|-------------|
| 1001 | `GETDEVICEINFO` | Get Device Information |
| 1003 | `GETGLOBESTATUS` | Get Global Status |
| 1014 | `BATTERYINFO` | Battery Information |
| 1015 | `CPURATIOINFO` | CPU Ratio Information |
| 1016 | `GET_TEMPERATURE_GRAPH_DATA` | Get Temperature Graph Data |

#### Update & Upgrade

| CMD | Function | Description |
|-----|----------|-------------|
| 106 | `UPDATE_PARTIAL` | Partial Update |
| 196 | `ONLINE_UPGRADE_AUTO` | Online Auto Upgrade |
| 198 | `REMOTE_UPGRADE` | Remote Upgrade |
| 238 | `DETECTION_VERSION_INFO` | Detection Version Information |
| 239 | `UPGRADE_IMMEDIATELY` | Upgrade Immediately |
| 240 | `SYS_AUTO_UPGRADE` | System Auto Upgrade |
| 373 | `FOTA_SETTINGS` | FOTA Settings |
| 480 | `FOTA_SETTINGS_NEW` | New FOTA Settings |

#### Remote Management & Hardware

| CMD | Function | Description |
|-----|----------|-------------|
| 234 | `SYS_SERVICE_SET` | System Service Settings |
| 237 | `ADB_SWITCH` | ADB Switch |
| 245 | `REMOTE_PACKET_CAPTURE` | Remote Packet Capture |
| 257 | `DM_SETTING` | DM Settings |
| 271 | `TELECOM_DM` | Telecom DM |
| 334 | `REMOTE_WEBPORT_SETTING` | Remote Web Port Settings |
| 335 | `IPV6_REMOTElOGIN_CONTROL` | IPv6 Remote Login Control |
| 344 | `SNMP_SETTING` | SNMP Settings |
| 363 | `CHANGE_ANTENNA_STATUS` | Change Antenna Status |
| 371 | `SLEEP_SETTINGS` | Sleep Settings |
| 376 | `NFC_SETTING` | NFC Settings |
| 378 | `LIGHTS_OUT_SETTING` | Lights Out Settings |
| 419 | `REMOTE_CTRL_SET` | Remote Control Settings |
| 420 | `REMOTE_CTRL_ACTION` | Remote Control Action |
| 441 | `OTG_ADAPTION` | OTG Adaption |
| 514 | `FAKE_POWEROFF` | Fake Power Off |
| 518 | `USB_TUNING` | USB Tuning |
| 527 | `BATTERY_CHARGE_ENABLE` | Battery Charge Enable |
| 530 | `PING_PONG_TOGGLING` | Ping Pong Toggling |
| 547 | `USB_NETWORK_PROTOCOL_SETTING` | USB Network Protocol Settings |
| 551 | `TA_LIMIT_SW` | TA Limit Switch |

#### Traffic & Monitoring

| CMD | Function | Description |
|-----|----------|-------------|
| 203 | `FLOW_MONITORING` | Flow Monitoring |
| 337 | `TRAFFIC_LIMIT_SETTING` | Traffic Limit Settings |
| 405 | `TRAFFIC_SETTING` | Traffic Settings |
| 406 | `TRAFFIC_INTERFACE_LIST` | Traffic Interface List |
| 407 | `TRAFFIC_DAY_STAT` | Traffic Day Statistics |
| 408 | `TRAFFIC_HOUR_STAT` | Traffic Hour Statistics |

---

## 6. Constants & Configuration Values

### 6.1 Progress Time Constants

Used with `ProgressTime` to define timeout durations for long-running operations.

| Constant | Value | Unit | Description |
|----------|-------|------|-------------|
| `ProgressTime.REBOOT` | 120 | seconds | Time allowed for reboot operation |
| `ProgressTime.FIND_AP` | 15 | seconds | Time for scanning access points |
| `ProgressTime.UPDATE_PARTIAL` | 150 | seconds | Time for partial firmware update |
| `ProgressTime.UPLOAD_FILE` | 3 | seconds | Time for file upload operation |
| `ProgressTime.SEARCH_PLMN` | 120 | seconds | Time for PLMN network search |
| `ProgressTime.UPGRADE_CHECK` | 60 | seconds | Time for checking for upgrades |
| `ProgressTime.REMOTE_UPGRADE` | 240 | seconds | Time for remote firmware upgrade |

### 6.2 User Levels

| Level | Role | Description |
|-------|------|-------------|
| 1 | Admin | Full administrative access |
| 2 | User | Standard user access |
| 3 | Guest | Limited read-only access |

### 6.3 Network Modes

| Value | Description |
|-------|-------------|
| 1 | Auto mode |
| 2 | 4G LTE only |
| 3 | 3G only |
| 4 | 2G only |
| 5 | 5G NR only |

---

## 7. Enumerations & Types

### 7.1 Reboot Types (`RENOOTTYPE`)

| Code | Constant | Description |
|------|----------|-------------|
| 1 | `NORMAL_REBOOT` | Normal system reboot |
| 2 | `CONFIG_CHANGE` | Reboot triggered by configuration change |
| 3 | `RESTORE_SETTING` | Reboot after restoring default settings |
| 4 | `RESTORE_REBOOT_CANCEL` | Cancel a pending restore reboot |
| 5 | `UPDATE_REBOOT` | Reboot after firmware update |

### 7.2 JSON Methods (`JSONMethod`)

| Constant | Value | Description |
|----------|-------|-------------|
| `JSONMethod.GET` | `"GET"` | Retrieve data from the device |
| `JSONMethod.POST` | `"POST"` | Submit data / modify device state |

### 7.3 Sort Direction (`SortDirection`)

| Constant | Value | Description |
|----------|-------|-------------|
| `SortDirection.ASC` | `"asc"` | Ascending order (A→Z, 0→9) |
| `SortDirection.DESC` | `"desc"` | Descending order (Z→A, 9→0) |

### 7.4 Update Types (`UpdateType`)

| Constant | Value | Description |
|----------|-------|-------------|
| `UpdateType.CLIENT` | `"CLIENT"` | Client-side initiated update |
| `UpdateType.SERVER` | `"SERVER"` | Server-side pushed update |

### 7.5 Network Types (`Network`)

| Constant | Value | Description |
|----------|-------|-------------|
| `Network.LAN` | `"LAN"` | Local Area Network interface |
| `Network.WAN` | `"WAN"` | Wide Area Network interface |

---

## 8. Status Codes & Descriptors

### 8.1 Signal Level Descriptors

| Level | Descriptor | Typical Use |
|-------|-----------|-------------|
| 1 | No signal | No cellular connection |
| 2 | Very poor | Unusable connection |
| 3 | Poor | Degraded performance |
| 4 | Fair | Functional with limitations |
| 5 | Good | Normal operation |
| 6 | Excellent | Optimal performance |

### 8.2 Battery Status Codes

| Code | Description |
|------|-------------|
| 0 | No battery detected |
| 1 | Charging |
| 2 | Quick charging |
| 3 | Battery level 1 (low) |
| 4 | Battery level 2 |
| 5 | Battery level 3 |
| 6 | Battery level 4 |
| 7 | Battery level 5 (full) |

### 8.3 SIM Status Codes

| Code | Description |
|------|-------------|
| 0 | No SIM card detected |
| 1 | SIM card present and valid |

### 8.4 WiFi Status Codes

| Code | Description |
|------|-------------|
| 0 | WiFi disabled |
| `part` | Partially enabled (one band) |
| 1 | Fully enabled |

---

## 9. Utility Functions Reference

### 9.1 ConvertUtil — Data Conversion

| Method | Parameters | Returns | Description |
|--------|-----------|---------|-------------|
| `ip4ToNum(ip)` | `ip`: String (e.g., `"192.168.1.1"`) | Number | Converts IPv4 address to 32-bit integer |
| `ip4ToBytes(ip)` | `ip`: String | Array | Converts IPv4 address to byte array |
| `parseSingalLevel(level)` | `level`: Number (1–6) | String | Returns human-readable signal description |
| `parseHex(hex)` | `hex`: String | Number | Parses hexadecimal string to number |
| `parseFindAp(data)` | `data`: Object | Array | Parses access point scan results into structured array |
| `parseUptime(seconds)` | `seconds`: Number | String | Formats uptime (e.g., `"3d 12h 30m"`) |
| `parseUptime2(seconds)` | `seconds`: Number | String | Alternative uptime format |

### 9.2 CheckUtil — Input Validation

All methods return `true` if valid, `false` otherwise.

| Method | Parameters | Description |
|--------|-----------|-------------|
| `checkIp(value)` | IP address string | Validates IPv4 format (0.0.0.0 – 255.255.255.255) |
| `checkMac(value)` | MAC address string | Validates MAC format (XX:XX:XX:XX:XX:XX or XX-XX-XX-XX-XX-XX) |
| `checkPort(value)` | Port number | Validates port range (1–65535) |
| `checkNumber(value)` | Numeric string | Validates that input is a valid number |
| `checkPwd(value)` | Password string | Validates password strength requirements |
| `checkSSID(value)` | SSID string | Validates SSID length and characters |
| `checkMask(value)` | Netmask string | Validates subnet mask (e.g., 255.255.255.0) |
| `checkRange(value, min, max)` | Value, min, max | Checks if value falls within inclusive range |
| `checkForm(formId, rules, messages)` | Form selector, rules object, messages object | Validates an entire form against defined rules |

**Form Validation Example:**

```javascript
CheckUtil.checkForm('#networkForm', {
    'ip_address': { required: true, checkIp: true },
    'netmask': { required: true, checkMask: true },
    'gateway': { required: true, checkIp: true },
    'port': { required: true, checkPort: true, checkRange: [1, 65535] }
}, {
    'ip_address': { required: 'IP address is required', checkIp: 'Invalid IP format' },
    'netmask': { required: 'Netmask is required', checkMask: 'Invalid netmask' }
});
```

### 9.3 FormatUtil — Data Formatting

| Method | Description |
|--------|-------------|
| `formatBytes(bytes)` | Formats bytes to human-readable (B, KB, MB, GB) |
| `formatIP(ip)` | Standardizes IP address formatting |
| `formatMAC(mac)` | Formats MAC address (uppercase, colon-separated) |

### 9.4 SysUtil — System Operations

| Method | Description |
|--------|-------------|
| `reboot(type)` | Triggers device reboot with specified `RENOOTTYPE` |
| `parseJSON(str)` | Safe JSON parsing with error handling |

### 9.5 CookieUtil — Cookie Management

| Method | Description |
|--------|-------------|
| `get(name)` | Retrieve cookie value by name |
| `set(name, value, days)` | Set cookie with optional expiration |
| `delete(name)` | Remove cookie |

### 9.6 Md5 — Hashing

| Method | Description |
|--------|-------------|
| `Md5.md5(string)` | Returns MD5 hash of input string |

> **Critical:** Passwords must always be hashed with `Md5.md5()` before transmitting to the device.

---

## 10. Page Controller — Properties & Methods

The `Page` object is the central controller for the application. It manages state, rendering, and API communication.

### 10.1 Properties

| Property | Type | Description |
|----------|------|-------------|
| `wlan5g_preferred` | Boolean | Whether 5G WLAN is the preferred band |
| `networkMode` | Number | Current network mode (1–5, see [Section 6.3](#63-network-modes)) |
| `logoPath` | String | Path to the logo image |
| `theme` | String | Current UI theme identifier |
| `priorityStrategy` | String | Network priority strategy setting |
| `aeraId` | String | Geographic area identifier |
| `isTest` | Boolean | Test mode flag — enables debug features |
| `isNULLToSpace` | Boolean | Replace NULL values with empty spaces in UI |
| `connectStatus` | Number | Current network connection status |
| `currentId` | Number | Auto-incrementing ID counter for DOM elements |
| `sessionId` | String | Current session identifier |
| `webPageFlag` | Number | Bitmask controlling which pages/features are hidden |
| `language` | String | Active language code (see [Section 15](#15-multi-language-support)) |
| `timer` | Object | Reference to active timer instances |
| `getHash` | String | URL hash value for SPA routing |
| `onenet` | Boolean | OneNET platform integration flag |
| `dm_platform` | Boolean | Device Management platform flag |
| `isReboot` | Boolean | Device is currently rebooting |
| `level` | Number | User privilege level (1, 2, or 3) |
| `fw_switch` | Boolean | Firewall enabled/disabled switch |
| `isDowngrade` | Boolean | Firmware downgrade is permitted |
| `dhcpPortList` | Array | List of DHCP port configurations |

### 10.2 Core Methods

#### API Communication

```javascript
// Send a JSON request to the device
Page.postJSON({
    json: {
        cmd: RequestCmd.COMMAND_CODE,
        method: JSONMethod.GET,  // or JSONMethod.POST
        // ... additional parameters
    },
    success: function(response) {
        // Handle successful response
    },
    error: function(error) {
        // Handle error
    }
});
```

#### Rendering

```javascript
// Render a template with data
Page.render('#container', '#template', data);
```

#### Feature Detection

| Method | Returns | Description |
|--------|---------|-------------|
| `Page.isSupported(feature)` | Boolean | Check if a specific feature is supported by this device model |
| `Page.isItemHide(menuCmd)` | Boolean | Check if a menu item should be hidden based on `webPageFlag` |
| `Page.IsPC()` | Boolean | Detect if the client is a desktop PC |
| `Page.IsChinese()` | Boolean | Check if the current language is Chinese (`cn`) |

#### Formatting

```javascript
// Format MAC address to standard uppercase colon-separated format
var formatted = Page.formatMAC("a1:b2:c3:d4:e5:f6");
// Result: "A1:B2:C3:D4:E5:F6"
```

---

## 11. Menu Structure & Navigation

### 11.1 Menu Item Format

Each menu item is defined in the `MenuItem` object with the following structure:

```javascript
MenuItem.DASHBOARD_INFO = {
    cmd: 401,                                    // RequestCmd code
    url: "html/dashboard/dashboardIndex.html",   // Page to load
    label: "Dashboard",                          // Display name (i18n)
    icon: "icon-class",                          // CSS icon class
    parent: null,                                // Parent menu item (null = top-level)
    order: 1                                     // Display order
};
```

### 11.2 Primary Menu Items

| Menu Item Key | CMD | URL | Section |
|---------------|-----|-----|---------|
| `DASHBOARD_INFO` | 401 | `html/dashboard/dashboardIndex.html` | Dashboard |
| `SYS_INFO` | 0 | `html/info/sysInfo.html` | System Info |
| `WAN_INFO` | 206 | `html/info/wan_index.html` | Network Info |
| `WIFI24G_INFO` | 209 | `html/info/wifi24g_index.html` | Wireless Info |
| `WIFI5G_INFO` | 210 | `html/info/wifi5g_index.html` | Wireless Info |
| `NETWORK_CONFIG` | 3 | `html/config/dhcpIndex.html` | Network Config |
| `WIRELESS_CONFIG` | 2 | `html/config/wlan24gIndex.html` | Wireless Config |
| `FW_RULE` | 21 | `html/firewall/ipFilterIndex.html` | Firewall |
| `URL_FILTER` | 26 | `html/firewall/urlFilterIndex.html` | Firewall |
| `SMS_RECEIVE` | 12 | `html/sms/smsInbox.html` | SMS |
| `SYS_UPDATE` | 5 | `html/update/sysUpdate.html` | System |

### 11.3 Navigation Flow

```
Login (cmd: 100)
  └── Index Page (cmd: 80 - INIT_PAGE)
        ├── Dashboard (cmd: 401)
        ├── System Info
        │     ├── System (cmd: 0)
        │     ├── Device (cmd: 207)
        │     ├── WAN (cmd: 206)
        │     ├── LAN (cmd: 208)
        │     ├── WiFi 2.4G (cmd: 209)
        │     └── WiFi 5G (cmd: 210)
        ├── Network Settings
        │     ├── DHCP (cmd: 3)
        │     ├── APN (cmd: 213)
        │     ├── DNS (cmd: 175)
        │     └── ...
        ├── Wireless Settings
        │     ├── 2.4G Config (cmd: 2)
        │     ├── 5G Config (cmd: 211)
        │     ├── WPS (cmd: 132)
        │     └── ...
        ├── Security
        │     ├── Firewall (cmd: 10)
        │     ├── IP Filter (cmd: 22)
        │     ├── MAC Filter (cmd: 23)
        │     ├── URL Filter (cmd: 26)
        │     └── ...
        ├── SMS
        │     ├── Inbox (cmd: 12)
        │     ├── Send (cmd: 13)
        │     └── Settings (cmd: 16)
        ├── VPN
        │     ├── GRE (cmd: 260)
        │     ├── PPTP (cmd: 259)
        │     ├── L2TP (cmd: 253)
        │     └── IPSec (cmd: 281)
        ├── Advanced
        │     ├── TR-069 (cmd: 212)
        │     ├── SNMP (cmd: 344)
        │     ├── DDNS (cmd: 169)
        │     └── ...
        └── System
              ├── Update (cmd: 5)
              ├── Reboot (cmd: 99)
              ├── Backup/Restore (cmd: 180/184)
              └── Logs (cmd: 322)
```

---

## 12. UI Components & Dialog Functions

### 12.1 Progress Dialog Functions

These functions manage modal dialogs shown during asynchronous operations.

| Function | Parameters | Description |
|----------|-----------|-------------|
| `fyAlertMsgLoading(message)` | `message`: String | Shows a loading spinner with message. Blocks user interaction. |
| `fyAlertMsgSuccess(message)` | `message`: String | Shows a success notification with checkmark icon. |
| `fyAlertMsgFail(message)` | `message`: String | Shows an error notification with X icon. |
| `fyConfirmMsg(message, onConfirm, onCancel)` | `message`: String, `onConfirm`: Function, `onCancel`: Function | Shows a confirmation dialog with OK/Cancel buttons. |
| `fyAlertDestory()` | — | Closes the currently displayed alert dialog. |

### 12.2 Usage Patterns

#### Loading During API Call

```javascript
fyAlertMsgLoading("Applying settings...");

Page.postJSON({
    json: {
        cmd: RequestCmd.NETWORK_CONFIG,
        method: JSONMethod.POST,
        ip: "192.168.1.1",
        mask: "255.255.255.0"
    },
    success: function(response) {
        fyAlertDestory();
        if (response.success) {
            fyAlertMsgSuccess("Settings applied successfully");
        } else {
            fyAlertMsgFail(response.message || "Failed to apply settings");
        }
    },
    error: function() {
        fyAlertDestory();
        fyAlertMsgFail("Network error occurred");
    }
});
```

#### Confirmation Before Destructive Action

```javascript
fyConfirmMsg(
    "Are you sure you want to restore factory defaults? All settings will be lost.",
    function() {
        // User clicked OK
        Page.postJSON({
            json: {
                cmd: RequestCmd.RESTORE_DEFAULT,
                method: JSONMethod.POST
            },
            success: function(response) {
                if (response.success) {
                    fyAlertMsgLoading("Rebooting...");
                    setTimeout(function() {
                        window.location.href = Url.LOGIN;
                    }, ProgressTime.REBOOT * 1000);
                }
            }
        });
    },
    function() {
        // User clicked Cancel — do nothing
    }
);
```

---

## 13. Common Usage Patterns

### 13.1 Standard API Call Pattern

```javascript
Page.postJSON({
    json: {
        cmd: RequestCmd.WAN_INFO,       // Command code
        method: JSONMethod.GET           // GET or POST
    },
    success: function(response) {
        if (response.success) {
            // Process response data
            var wanIp = response.wan_ip;
            var uptime = response.uptime;
            var signalLevel = response.signal_lvl;
        } else {
            fyAlertMsgFail(response.message);
        }
    },
    error: function(xhr, status, error) {
        console.error("API Error:", status, error);
        fyAlertMsgFail("Communication failed");
    }
});
```

### 13.2 Modifying Device Settings

```javascript
Page.postJSON({
    json: {
        cmd: RequestCmd.WIRELESS_CONFIG,
        method: JSONMethod.POST,
        ssid: "MyNetwork",
        password: "SecurePass123",
        channel: 6,
        encryption: "WPA2",
        hidden: false
    },
    success: function(response) {
        if (response.success) {
            fyAlertMsgSuccess("WiFi settings updated");
        }
    }
});
```

### 13.3 File Upload Pattern

```javascript
// For firmware updates, configuration imports, etc.
var formData = new FormData();
formData.append("file", fileInput.files[0]);

$.ajax({
    url: Url.DEFAULT_CGI,
    type: "POST",
    data: formData,
    processData: false,
    contentType: false,
    timeout: ProgressTime.UPLOAD_FILE * 1000,
    success: function(response) {
        // Handle upload result
    },
    error: function() {
        fyAlertMsgFail("Upload failed");
    }
});
```

### 13.4 Page Initialization Pattern

Every sub-page follows this initialization structure:

```javascript
$(document).ready(function() {
    // 1. Load data
    loadData();

    // 2. Bind events
    bindEvents();

    // 3. Set periodic refresh if needed
    Page.timer = setInterval(loadData, 30000);
});

function loadData() {
    Page.postJSON({
        json: {
            cmd: RequestCmd.WAN_INFO,
            method: JSONMethod.GET
        },
        success: function(response) {
            if (response.success) {
                renderData(response);
            }
        }
    });
}

function renderData(data) {
    // Update DOM elements
    $("#wan-ip").text(data.wan_ip);
    $("#uptime").text(ConvertUtil.parseUptime(data.uptime));
    $("#signal").text(ConvertUtil.parseSingalLevel(data.signal_lvl));
}

function bindEvents() {
    $("#save-btn").on("click", function() {
        saveSettings();
    });
}

function saveSettings() {
    // Validate first
    if (!CheckUtil.checkIp($("#ip-input").val())) {
        fyAlertMsgFail("Invalid IP address");
        return;
    }

    Page.postJSON({
        json: {
            cmd: RequestCmd.NETWORK_CONFIG,
            method: JSONMethod.POST,
            ip: $("#ip-input").val()
        },
        success: function(response) {
            if (response.success) {
                fyAlertMsgSuccess("Saved");
            }
        }
    });
}

// Cleanup on page unload
$(window).on("beforeunload", function() {
    if (Page.timer) {
        clearInterval(Page.timer);
    }
});
```

### 13.5 Reboot with Progress

```javascript
function rebootDevice(reason) {
    fyConfirmMsg("Device will reboot. Continue?", function() {
        fyAlertMsgLoading("Rebooting device...");

        Page.postJSON({
            json: {
                cmd: RequestCmd.SYS_REBOOT,
                method: JSONMethod.POST,
                type: RENOOTTYPE.NORMAL_REBOOT  // or CONFIG_CHANGE, etc.
            },
            success: function(response) {
                if (response.success) {
                    // Wait for reboot to complete
                    setTimeout(function() {
                        fyAlertDestory();
                        window.location.href = Url.LOGIN;
                    }, ProgressTime.REBOOT * 1000);
                }
            }
        });
    });
}
```

---

## 14. Error Handling & System Messages

### 14.1 System Error Messages

| Message | HTTP Context | Description | Recommended Action |
|---------|-------------|-------------|-------------------|
| `NO_AUTH` | 401 | No authentication / not logged in | Redirect to login page |
| `LOGIN_TIMEOUT` | 401 | Session has expired | Redirect to login page with timeout message |
| `NOT_FOUND` | 404 | Requested resource does not exist | Show 404 error page |
| `ERROR_500` | 500 | Internal server error | Show generic error, suggest retry |
| `ERROR_501` | 501 | Feature not implemented | Hide feature or show "coming soon" |
| `ERROR_502` | 502 | Bad gateway | Backend unreachable, show connectivity error |
| `ERROR_503` | 503 | Service unavailable | Device overloaded, suggest waiting |
| `ERROR_504` | 504 | Gateway timeout | Request took too long, suggest retry |

### 14.2 Error Handling Pattern

```javascript
Page.postJSON({
    json: { cmd: RequestCmd.SYS_INFO, method: JSONMethod.GET },
    success: function(response) {
        if (response.success) {
            // Normal processing
        } else {
            handleApiError(response.message);
        }
    },
    error: function(xhr) {
        handleHttpError(xhr.status);
    }
});

function handleApiError(message) {
    switch (message) {
        case "NO_AUTH":
        case "LOGIN_TIMEOUT":
            sessionStorage.clear();
            window.location.href = Url.LOGIN + "?msg=" + encodeURIComponent(message);
            break;
        default:
            fyAlertMsgFail(message || "Unknown error");
    }
}

function handleHttpError(status) {
    switch (status) {
        case 0:
            fyAlertMsgFail("Device is unreachable. Check your connection.");
            break;
        case 500:
            fyAlertMsgFail("Internal server error. Please try again.");
            break;
        case 502:
        case 503:
        case 504:
            fyAlertMsgFail("Device is busy. Please wait and retry.");
            break;
        default:
            fyAlertMsgFail("HTTP Error: " + status);
    }
}
```

---

## 15. Multi-Language Support

### 15.1 Supported Languages

| Code | Language | Index | Notes |
|------|----------|-------|-------|
| `cn` | Chinese (简体中文) | 0 | Default language for Chinese market |
| `en` | English | 1 | Default international language |
| `th` | Thai (ไทย) | 2 | — |
| `el` | Spanish (Español) | 3 | — |
| `por` | Portuguese (Português) | 4 | — |
| `it` | Italian (Italiano) | 5 | — |
| `ar` | Arabic (العربية) | 6 | RTL layout required |
| `fr` | French (Français) | 7 | — |
| `sl` | Slovenian (Slovenščina) | 15 | — |
| `am` | Amharic (አማርኛ) | 16 | — |

### 15.2 Language Change

```javascript
function changeLanguage(langCode) {
    Page.postJSON({
        json: {
            cmd: RequestCmd.CHANGE_LANGUAGE,
            method: JSONMethod.POST,
            language: langCode
        },
        success: function(response) {
            if (response.success) {
                Page.language = langCode;
                // Reload page to apply new language
                window.location.reload();
            }
        }
    });
}

// Check if current language is Chinese
if (Page.IsChinese()) {
    // Apply Chinese-specific logic
}
```

### 15.3 RTL Support

For Arabic (`ar`), the UI must apply RTL (right-to-left) layout:

```css
/* Applied dynamically when language is Arabic */
[dir="rtl"] {
    direction: rtl;
    text-align: right;
}
```

---

## 16. Quick Reference Cheat Sheet

### API Call Template

```javascript
Page.postJSON({
    json: {
        cmd: RequestCmd.___,       // ← Fill command code
        method: JSONMethod.___,    // ← GET or POST
        // ← Add parameters here
    },
    success: function(r) { /* r.success, r.message, r.data */ },
    error: function() { /* Network error */ }
});
```

### Most-Used Commands

| Action | CMD | Method |
|--------|-----|--------|
| Login | `100` | POST |
| Logout | `101` | POST |
| Get system info | `0` | GET |
| Get WAN info | `206` | GET |
| Get WiFi 2.4G info | `209` | GET |
| Get WiFi 5G info | `210` | GET |
| Set network config | `3` | POST |
| Set WiFi config | `2` | POST |
| Set WiFi 5G config | `211` | POST |
| Send SMS | `13` | POST |
| Reboot | `99` | POST |
| Update firmware | `5` | POST |
| Restore defaults | `112` | POST |
| Get LTE status | `82` | GET |
| Query SIM status | `134` | GET |

### Key Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `success` | Boolean | `true` if operation succeeded |
| `message` | String | Error message or status text |
| `cmd` | Number | Echoed command code |
| `sessionId` | String | Session identifier (login response) |
| `token` | String | Auth token (login response) |
| `signal_lvl` | Number | Signal level 1–6 |
| `sim_status` | Number | SIM status 0–1 |
| `network_status` | Number | Connection status |
| `wan_ip` | String | WAN IP address |
| `uptime` | Number | System uptime in seconds |
| `firmware_version` | String | Current firmware version |

### Validation Quick Reference

```javascript
CheckUtil.checkIp("192.168.1.1")        // true
CheckUtil.checkIp("999.1.1.1")          // false
CheckUtil.checkMac("AA:BB:CC:DD:EE:FF") // true
CheckUtil.checkMac("aa-bb-cc-dd-ee-ff") // true
CheckUtil.checkMac("invalid")           // false
CheckUtil.checkPort(80)                  // true
CheckUtil.checkPort(99999)               // false
CheckUtil.checkRange(50, 1, 100)        // true
CheckUtil.checkRange(150, 1, 100)       // false
```

### Conversion Quick Reference

```javascript
ConvertUtil.ip4ToNum("192.168.1.1")     // 3232235777
ConvertUtil.parseSingalLevel(5)          // "Good"
ConvertUtil.parseSingalLevel(1)          // "No signal"
ConvertUtil.parseUptime(90061)           // "1d 1h 1m 1s"
Page.formatMAC("a1:b2:c3:d4:e5:f6")     // "A1:B2:C3:D4:E5:F6"
Md5.md5("admin")                         // "21232f297a57a5a743894a0e4a801fc3"
```

### Progress Time Quick Reference

| Operation | Timeout |
|-----------|---------|
| Reboot | 120s |
| Find AP | 15s |
| Partial Update | 150s |
| File Upload | 3s |
| Search PLMN | 120s |
| Upgrade Check | 60s |
| Remote Upgrade | 240s |

---

## Appendix A: CMD Code Range Map

```
  0 ─── 99    System & Core
 97 ─── 102   Authentication
103 ─── 116   Cellular & SIM
130 ─── 135   APN & VPN (legacy)
157 ─── 175   LTE Advanced & Network
180 ─── 199   Config Management & Upgrade
202 ─── 231   Firewall, WiFi, Wireless Advanced
232 ─── 275   Session, Reboot, eSIM, AT, DDOS
277 ─── 299   Network Mode, Voice, VoIP, MQTT
302 ─── 328   Mesh, Logs, VXLAN, Ports
332 ─── 367   VPN Status, Remote, SNMP, Parental
371 ─── 408   Sleep, Industry, Traffic, WiFi Init
412 ─── 443   SSID, Remote Ctrl, GNSS, IPv6
454 ─── 480   Logs, Multi-IP, Smart WiFi, FOTA
499 ─── 551   Misc Hardware, USB, Battery, Working Mode
1001 ── 1016  Diagnostic & Status (extended range)
```

---

## Appendix B: File Structure Reference

```
/
├── login.html                          # Login page
├── index.html                          # Main SPA shell
├── cgi-bin/
│   └── http.cgi                        # API endpoint
└── html/
    ├── changePasswd.html               # Password change
    ├── dashboard/
    │   └── dashboardIndex.html         # Dashboard
    ├── info/
    │   ├── sysInfo.html                # System info
    │   ├── wan_index.html              # WAN info
    │   ├── wifi24g_index.html          # WiFi 2.4G info
    │   └── wifi5g_index.html          # WiFi 5G info
    ├── config/
    │   ├── dhcpIndex.html              # DHCP/LAN config
    │   ├── wlan24gIndex.html           # WiFi 2.4G config
    │   └── wlan5gIndex.html           # WiFi 5G config
    ├── firewall/
    │   ├── ipFilterIndex.html          # IP filter
    │   ├── urlFilterIndex.html         # URL filter
    │   └── ...
    ├── sms/
    │   ├── smsInbox.html               # SMS inbox
    │   ├── smsSend.html                # SMS compose
    │   └── smsSetting.html             # SMS settings
    ├── vpn/
    │   ├── greIndex.html               # GRE VPN
    │   ├── pptpIndex.html              # PPTP VPN
    │   ├── l2tpIndex.html              # L2TP VPN
    │   └── ipsecIndex.html             # IPSec VPN
    ├── update/
    │   └── sysUpdate.html              # Firmware update
    └── ...
```

---

 **Document End**  
This documentation is a living reference. Update it when new `RequestCmd` codes are added or when utility functions change signature or behavior.
```
