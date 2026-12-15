'use strict';
/**
 * Blacklist salvata in blacklist.json: { id, lid, reason, date }
 */
const { paths, loadJson, saveJson, num, log } = require('./context');
const { isOwner, isBot } = require('./owners');

let list = loadJson(paths.BLACKLIST_FILE);

function isBlacklisted(id) {
  const n = num(id);
  if (!n) return false;
  return list.some((e) => e.id === n || e.lid === n);
}

// Evita duplicati, non blacklista mai owner/bot, salva subito
function addBlacklist(id, lid, reason) {
  const i = num(id);
  const l = num(lid);
  if (!i && !l) return false;
  if (isOwner(i) || isOwner(l) || isBot(i) || isBot(l)) return false;
  const dup = list.some((e) => (i && (e.id === i || e.lid === i)) || (l && (e.id === l || e.lid === l)));
  if (dup) return false;
  list.push({ id: i, lid: l, reason: reason, date: new Date().toISOString() });
  saveJson(paths.BLACKLIST_FILE, list);
  log('📕 Blacklist: +' + (i || l) + ' (' + reason + ')');
  return true;
}

function allBlacklist() {
  return list;
}

// Rimuove chi ha id o lid che contiene il numero. Ritorna quanti ne ha tolti.
function removeFromBlacklist(n) {
  const before = list.length;
  list = list.filter((e) => !(String(e.id).includes(n) || String(e.lid).includes(n)));
  saveJson(paths.BLACKLIST_FILE, list);
  return before - list.length;
}

module.exports = { isBlacklisted, addBlacklist, allBlacklist, removeFromBlacklist };
