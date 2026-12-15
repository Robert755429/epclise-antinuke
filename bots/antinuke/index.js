'use strict';
/**
 * Epclise Anti-Nuke - bot WhatsApp (Baileys)
 * - Nessun messaggio viene MAI inviato nei gruppi: solo log in console e messaggi privati agli owner.
 * - Comandi solo in privato e solo per gli owner.
 */
const fs = require('fs');
const path = require('path');
const pino = require('pino');
const B = require('@whiskeysockets/baileys');

const makeWASocket = B.default || B;
const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = B;
const config = require('../../config');

// ---------- Percorsi e costanti ----------
const ROOT = path.join(__dirname, '..', '..');
const SESSION_DIR = path.join(ROOT, 'session');
const BLACKLIST_FILE = path.join(ROOT, 'blacklist.json');
const PENDING_FILE = path.join(ROOT, 'pending.json');
const LOCK_NAME = '🔒 BLOCCATO ANTI-NUKE';
const GUARD_MS = 5000; // evita di ripetere la stessa punizione piu' volte di fila
const IGNORED_KEYS = new Set(['senderKeyDistributionMessage', 'messageContextInfo', 'protocolMessage']);

// ---------- Utility ----------
function log(msg) {
  console.log(msg);
}

// Estrae solo il numero da un JID (es. "393887347002:12@s.whatsapp.net" -> "393887347002")
function num(jid) {
  return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function loadJson(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (e) {
    return [];
  }
}

function saveJson(file, data) {
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
  } catch (e) {
    log('⚠️ Salvataggio fallito (' + path.basename(file) + '): ' + e.message);
  }
}

// ---------- Stato ----------
let sock = null;
let blacklist = loadJson(BLACKLIST_FILE);
let pending = loadJson(PENDING_FILE);

const ownerNums = config.ownerNumbers.map(num).filter(Boolean);
const ownerLidSet = new Set((config.ownerLids || []).map(num).filter(Boolean));
const botIds = new Set([num(config.botNumber)]);
const groupNames = new Map();
const actionHits = new Map(); // contatore azioni di gruppo per autore
const floodHits = new Map();  // contatore messaggi per sender
const guard = new Map();      // anti-ripetizione punizioni

function isBot(jid) {
  const n = num(jid);
  return !!n && botIds.has(n);
}

// Owner: controlla sender e (se e' una chat privata) anche "from". Il JID di un gruppo non conta mai.
function isOwner(sender, from) {
  const candidates = [sender];
  if (from && !String(from).endsWith('@g.us')) candidates.push(from);
  return candidates.some((c) => {
    const n = num(c);
    return !!n && (ownerNums.includes(n) || ownerLidSet.has(n));
  });
}

function isBlacklisted(id) {
  const n = num(id);
  if (!n) return false;
  return blacklist.some((e) => e.id === n || e.lid === n);
}

function addBlacklist(id, lid, reason) {
  const i = num(id);
  const l = num(lid);
  if (!i && !l) return false;
  if (isOwner(i) || isOwner(l) || isBot(i) || isBot(l)) return false;
  const dup = blacklist.some((e) => (i && (e.id === i || e.lid === i)) || (l && (e.id === l || e.lid === l)));
  if (dup) return false;
  blacklist.push({ id: i, lid: l, reason: reason, date: new Date().toISOString() });
  saveJson(BLACKLIST_FILE, blacklist);
  log('📕 Blacklist: +' + (i || l) + ' (' + reason + ')');
  return true;
}

function savePending() {
  saveJson(PENDING_FILE, pending);
}

function groupLabel(groupId) {
  return (groupNames.get(groupId) || 'Sconosciuto') + ' (' + groupId + ')';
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
    const res = await sock.groupParticipantsUpdate(groupId, [userId], action);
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

// Avviso in privato a ENTRAMBI gli owner (mai in gruppo)
async function alertOwner(text) {
  if (!sock) return;
  await Promise.all(
    config.ownerNumbers.map(async (n) => {
      try {
        await sock.sendMessage(n + '@s.whatsapp.net', { text: text });
      } catch (e) {
        log('⚠️ Avviso a ' + n + ' non inviato: ' + (e && e.message ? e.message : e));
      }
    })
  );
}

// ---------- Contatori ----------
function hitCount(map, key, windowMs) {
  const now = Date.now();
  const arr = (map.get(key) || []).filter((t) => now - t <= windowMs);
  arr.push(now);
  map.set(key, arr);
  return arr.length;
}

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

// Pulizia periodica della memoria dei contatori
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

// ---------- Punizioni ----------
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

// NUKE / FLOOD: chiude il gruppo, kick, blacklist, avviso. Tutto subito, senza attese.
async function nukeProtect(groupId, author, reason) {
  try {
    const n = num(author);
    if (!n || !guardOnce('nuke:' + n)) return;
    log('[NUKE] ' + reason + ' | autore +' + n + ' | ' + groupLabel(groupId));
    if (reason === 'flood-0.5s') log('[FLOOD] ' + n + ' ha fatto 4+ messaggi in 0.5s');

    // 1) chiusura gruppo + rinomina, 2) kick: lanciati subito in parallelo
    const tasks = [
      safe('chiusura gruppo (locked)', () => sock.groupSettingUpdate(groupId, 'locked')),
      safe('chiusura gruppo (announcement)', () => sock.groupSettingUpdate(groupId, 'announcement')),
      safe('rinomina gruppo', () => sock.groupUpdateSubject(groupId, LOCK_NAME)),
      kickUser(groupId, author, reason)
    ];
    await Promise.all(tasks);

    // 3) blacklist  4) avviso owner  5) pulizia contatori
    addBlacklist(author, author, reason);
    const head = reason === 'flood-0.5s' ? '💥 NUKE BLOCCATO IN 0.5s' : '💥 NUKE BLOCCATO IN 2s';
    const why = reason === 'flood-0.5s' ? '3+ comandi in 0.5s' : '2 azioni in 2s';
    await alertOwner(
      head + '\nGruppo: ' + groupLabel(groupId) + '\nChi: +' + n + '\nMotivo: ' + why +
        '\nAzioni: gruppo chiuso + autore kickato + blacklist'
    );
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
  const n = num(sender);
  const count = hitCount(floodHits, n, config.floodTime);
  if (count > config.floodLimit) {
    nukeProtect(groupId, sender, 'flood-0.5s');
    return true;
  }
  return false;
}

// ---------- Eventi di gruppo ----------
async function handlePromote(groupId, author, parts) {
  const nuking = isNukingNow(author);
  for (const p of parts) {
    if (isOwner(p) || isBot(p)) continue;
    // Solo demote del nuovo admin: nessun kick, nessuna blacklist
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

  // Ignora azioni degli owner / del bot / senza autore
  if (!author || authorIsMine) return;
  // Ignora entrate/uscite volontarie (autore = partecipante)
  if (parts.length > 0 && parts.every((p) => num(p) === num(author))) return;

  // Autore gia' in blacklist: kick immediato
  if (isBlacklisted(author)) {
    await punish(groupId, author, 'gia-in-blacklist', 'AZIONE DA UTENTE IN BLACKLIST');
    return;
  }

  // Regola nuke veloce: 2 azioni in 2000 ms
  if (['promote', 'remove', 'demote', 'add'].includes(action)) {
    let c = 0;
    for (let i = 0; i < parts.length; i++) {
      c = hitCount(actionHits, groupId + '|' + num(author), config.nukeTime);
    }
    if (c >= config.nukeLimit) {
      await nukeProtect(groupId, author, 'nuke-veloce');
      return;
    }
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
      if (u.id && u.subject && u.subject !== LOCK_NAME) groupNames.set(u.id, u.subject);
      const author = u.author;
      if (!author || isOwner(author) || isBot(author)) continue;
      await punish(u.id, author, 'modifica-gruppo', 'MODIFICA GRUPPO NON AUTORIZZATA');
    } catch (e) {
      log('⚠️ groups.update: ' + (e && e.message ? e.message : e));
    }
  }
}

// ---------- Messaggi ----------
// Impara i LID degli owner quando WhatsApp fornisce anche il numero (campi *Alt)
function learnLid(key) {
  try {
    const pairs = [[key.remoteJid, key.remoteJidAlt], [key.participant, key.participantAlt]];
    for (const [a, b] of pairs) {
      if (!a || !b) continue;
      const aIsLid = a.endsWith('@lid');
      const pn = aIsLid ? b : a;
      const lid = aIsLid ? a : b;
      if (lid.endsWith('@lid') && ownerNums.includes(num(pn))) ownerLidSet.add(num(lid));
    }
  } catch (e) {
    /* ignora */
  }
}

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

function normalizeGroupId(raw) {
  const g = String(raw || '').trim();
  return g.includes('@') ? g : g + '@g.us';
}

const HELP_TEXT =
  '📖 EPCLISE ANTI-NUKE - COMANDI\n\n' +
  config.prefix + 'help - lista comandi\n' +
  config.prefix + 'status - stato del bot\n' +
  config.prefix + 'blacklist - mostra la blacklist\n' +
  config.prefix + 'unban <numero> - rimuove dalla blacklist\n' +
  config.prefix + 'pending - promote in attesa\n' +
  config.prefix + 'approve <numero> - approva un promote\n' +
  config.prefix + 'deny <numero> - rifiuta un promote\n' +
  config.prefix + 'test-promote <id-gruppo> <numero-test> - simula un promote\n' +
  config.prefix + 'test-flood <id-gruppo> <numero-test> - simula un flood (CHIUDE il gruppo)';

async function handleCommand(replyJid, text) {
  const reply = async (t) => {
    await safe('risposta', () => sock.sendMessage(replyJid, { text: t }));
  };
  const parts = text.trim().split(/\s+/);
  const cmd = parts[0].slice(config.prefix.length).toLowerCase();
  const args = parts.slice(1);

  switch (cmd) {
    case 'help':
      await reply(HELP_TEXT);
      break;

    case 'status':
      await reply(
        '🛡️ EPCLISE ANTI-NUKE\nStato: ONLINE\nAnti-nuke: ON\nBot: ' + config.botNumber +
          '\nBlacklist: ' + blacklist.length + '\nPending: ' + pending.length
      );
      break;

    case 'blacklist': {
      if (!blacklist.length) {
        await reply('📕 Blacklist vuota.');
        break;
      }
      const lines = blacklist.slice(0, 40).map(
        (e, i) => (i + 1) + '. id: ' + (e.id || '-') + ' | lid: ' + (e.lid || '-') + ' | motivo: ' + e.reason
      );
      const extra = blacklist.length > 40 ? '\n... e altri ' + (blacklist.length - 40) : '';
      await reply('📕 BLACKLIST (' + blacklist.length + ')\n' + lines.join('\n') + extra);
      break;
    }

    case 'unban': {
      const n = num(args[0]);
      if (!n) {
        await reply('Uso: ' + config.prefix + 'unban <numero>');
        break;
      }
      const before = blacklist.length;
      blacklist = blacklist.filter((e) => !(String(e.id).includes(n) || String(e.lid).includes(n)));
      saveJson(BLACKLIST_FILE, blacklist);
      const removed = before - blacklist.length;
      await reply(removed ? '✅ Rimossi dalla blacklist: ' + removed : 'ℹ️ Nessun utente trovato con ' + n);
      break;
    }

    case 'pending': {
      if (!pending.length) {
        await reply('⏳ Nessun promote in attesa.');
        break;
      }
      const lines = pending.map(
        (e, i) => (i + 1) + '. nuovo admin: +' + num(e.newAdmin) + ' | promosso da: +' + num(e.promoter) + ' | gruppo: ' + e.groupId
      );
      await reply('⏳ PENDING (' + pending.length + ')\n' + lines.join('\n'));
      break;
    }

    case 'approve': {
      const n = num(args[0]);
      if (!n) {
        await reply('Uso: ' + config.prefix + 'approve <numero>');
        break;
      }
      const idx = pending.findIndex((e) => num(e.newAdmin).includes(n));
      if (idx === -1) {
        await reply('ℹ️ Nessun pending trovato per ' + n);
        break;
      }
      const item = pending[idx];
      const ok = await partAction(item.groupId, item.newAdmin, 'promote');
      if (!ok) {
        await reply('❌ Promote non riuscito (il bot e\' admin del gruppo?). Resta in pending.');
        break;
      }
      pending.splice(idx, 1);
      savePending();
      await reply('✅ Approvato: +' + num(item.newAdmin) + ' e\' di nuovo admin in ' + groupLabel(item.groupId));
      break;
    }

    case 'deny': {
      const n = num(args[0]);
      if (!n) {
        await reply('Uso: ' + config.prefix + 'deny <numero>');
        break;
      }
      const idx = pending.findIndex((e) => num(e.newAdmin).includes(n));
      if (idx === -1) {
        await reply('ℹ️ Nessun pending trovato per ' + n);
        break;
      }
      const item = pending.splice(idx, 1)[0];
      savePending();
      await reply('🚫 Rifiutato: +' + num(item.newAdmin) + ' resta senza admin in ' + groupLabel(item.groupId));
      break;
    }

    case 'test-promote': {
      if (args.length < 2 || !num(args[1])) {
        await reply('Uso: ' + config.prefix + 'test-promote <id-gruppo> <numero-test>');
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
        await reply('Uso: ' + config.prefix + 'test-flood <id-gruppo> <numero-test>');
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
  if (!isOwner(chat, chat)) return; // solo i 2 owner, nessun altro: silenzio

  await handleCommand(chat, text);
}

// ---------- Connessione ----------
function scheduleStart() {
  setTimeout(() => {
    start().catch((e) => {
      log('⚠️ Riavvio fallito: ' + (e && e.message ? e.message : e));
      scheduleStart();
    });
  }, 3000);
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
  const opts = {
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    getMessage: async () => undefined
  };
  try {
    const v = await fetchLatestBaileysVersion();
    if (v && v.version) opts.version = v.version;
  } catch (e) {
    log('ℹ️ Versione WhatsApp non recuperata, uso quella di default');
  }
  if (Browsers && Browsers.ubuntu) opts.browser = Browsers.ubuntu('Chrome');

  const s = makeWASocket(opts);
  sock = s;
  let pairingRequested = false;

  s.ev.on('creds.update', saveCreds);

  s.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect, qr } = u;

    // Pairing code al posto del QR (si richiede quando il socket e' pronto)
    if (qr && !s.authState.creds.registered && !pairingRequested) {
      pairingRequested = true;
      try {
        const code = await s.requestPairingCode(config.botNumber);
        log('CODICE PAIRING: ' + code);
      } catch (e) {
        pairingRequested = false;
        log('⚠️ Richiesta pairing code fallita: ' + (e && e.message ? e.message : e));
      }
    }

    if (connection === 'open') {
      log('✅ CONNESSO a WhatsApp come +' + num(s.user && s.user.id));
      if (s.user) {
        botIds.add(num(s.user.id));
        if (s.user.lid) {
          botIds.add(num(s.user.lid));
          ownerLidSet.add(num(s.user.lid));
        }
      }
      await safe('caricamento gruppi', async () => {
        const groups = await s.groupFetchAllParticipating();
        for (const g of Object.values(groups)) {
          if (g.subject && g.subject !== LOCK_NAME) groupNames.set(g.id, g.subject);
        }
        log('📚 Gruppi monitorati: ' + Object.keys(groups).length);
      });
    }

    if (connection === 'close') {
      const code = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
        ? lastDisconnect.error.output.statusCode
        : undefined;
      if (code === DisconnectReason.loggedOut) {
        log('❌ Logged Out (401) - Sessione scaduta - rifai pairing');
        try {
          fs.rmSync(SESSION_DIR, { recursive: true, force: true });
        } catch (e) {
          /* ignora */
        }
        process.exit(1);
      } else {
        log('🔄 Riconnessione in corso (codice ' + code + ')...');
        scheduleStart();
      }
    }
  });

  s.ev.on('group-participants.update', (ev) => {
    onParticipants(ev).catch((e) => log('⚠️ participants.update: ' + (e && e.message ? e.message : e)));
  });

  s.ev.on('groups.update', (updates) => {
    onGroupsUpdate(updates).catch((e) => log('⚠️ groups.update: ' + (e && e.message ? e.message : e)));
  });

  s.ev.on('groups.upsert', (groups) => {
    for (const g of groups || []) {
      if (g.id && g.subject && g.subject !== LOCK_NAME) groupNames.set(g.id, g.subject);
    }
  });

  s.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      try {
        await onMessage(m);
      } catch (e) {
        log('⚠️ messages.upsert: ' + (e && e.message ? e.message : e));
      }
    }
  });
}

process.on('unhandledRejection', (e) => log('⚠️ Promessa non gestita: ' + (e && e.message ? e.message : e)));
process.on('uncaughtException', (e) => log('⚠️ Eccezione non gestita: ' + (e && e.message ? e.message : e)));

log('🛡️ Epclise Anti-Nuke in avvio...');
start().catch((e) => {
  log('⚠️ Avvio fallito: ' + (e && e.message ? e.message : e));
  scheduleStart();
});
