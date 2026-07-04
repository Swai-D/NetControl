// In-memory store — resets on backend restart. Good enough for now;
// can swap to a JSON file or DB later if persistence across restarts matters.

const nicknames  = new Map(); // mac (lowercase) → nickname
const blockedMacs = new Set(); // mac (lowercase) — tracked locally since we
                                // don't have a confirmed "get blocked list" cmd

function normMac(mac) { return (mac || '').toLowerCase(); }

function setNickname(mac, nickname) {
  nicknames.set(normMac(mac), nickname);
}
function getNickname(mac) {
  return nicknames.get(normMac(mac)) || null;
}
function getAllNicknames() {
  return Object.fromEntries(nicknames);
}

function markBlocked(mac) { blockedMacs.add(normMac(mac)); }
function markUnblocked(mac) { blockedMacs.delete(normMac(mac)); }
function isBlocked(mac) { return blockedMacs.has(normMac(mac)); }
function getAllBlocked() { return Array.from(blockedMacs); }

module.exports = {
  setNickname, getNickname, getAllNicknames,
  markBlocked, markUnblocked, isBlocked, getAllBlocked,
};