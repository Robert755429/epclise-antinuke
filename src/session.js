'use strict';
/**
 * Sessione con cookie firmato (HMAC) e limite tentativi di login.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_ROOT, accounts } = require('./accounts');

const SESSION_SHORT_MS = 24 * 3600 * 1000; // 1 giorno senza "Ricordati di me"
const SESSION_REMEMBER_MS = 365 * 24 * 3600 * 1000; // 1 anno con "Ricordati di me"
const SESSION_MS = SESSION_REMEMBER_MS;
const SECRET_FILE = path.join(DATA_ROOT, 'secret.key');

let SECRET = process.env.SESSION_SECRET || '';
if (!SECRET) {
  try {
    SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  } catch (e) {
    SECRET = '';
  }
  if (!SECRET) {
    SECRET = crypto.randomBytes(32).toString('hex');
    try {
      fs.writeFileSync(SECRET_FILE, SECRET);
    } catch (e) {
      /* se non scrivibile, resta valido fino al riavvio */
    }
  }
}

function sign(text) {
  return crypto.createHmac('sha256', SECRET).update(text).digest('hex');
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '')
    .split(';')
    .forEach((part) => {
      const i = part.indexOf('=');
      if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    });
  return out;
}

function makeToken(n, durationMs) {
  const ms = durationMs || SESSION_REMEMBER_MS;
  const exp = Date.now() + ms;
  return n + '.' + exp + '.' + sign(n + '.' + exp);
}

// Ritorna il numero dell'account loggato, oppure null
function getSession(req) {
  const c = parseCookies(req).epc;
  if (!c) return null;
  const [n, exp, sig] = c.split('.');
  if (!n || !exp || !sig || Date.now() > Number(exp)) return null;
  if (!safeEqual(sig, sign(n + '.' + exp))) return null;
  return accounts[n] ? n : null;
}

function setCookie(req, res, value, maxAgeSec) {
  const secure = req.secure ? '; Secure' : '';
  const maxAgePart = maxAgeSec !== null && maxAgeSec !== undefined ? '; Max-Age=' + maxAgeSec : '';
  res.setHeader(
    'Set-Cookie',
    'epc=' + encodeURIComponent(value) + '; Path=/; HttpOnly; SameSite=Lax' + maxAgePart + secure
  );
}

// Limite tentativi: 10 ogni 10 minuti per IP
const attempts = new Map();
function tooManyAttempts(ip) {
  const a = attempts.get(ip);
  return !!a && Date.now() <= a.reset && a.count >= 10;
}
function failAttempt(ip) {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || now > a.reset) attempts.set(ip, { count: 1, reset: now + 10 * 60 * 1000 });
  else a.count++;
}

// Limite separato e piu' largo per il controllo "numero gia' registrato?" mentre si scrive:
// non deve consumare i tentativi di login veri, ma va comunque rallentato per evitare
// che qualcuno lo usi per enumerare numeri in massa.
const checkAttempts = new Map();
function tooManyChecks(ip) {
  const a = checkAttempts.get(ip);
  return !!a && Date.now() <= a.reset && a.count >= 30;
}
function checkAttempt(ip) {
  const now = Date.now();
  const a = checkAttempts.get(ip);
  if (!a || now > a.reset) checkAttempts.set(ip, { count: 1, reset: now + 10 * 60 * 1000 });
  else a.count++;
}

function auth(req, res, next) {
  const n = getSession(req);
  if (!n) return res.status(401).type('text/plain').send('Non autorizzato');
  req.account = n;
  next();
}

module.exports = {
  SESSION_MS, SESSION_SHORT_MS, SESSION_REMEMBER_MS, makeToken, getSession, setCookie,
  tooManyAttempts, failAttempt, tooManyChecks, checkAttempt, auth
};
