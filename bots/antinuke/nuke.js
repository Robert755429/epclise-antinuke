'use strict';
/**
 * Anti-nuke / anti-flood veloce.
 * - 2 azioni di gruppo in 2000 ms = NUKE
 * - piu' di 3 messaggi/comandi in 500 ms = FLOOD
 * Appena scatta: chiude il gruppo, kick, blacklist, avviso owner. Senza aspettare.
 */
const { config, ctx, log, num, LOCK_NAME } = require('./context');
const { safe, kickUser, alertOwner, groupLabel } = require('./actions');
const { addBlacklist } = require('./blacklist');
const { actionHits, floodHits, hitCount, guardOnce } = require('./counters');

// Kick + blacklist + avviso (senza chiudere il gruppo)
async function punish(groupId, author, reason, title) {
  const n = num(author);
  if (!n || !guardOnce('punish:' + n)) return;
  log('🚨 ' + title + ' | autore +' + n + ' | ' + groupLabel(groupId));
  await kickUser(groupId, author, reason);
  addBlacklist(author, author, reason);
  await alertOwner(
    '🚨 ' + title + '\nGruppo: ' + groupLabel(groupId) + '\nChi: +' + n + '\nMotivo: ' + reason + '\nAzione: kick + blacklist'
  );
}

// NUKE / FLOOD: chiusura gruppo + rinomina + kick subito, poi blacklist e avviso
async function nukeProtect(groupId, author, reason) {
  try {
    const n = num(author);
    if (!n || !guardOnce('nuke:' + n)) return;
    log('[NUKE] ' + reason + ' | autore +' + n + ' | ' + groupLabel(groupId));
    if (reason === 'flood-0.5s') log('[FLOOD] +' + n + ' ha fatto 4+ messaggi in 0.5s');

    const sock = ctx.sock;
    await Promise.all([
      safe('chiusura gruppo (locked)', () => sock.groupSettingUpdate(groupId, 'locked')),
      safe('chiusura gruppo (announcement)', () => sock.groupSettingUpdate(groupId, 'announcement')),
      safe('rinomina gruppo', () => sock.groupUpdateSubject(groupId, LOCK_NAME)),
      kickUser(groupId, author, reason)
    ]);

    addBlacklist(author, author, reason);
    const head = reason === 'flood-0.5s' ? '💥 NUKE BLOCCATO IN 0.5s' : '💥 NUKE BLOCCATO IN 2s';
    const why = reason === 'flood-0.5s' ? '3+ comandi in 0.5s' : '2 azioni in 2s';
    await alertOwner(
      head + '\nGruppo: ' + groupLabel(groupId) + '\nChi: +' + n + '\nMotivo: ' + why +
        '\nAzioni: gruppo chiuso + autore kickato + blacklist'
    );

    // pulizia contatori dell'autore
    floodHits.delete(n);
    for (const k of Array.from(actionHits.keys())) {
      if (k.endsWith('|' + n)) actionHits.delete(k);
    }
  } catch (e) {
    log('⚠️ nukeProtect errore: ' + (e && e.message ? e.message : e));
  }
}

// Conta un messaggio di gruppo per il flood. Ritorna true se e' scattato il nuke.
function registerFlood(groupId, sender) {
  const count = hitCount(floodHits, num(sender), config.floodTime);
  if (count > config.floodLimit) {
    nukeProtect(groupId, sender, 'flood-0.5s');
    return true;
  }
  return false;
}

// Conta le azioni di gruppo di un autore (una per partecipante). Ritorna true se e' scattato il nuke.
async function registerActions(groupId, author, howMany) {
  let c = 0;
  for (let i = 0; i < howMany; i++) {
    c = hitCount(actionHits, groupId + '|' + num(author), config.nukeTime);
  }
  if (c >= config.nukeLimit) {
    await nukeProtect(groupId, author, 'nuke-veloce');
    return true;
  }
  return false;
}

module.exports = { punish, nukeProtect, registerFlood, registerActions };
