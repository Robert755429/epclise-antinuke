'use strict';
/**
 * Account: numero + password. Il numero e' anche il numero del bot.
 * Gli owner sono per-account e NON stanno nel codice.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_ROOT = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const ACCOUNTS_DIR = path.join(DATA_ROOT, 'accounts');
const ACCOUNTS_FILE = path.join(DATA_ROOT, 'accounts.json');
const MAX_OWNERS = 5;

// Se impostata, solo questi numeri possono registrarsi
const ALLOWED = String(process.env.ALLOWED_NUMBERS || '')
  .split(',')
  .map((x) => x.replace(/\D/g, ''))
  .filter(Boolean);

fs.mkdirSync(ACCOUNTS_DIR, { recursive: true });

let accounts = {};
try {
  accounts = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8')) || {};
} catch (e) {
  accounts = {};
}

function saveAccounts() {
  fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2));
}

function accountDir(n) {
  const d = path.join(ACCOUNTS_DIR, n);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

// Numero valido: 8-15 cifre, prefisso internazionale, senza +
function normNumber(raw) {
  let n = String(raw || '').replace(/\D/g, '');
  if (n.startsWith('00')) n = n.slice(2);
  return n.length >= 8 && n.length <= 15 ? n : '';
}

function hashPass(pass) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pass, salt, 64).toString('hex');
}

function checkPass(pass, stored) {
  const [salt, h] = String(stored).split(':');
  if (!salt || !h) return false;
  const test = crypto.scryptSync(pass, salt, 64);
  const real = Buffer.from(h, 'hex');
  return real.length === test.length && crypto.timingSafeEqual(real, test);
}

// Se il numero non e' tra gli owner dell'account lo aggiunge. Ritorna true se l'ha aggiunto.
function ensureOwner(n) {
  const acc = accounts[n];
  if (!acc) return false;
  if (!Array.isArray(acc.owners)) acc.owners = [];
  if (acc.owners.includes(n)) return false;
  acc.owners.unshift(n);
  saveAccounts();
  return true;
}

function createAccount(n, pass) {
  accounts[n] = { hash: hashPass(pass), owners: [n], created: new Date().toISOString() };
  saveAccounts();
}

function addOwner(n, raw) {
  const o = normNumber(raw);
  const acc = accounts[n];
  if (!o) return { ok: false, message: 'Numero non valido (prefisso internazionale, senza +).' };
  if (acc.owners.includes(o)) return { ok: false, message: 'Gia\' presente tra gli owner.' };
  if (acc.owners.length >= MAX_OWNERS) return { ok: false, message: 'Massimo ' + MAX_OWNERS + ' owner.' };
  acc.owners.push(o);
  saveAccounts();
  return { ok: true, message: 'Owner aggiunto: +' + o, number: o };
}

function removeOwner(n, raw) {
  const o = normNumber(raw);
  const acc = accounts[n];
  if (o === n) return { ok: false, message: 'Non puoi rimuovere il tuo numero.' };
  acc.owners = acc.owners.filter((x) => x !== o);
  saveAccounts();
  return { ok: true, message: 'Owner rimosso.', number: o };
}

module.exports = {
  DATA_ROOT, ALLOWED, accounts, saveAccounts, accountDir, normNumber,
  checkPass, ensureOwner, createAccount, addOwner, removeOwner
};
