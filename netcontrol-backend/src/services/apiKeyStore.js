const crypto = require('crypto');

let currentApiKey = `nc_live_${crypto.randomBytes(10).toString('hex')}`;

// Router session established by the most recent successful dashboard login.
// API-key callers reuse this instead of needing their own password/login flow.
let sharedRouterSession = null; // { routerSessionId, password }

function getApiKey() { return currentApiKey; }

function regenerateApiKey() {
  currentApiKey = `nc_live_${crypto.randomBytes(10).toString('hex')}`;
  return currentApiKey;
}

function isValidApiKey(key) {
  return !!key && key === currentApiKey;
}

function setSharedRouterSession(routerSessionId, password) {
  sharedRouterSession = { routerSessionId, password };
}

function getSharedRouterSession() {
  return sharedRouterSession;
}

module.exports = {
  getApiKey,
  regenerateApiKey,
  isValidApiKey,
  setSharedRouterSession,
  getSharedRouterSession,
};