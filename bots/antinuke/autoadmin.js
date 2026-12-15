'use strict';
/**
 * Auto-admin: gestione dei promote.
 * Se un admin normale promuove qualcuno: SOLO demote del nuovo admin + pending + avviso agli owner.
 * Nessun kick, nessuna blacklist. Il nuovo admin resta demotato finche' un owner usa !approve.
 */
const { paths, config, loadJson, saveJson, num, log } = require('./context');
const { isOwner, isBot } = require('./owners');
const { partAction, alertOwner, groupLabel } = require('./actions');
const { isNukingNow } = require('./counters');

let pending = loadJson(paths.PENDING_FILE);

function savePending() {
  saveJson(paths.PENDING_FILE, pending);
}

function allPending() {
  return pending;
}

function findPending(n) {
  return pending.findIndex((e) => num(e.newAdmin).includes(n));
}

async function handlePromote(groupId, author, parts) {
  const nuking = isNukingNow(author); // se e' dentro un nuke vale la regola nuke, non il pending
  for (const p of parts) {
    if (isOwner(p) || isBot(p)) continue;
    await partAction(groupId, p, 'demote');
    if (nuking) {
      log('⚠️ Promote dentro un nuke: vale la regola nuke, nessun pending (+' + num(p) + ' demotato)');
      continue;
    }
    const np = num(p);
    if (pending.some((e) => e.groupId === groupId && num(e.newAdmin) === np)) continue;
    pending.push({ groupId: groupId, promoter: author, newAdmin: p, date: new Date().toISOString() });
    savePending();
    log('⏳ Promote in attesa: +' + np + ' in ' + groupLabel(groupId));
    await alertOwner(
      '⏳ PROMOTE IN ATTESA - NON KICKATO NESSUNO\n' +
        'Gruppo: ' + groupLabel(groupId) + '\n' +
        'Chi ha promosso: +' + num(author) + '\n' +
        'Nuovo admin demotato in attesa: +' + np + '\n' +
        'Per approvare: ' + config.prefix + 'approve ' + np + '\n' +
        'Per rifiutare: ' + config.prefix + 'deny ' + np
    );
  }
}

// !approve: promuove davvero il numero nel suo gruppo. Ritorna { status: 'none'|'fail'|'ok', item }
async function approve(n) {
  const idx = findPending(n);
  if (idx === -1) return { status: 'none' };
  const item = pending[idx];
  const ok = await partAction(item.groupId, item.newAdmin, 'promote');
  if (!ok) return { status: 'fail', item: item };
  pending.splice(idx, 1);
  savePending();
  return { status: 'ok', item: item };
}

// !deny: toglie dal pending senza promuovere. Ritorna l'elemento o null.
function deny(n) {
  const idx = findPending(n);
  if (idx === -1) return null;
  const item = pending.splice(idx, 1)[0];
  savePending();
  return item;
}

module.exports = { handlePromote, allPending, approve, deny };
