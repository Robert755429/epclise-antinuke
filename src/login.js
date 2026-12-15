'use strict';
/**
 * Login / registrazione / logout (solo numero + password).
 * Il numero diventa il numero del bot e viene aggiunto agli owner dell'account.
 */
const express = require('express');
const accounts = require('./accounts');
const session = require('./session');
const manager = require('./botManager');

const router = express.Router();

// Controllo in tempo reale (usato dal form login): dice se un numero e' gia' registrato.
// Non espone altro che un booleano; ha un suo limite di tentativi separato da quello
// di login/registrazione, per non far auto-bloccare chi ricontrolla piu' numeri.
router.get('/api/check-number', (req, res) => {
  const ip = req.ip;
  if (session.tooManyChecks(ip)) return res.json({ ok: false, error: 'troppi' });
  const n = accounts.normNumber(req.query.number);
  if (!n) return res.json({ ok: true, valid: false });
  session.checkAttempt(ip);
  res.json({ ok: true, valid: true, exists: !!accounts.accounts[n] });
});

function openSession(req, res, n, remember) {
  accounts.ensureOwner(n);
  const durationMs = remember ? session.SESSION_REMEMBER_MS : session.SESSION_SHORT_MS;
  const maxAgeSec = remember ? Math.floor(session.SESSION_REMEMBER_MS / 1000) : null;
  session.setCookie(req, res, session.makeToken(n, durationMs), maxAgeSec);
  res.redirect('/');
}

router.post('/signup', (req, res) => {
  const ip = req.ip;
  if (session.tooManyAttempts(ip)) return res.redirect('/?e=troppi');
  const n = accounts.normNumber(req.body.number);
  const pass = String(req.body.password || '');
  const remember = req.body.remember === '1' || req.body.remember === 'on';
  const terms = req.body.terms === '1' || req.body.terms === 'on';
  if (!req.body.number || !pass) return res.redirect('/?e=campi');
  if (!terms) return res.redirect('/?e=termini');
  if (!n) return res.redirect('/?e=numero');
  if (pass.length < 6) return res.redirect('/?e=pass');
  if (accounts.ALLOWED.length && !accounts.ALLOWED.includes(n)) {
    session.failAttempt(ip);
    return res.redirect('/?e=vietato');
  }
  if (accounts.accounts[n]) return res.redirect('/?e=esiste');

  accounts.createAccount(n, pass);
  const b = manager.getBot(n);
  manager.addLog(b, '[PANEL] Account creato per +' + n);
  manager.startBot(b); // parte subito: il pairing code compare nella console
  openSession(req, res, n, remember);
});

router.post('/login', (req, res) => {
  const ip = req.ip;
  if (session.tooManyAttempts(ip)) return res.redirect('/?e=troppi');
  const n = accounts.normNumber(req.body.number);
  const pass = String(req.body.password || '');
  const remember = req.body.remember === '1' || req.body.remember === 'on';
  if (!req.body.number || !pass) return res.redirect('/?e=campi');
  if (!n) return res.redirect('/?e=numero');
  const acc = accounts.accounts[n];
  if (!acc) {
    session.failAttempt(ip);
    return res.redirect('/?e=nonreg');
  }
  if (!accounts.checkPass(pass, acc.hash)) {
    session.failAttempt(ip);
    return res.redirect('/?e=errati');
  }
  const b = manager.getBot(n);
  const added = accounts.ensureOwner(n); // se manca lo aggiunge, solo per questo account
  if (added && b.proc) manager.restartBot(b).catch(() => {});
  openSession(req, res, n, remember);
});

router.post('/logout', (req, res) => {
  session.setCookie(req, res, '', 0);
  res.redirect('/');
});

module.exports = router;
