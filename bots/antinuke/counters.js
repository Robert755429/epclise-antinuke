'use strict';
/**
 * Contatori a finestra temporale per anti-flood e anti-nuke (nessun debounce, nessun timer lungo).
 */
const { GUARD_MS, num } = require('./context');

const actionHits = new Map(); // azioni di gruppo per autore (promote, remove, demote, add)
const floodHits = new Map();  // messaggi/comandi per sender
const guard = new Map();      // anti-ripetizione delle punizioni

// Registra un colpo e ritorna quanti ce ne sono dentro la finestra
function hitCount(map, key, windowMs) {
  const now = Date.now();
  const arr = (map.get(key) || []).filter((t) => now - t <= windowMs);
  arr.push(now);
  map.set(key, arr);
  return arr.length;
}

// true solo la prima volta nei GUARD_MS
function guardOnce(key) {
  const now = Date.now();
  const last = guard.get(key);
  if (last && now - last < GUARD_MS) return false;
  guard.set(key, now);
  return true;
}

function isNukingNow(author) {
  const last = guard.get('nuke:' + num(author));
  return !!last && Date.now() - last < GUARD_MS;
}

// Pulizia periodica della memoria
setInterval(() => {
  const now = Date.now();
  for (const map of [actionHits, floodHits]) {
    for (const [k, arr] of map) {
      if (!arr.length || now - arr[arr.length - 1] > 10000) map.delete(k);
    }
  }
  for (const [k, t] of guard) {
    if (now - t > 60000) guard.delete(k);
  }
}, 30000).unref();

module.exports = { actionHits, floodHits, hitCount, guardOnce, isNukingNow };
