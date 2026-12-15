'use strict';
/**
 * Comandi (solo in privato, solo owner).
 */
const { config, ctx, num } = require('./context');
const { isOwner, isBot } = require('./owners');
const { allBlacklist, removeFromBlacklist } = require('./blacklist');
const { safe, groupLabel } = require('./actions');
const { registerFlood } = require('./nuke');
const { allPending, approve, deny } = require('./autoadmin');
const { onParticipants } = require('./groupEvents');

const P = config.prefix;

const HELP_TEXT =
  '📖 EPCLISE ANTI-NUKE - COMANDI\n\n' +
  P + 'help - lista comandi\n' +
  P + 'status - stato del bot\n' +
  P + 'blacklist - mostra la blacklist\n' +
  P + 'unban <numero> - rimuove dalla blacklist\n' +
  P + 'pending - promote in attesa\n' +
  P + 'approve <numero> - approva un promote\n' +
  P + 'deny <numero> - rifiuta un promote\n' +
  P + 'test-promote <id-gruppo> <numero-test> - simula un promote\n' +
  P + 'test-flood <id-gruppo> <numero-test> - simula un flood (CHIUDE il gruppo)';

function normalizeGroupId(raw) {
  const g = String(raw || '').trim();
  return g.includes('@') ? g : g + '@g.us';
}

async function handleCommand(replyJid, text) {
  const reply = async (t) => {
    await safe('risposta', () => ctx.sock.sendMessage(replyJid, { text: t }));
  };
  const parts = text.trim().split(/\s+/);
  const cmd = parts[0].slice(P.length).toLowerCase();
  const args = parts.slice(1);

  switch (cmd) {
    case 'help':
      await reply(HELP_TEXT);
      break;

    case 'status':
      await reply(
        '🛡️ EPCLISE ANTI-NUKE\nStato: ONLINE\nAnti-nuke: ON\nBot: ' + config.botNumber +
          '\nBlacklist: ' + allBlacklist().length + '\nPending: ' + allPending().length
      );
      break;

    case 'blacklist': {
      const bl = allBlacklist();
      if (!bl.length) {
        await reply('📕 Blacklist vuota.');
        break;
      }
      const lines = bl.slice(0, 40).map(
        (e, i) => (i + 1) + '. id: ' + (e.id || '-') + ' | lid: ' + (e.lid || '-') + ' | motivo: ' + e.reason
      );
      const extra = bl.length > 40 ? '\n... e altri ' + (bl.length - 40) : '';
      await reply('📕 BLACKLIST (' + bl.length + ')\n' + lines.join('\n') + extra);
      break;
    }

    case 'unban': {
      const n = num(args[0]);
      if (!n) {
        await reply('Uso: ' + P + 'unban <numero>');
        break;
      }
      const removed = removeFromBlacklist(n);
      await reply(removed ? '✅ Rimossi dalla blacklist: ' + removed : 'ℹ️ Nessun utente trovato con ' + n);
      break;
    }

    case 'pending': {
      const pd = allPending();
      if (!pd.length) {
        await reply('⏳ Nessun promote in attesa.');
        break;
      }
      const lines = pd.map(
        (e, i) => (i + 1) + '. nuovo admin: +' + num(e.newAdmin) + ' | promosso da: +' + num(e.promoter) + ' | gruppo: ' + e.groupId
      );
      await reply('⏳ PENDING (' + pd.length + ')\n' + lines.join('\n'));
      break;
    }

    case 'approve': {
      const n = num(args[0]);
      if (!n) {
        await reply('Uso: ' + P + 'approve <numero>');
        break;
      }
      const r = await approve(n);
      if (r.status === 'none') await reply('ℹ️ Nessun pending trovato per ' + n);
      else if (r.status === 'fail') await reply('❌ Promote non riuscito (il bot e\' admin del gruppo?). Resta in pending.');
      else await reply('✅ Approvato: +' + num(r.item.newAdmin) + ' e\' di nuovo admin in ' + groupLabel(r.item.groupId));
      break;
    }

    case 'deny': {
      const n = num(args[0]);
      if (!n) {
        await reply('Uso: ' + P + 'deny <numero>');
        break;
      }
      const item = deny(n);
      if (!item) await reply('ℹ️ Nessun pending trovato per ' + n);
      else await reply('🚫 Rifiutato: +' + num(item.newAdmin) + ' resta senza admin in ' + groupLabel(item.groupId));
      break;
    }

    case 'test-promote': {
      if (args.length < 2 || !num(args[1])) {
        await reply('Uso: ' + P + 'test-promote <id-gruppo> <numero-test>');
        break;
      }
      if (isOwner(args[1]) || isBot(args[1])) {
        await reply('❌ Usa un numero che NON sia owner/bot.');
        break;
      }
      const gid = normalizeGroupId(args[0]);
      const jid = num(args[1]) + '@s.whatsapp.net';
      const fakeAuthor = '999' + Date.now() + '@s.whatsapp.net';
      await reply('🧪 Test promote avviato su ' + gid + ' per +' + num(args[1]));
      await onParticipants({ id: gid, author: fakeAuthor, participants: [jid], action: 'promote' });
      break;
    }

    case 'test-flood': {
      if (args.length < 2 || !num(args[1])) {
        await reply('Uso: ' + P + 'test-flood <id-gruppo> <numero-test>');
        break;
      }
      if (isOwner(args[1]) || isBot(args[1])) {
        await reply('❌ Usa un numero che NON sia owner/bot.');
        break;
      }
      const gid = normalizeGroupId(args[0]);
      const jid = num(args[1]) + '@s.whatsapp.net';
      await reply('🧪 Test flood avviato su ' + gid + ' (il gruppo verra\' CHIUSO).');
      for (let i = 0; i < config.floodLimit + 1; i++) registerFlood(gid, jid);
      break;
    }

    default:
      break; // comando sconosciuto: nessuna risposta
  }
}

module.exports = { handleCommand };
