'use strict';
/**
 * Contesto condiviso: configurazione, percorsi dati, log, utility e stato (socket, nomi gruppi).
 * Numero del bot e owner arrivano dal pannello (account che ha fatto login), non dal codice.
 */
const fs = require('fs');
const path = require('path');
const baseConfig = require('../../config');

const BOT_NUMBER = String(process.env.BOT_NUMBER || '').replace(/\D/g, '');
if (!BOT_NUMBER) {
  console.log('❌ BOT_NUMBER mancante: avvia il bot dal pannello web');
  process.exit(1);
}

const OWNER_NUMBERS = Array.from(
  new Set(
    [BOT_NUMBER].concat(
      String(process.env.OWNER_NUMBERS || '')
        .split(',')
        .map((x) => x.replace(/\D/g, ''))
        .filter(Boolean)
    )
  )
);

const config = Object.assign({}, baseConfig, {
  botNumber: BOT_NUMBER,
  ownerNumbers: OWNER_NUMBERS,
  ownerLids: baseConfig.ownerLids || []
});

// Ogni account ha la sua cartella dati (sessione, blacklist, pending)
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data', 'accounts', BOT_NUMBER);
fs.mkdirSync(DATA_DIR, { recursive: true });
const paths = {
  DATA_DIR: DATA_DIR,
  SESSION_DIR: path.join(DATA_DIR, 'session'),
  BLACKLIST_FILE: path.join(DATA_DIR, 'blacklist.json'),
  PENDING_FILE: path.join(DATA_DIR, 'pending.json')
};

const LOCK_NAME = '🔒 BLOCCATO ANTI-NUKE';
const GUARD_MS = 5000; // evita di ripetere la stessa punizione piu' volte di fila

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

// Stato condiviso tra i moduli
const ctx = {
  sock: null,
  groupNames: new Map(),
  botIds: new Set([BOT_NUMBER]),
  ownerLidSet: new Set(config.ownerLids.map(num).filter(Boolean))
};

module.exports = { config, paths, ctx, log, num, loadJson, saveJson, LOCK_NAME, GUARD_MS };
