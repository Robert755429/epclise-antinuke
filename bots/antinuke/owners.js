'use strict';
/**
 * Riconoscimento owner e bot.
 */
const { config, ctx, num } = require('./context');

const ownerNums = config.ownerNumbers.map(num).filter(Boolean);

function isBot(jid) {
  const n = num(jid);
  return !!n && ctx.botIds.has(n);
}

// Owner: controlla sender e (se e' una chat privata) anche "from". Il JID di un gruppo non conta mai.
function isOwner(sender, from) {
  const candidates = [sender];
  if (from && !String(from).endsWith('@g.us')) candidates.push(from);
  return candidates.some((c) => {
    const n = num(c);
    return !!n && (ownerNums.includes(n) || ctx.ownerLidSet.has(n));
  });
}

// Impara i LID degli owner quando WhatsApp fornisce anche il numero (campi *Alt)
function learnLid(key) {
  try {
    const pairs = [[key.remoteJid, key.remoteJidAlt], [key.participant, key.participantAlt]];
    for (const [a, b] of pairs) {
      if (!a || !b) continue;
      const aIsLid = a.endsWith('@lid');
      const pn = aIsLid ? b : a;
      const lid = aIsLid ? a : b;
      if (lid.endsWith('@lid') && ownerNums.includes(num(pn))) ctx.ownerLidSet.add(num(lid));
    }
  } catch (e) {
    /* ignora */
  }
}

module.exports = { isBot, isOwner, learnLid };
