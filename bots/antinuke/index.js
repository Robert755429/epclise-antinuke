'use strict';
/**
 * Epclise Anti-Nuke - entry del bot WhatsApp (Baileys).
 * Qui c'e' solo la connessione e il collegamento degli eventi ai moduli:
 *   context.js    configurazione, log, stato condiviso
 *   owners.js     owner / bot
 *   blacklist.js  blacklist
 *   actions.js    kick, demote, avvisi agli owner
 *   counters.js   contatori flood / nuke
 *   nuke.js       anti-nuke e anti-flood
 *   autoadmin.js  promote in attesa (pending / approve / deny)
 *   groupEvents.js eventi di gruppo
 *   messages.js   messaggi e flood
 *   commands.js   comandi in privato
 */
const fs = require('fs');
const pino = require('pino');
const B = require('@whiskeysockets/baileys');

const makeWASocket = B.default || B;
const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = B;

const { config, paths, ctx, log, num, LOCK_NAME } = require('./context');
const { safe } = require('./actions');
const { onParticipants, onGroupsUpdate } = require('./groupEvents');
const { onMessage } = require('./messages');

function errText(e) {
  return e && e.message ? e.message : String(e);
}

// Stato del pairing code a livello di modulo (NON dentro start()): deve sopravvivere
// alle riconnessioni. Dopo la richiesta, Baileys chiude la connessione (codice 428) e va
// riconnessa SENZA richiedere un codice nuovo, altrimenti si invalida quello appena mostrato
// e non si fa in tempo a inserirlo su WhatsApp. Se il codice scade senza essere usato,
// dopo PAIRING_RETRY_MS si sblocca per permettere una nuova richiesta.
const PAIRING_RETRY_MS = 60000;
let pairingRequested = false;
let pairingRetryTimer = null;

function scheduleStart() {
  setTimeout(() => {
    start().catch((e) => {
      log('⚠️ Riavvio fallito: ' + errText(e));
      scheduleStart();
    });
  }, 3000);
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(paths.SESSION_DIR);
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
  ctx.sock = s;

  s.ev.on('creds.update', saveCreds);

  s.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect, qr } = u;

    // Pairing code al posto del QR (si richiede quando il socket non e' ancora collegato).
    // Non si richiede un codice nuovo ad ogni riconnessione: solo la prima volta, poi si
    // aspetta che l'utente lo inserisca su WhatsApp (vedi PAIRING_RETRY_MS sopra).
    if (!s.authState.creds.registered && !pairingRequested) {
      pairingRequested = true;
      try {
        const code = await s.requestPairingCode(config.botNumber);
        log('CODICE PAIRING: ' + code + ' (hai ' + (PAIRING_RETRY_MS / 1000) + 's per inserirlo su WhatsApp)');
        clearTimeout(pairingRetryTimer);
        pairingRetryTimer = setTimeout(() => {
          if (!s.authState.creds.registered) {
            pairingRequested = false; // il codice e' scaduto: alla prossima riconnessione ne verra' chiesto uno nuovo
            log("⌛ Codice pairing scaduto senza essere usato, ne verra' generato uno nuovo");
          }
        }, PAIRING_RETRY_MS);
      } catch (e) {
        pairingRequested = false;
        log('⚠️ Richiesta pairing code fallita: ' + errText(e));
      }
    }

    if (connection === 'open') {
      clearTimeout(pairingRetryTimer);
      log('Epclise Anti-nuke  collegato tutto sotto controllo');
      log('✅ CONNESSO a WhatsApp come +' + num(s.user && s.user.id));
      if (s.user) {
        ctx.botIds.add(num(s.user.id));
        if (s.user.lid) {
          ctx.botIds.add(num(s.user.lid));
          ctx.ownerLidSet.add(num(s.user.lid));
        }
      }
      await safe('caricamento gruppi', async () => {
        const groups = await s.groupFetchAllParticipating();
        for (const g of Object.values(groups)) {
          if (g.subject && g.subject !== LOCK_NAME) ctx.groupNames.set(g.id, g.subject);
        }
        log('📚 Gruppi monitorati: ' + Object.keys(groups).length);
      });
    }

    if (connection === 'close') {
      const code =
        lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
          ? lastDisconnect.error.output.statusCode
          : undefined;
      if (code === DisconnectReason.loggedOut) {
        // Sessione scaduta: niente riconnessione, si cancella la sessione e si esce (il pannello riavvia per un nuovo pairing)
        log('❌ Logged Out (401) - Sessione scaduta - rifai pairing');
        try {
          fs.rmSync(paths.SESSION_DIR, { recursive: true, force: true });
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
    onParticipants(ev).catch((e) => log('⚠️ participants.update: ' + errText(e)));
  });

  s.ev.on('groups.update', (updates) => {
    onGroupsUpdate(updates).catch((e) => log('⚠️ groups.update: ' + errText(e)));
  });

  s.ev.on('groups.upsert', (groups) => {
    for (const g of groups || []) {
      if (g.id && g.subject && g.subject !== LOCK_NAME) ctx.groupNames.set(g.id, g.subject);
    }
  });

  s.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      try {
        await onMessage(m);
      } catch (e) {
        log('⚠️ messages.upsert: ' + errText(e));
      }
    }
  });
}

process.on('unhandledRejection', (e) => log('⚠️ Promessa non gestita: ' + errText(e)));
process.on('uncaughtException', (e) => log('⚠️ Eccezione non gestita: ' + errText(e)));

log('🛡️ Epclise Anti-Nuke in avvio per +' + config.botNumber + '...');
start().catch((e) => {
  log('⚠️ Avvio fallito: ' + errText(e));
  scheduleStart();
});
