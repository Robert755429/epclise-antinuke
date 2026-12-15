'use strict';
/**
 * Eventi group-participants.update e groups.update.
 */
const { ctx, log, num, LOCK_NAME } = require('./context');
const { isOwner, isBot } = require('./owners');
const { isBlacklisted } = require('./blacklist');
const { kickUser, alertOwner, groupLabel } = require('./actions');
const { punish, registerActions } = require('./nuke');
const { handlePromote } = require('./autoadmin');

async function onParticipants(ev) {
  const groupId = ev.id;
  const action = ev.action;
  const parts = (ev.participants || [])
    .map((p) => (typeof p === 'string' ? p : p && (p.id || p.phoneNumber)))
    .filter(Boolean);
  const author = ev.author || '';
  const authorIsMine = !!author && (isOwner(author) || isBot(author));

  // Utente in blacklist che rientra nel gruppo: kick immediato
  if (action === 'add' && !authorIsMine) {
    for (const p of parts) {
      if (isBlacklisted(p) && !isOwner(p) && !isBot(p)) {
        log('🚫 Utente in blacklist rientrato: +' + num(p) + ' in ' + groupLabel(groupId));
        await kickUser(groupId, p, 'blacklist-rientro');
        await alertOwner(
          '🚫 UTENTE IN BLACKLIST KICKATO\nGruppo: ' + groupLabel(groupId) + '\nChi: +' + num(p) + '\nAzione: kick immediato'
        );
      }
    }
  }

  // Ignora azioni di owner / bot / senza autore
  if (!author || authorIsMine) return;
  // Ignora entrate/uscite volontarie (autore = partecipante)
  if (parts.length > 0 && parts.every((p) => num(p) === num(author))) return;

  // Autore gia' in blacklist: kick immediato
  if (isBlacklisted(author)) {
    await punish(groupId, author, 'gia-in-blacklist', 'AZIONE DA UTENTE IN BLACKLIST');
    return;
  }

  // Nuke veloce: 2 azioni in 2000 ms
  if (['promote', 'remove', 'demote', 'add'].includes(action)) {
    if (await registerActions(groupId, author, parts.length)) return;
  }

  if (action === 'remove') {
    await punish(groupId, author, 'nuke-kick', 'KICK NON AUTORIZZATO');
    return;
  }
  if (action === 'demote') {
    if (parts.some((p) => isBot(p) || isOwner(p))) {
      await punish(groupId, author, 'demote-owner', 'DEMOTE DEL BOT / OWNER');
    }
    return;
  }
  if (action === 'promote') {
    await handlePromote(groupId, author, parts);
  }
}

async function onGroupsUpdate(updates) {
  for (const u of updates || []) {
    try {
      if (u.id && u.subject && u.subject !== LOCK_NAME) ctx.groupNames.set(u.id, u.subject);
      const author = u.author;
      if (!author || isOwner(author) || isBot(author)) continue;
      await punish(u.id, author, 'modifica-gruppo', 'MODIFICA GRUPPO NON AUTORIZZATA');
    } catch (e) {
      log('⚠️ groups.update: ' + (e && e.message ? e.message : e));
    }
  }
}

module.exports = { onParticipants, onGroupsUpdate };
