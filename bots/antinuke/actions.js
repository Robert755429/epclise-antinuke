'use strict';
/**
 * Azioni di gruppo e avvisi. Tutto in try/catch: se il bot non e' admin logga e NON crasha.
 * MAI messaggi in gruppo: gli avvisi vanno solo in privato agli owner.
 */
const { config, ctx, log, num } = require('./context');

function groupLabel(groupId) {
  return (ctx.groupNames.get(groupId) || 'Sconosciuto') + ' (' + groupId + ')';
}

// Esegue una funzione async senza mai crashare
async function safe(label, fn) {
  try {
    return await fn();
  } catch (e) {
    log('⚠️ Fallito (' + label + '): ' + (e && e.message ? e.message : e));
    return null;
  }
}

// Azione su un partecipante (remove / promote / demote). Ritorna true se riuscita.
async function partAction(groupId, userId, action) {
  try {
    const res = await ctx.sock.groupParticipantsUpdate(groupId, [userId], action);
    const st = res && res[0] && res[0].status;
    if (st && String(st) !== '200') {
      log('⚠️ ' + action + ' fallito su ' + num(userId) + ' in ' + groupLabel(groupId) + ' (stato ' + st + ', il bot e\' admin?)');
      return false;
    }
    return true;
  } catch (e) {
    log('⚠️ ' + action + ' fallito su ' + num(userId) + ' in ' + groupLabel(groupId) + ': ' + (e && e.message ? e.message : e));
    return false;
  }
}

async function kickUser(groupId, userId, reason) {
  const ok = await partAction(groupId, userId, 'remove');
  if (ok) log('🥾 Kick di +' + num(userId) + ' da ' + groupLabel(groupId) + ' (' + reason + ')');
  return ok;
}

// Avviso in privato a TUTTI gli owner dell'account (mai in gruppo)
async function alertOwner(text) {
  if (!ctx.sock) return;
  await Promise.all(
    config.ownerNumbers.map(async (n) => {
      try {
        await ctx.sock.sendMessage(n + '@s.whatsapp.net', { text: text });
      } catch (e) {
        log('⚠️ Avviso a ' + n + ' non inviato: ' + (e && e.message ? e.message : e));
      }
    })
  );
}

module.exports = { groupLabel, safe, partAction, kickUser, alertOwner };
