'use strict';
/**
 * messages.upsert: flood in gruppo (mai risposte in gruppo) e comandi in privato.
 */
const { config } = require('./context');
const { isOwner, isBot, learnLid } = require('./owners');
const { isBlacklisted } = require('./blacklist');
const { punish, registerFlood } = require('./nuke');
const { handleCommand } = require('./commands');

const IGNORED_KEYS = new Set(['senderKeyDistributionMessage', 'messageContextInfo', 'protocolMessage']);

function extractText(message) {
  let msg = message || {};
  for (let i = 0; i < 4; i++) {
    const inner =
      (msg.ephemeralMessage && msg.ephemeralMessage.message) ||
      (msg.viewOnceMessage && msg.viewOnceMessage.message) ||
      (msg.documentWithCaptionMessage && msg.documentWithCaptionMessage.message);
    if (!inner) break;
    msg = inner;
  }
  return (
    msg.conversation ||
    (msg.extendedTextMessage && msg.extendedTextMessage.text) ||
    (msg.imageMessage && msg.imageMessage.caption) ||
    (msg.videoMessage && msg.videoMessage.caption) ||
    ''
  );
}

async function onGroupMessage(m) {
  const key = m.key;
  const groupId = key.remoteJid;
  if (key.fromMe) return;
  const content = Object.keys(m.message || {}).filter((k) => !IGNORED_KEYS.has(k));
  if (!content.length) return;
  learnLid(key);
  const sender = key.participant || m.participant;
  if (!sender) return;
  if (isOwner(sender, groupId) || isBot(sender)) return;
  // I comandi in gruppo non ricevono MAI risposta, ma contano per il flood
  if (isBlacklisted(sender)) {
    punish(groupId, sender, 'gia-in-blacklist', 'MESSAGGIO DA UTENTE IN BLACKLIST').catch(() => {});
    return;
  }
  registerFlood(groupId, sender);
}

async function onMessage(m) {
  if (!m || !m.message || !m.key) return;
  const key = m.key;
  const remote = key.remoteJid || '';
  if (!remote || remote.endsWith('@broadcast') || remote.endsWith('@newsletter')) return;

  if (remote.endsWith('@g.us')) {
    await onGroupMessage(m);
    return;
  }

  // Chat privata (accetta anche @lid se WhatsApp fornisce il numero reale)
  learnLid(key);
  let chat = remote;
  if (remote.endsWith('@lid') && key.remoteJidAlt && key.remoteJidAlt.endsWith('@s.whatsapp.net')) chat = key.remoteJidAlt;
  if (!chat.endsWith('@s.whatsapp.net')) return; // i comandi funzionano SOLO in privato

  // Messaggi inviati dal bot stesso: solo nella chat con se stesso
  if (key.fromMe && !isBot(chat)) return;

  const text = extractText(m.message).trim();
  if (!text.startsWith(config.prefix)) return;
  if (!isOwner(chat, chat)) return; // solo gli owner, nessun altro: silenzio

  await handleCommand(chat, text);
}

module.exports = { onMessage };
