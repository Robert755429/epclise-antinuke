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

function openSession(req, res, n) {
  accounts.ensureOwner(n);
  session.setCookie(req, res, session.makeToken(n), Math.floor(session.SESSION_MS / 1000));
  res.redirect('/');
}

router.post('/signup', (req, res) => {
  const ip = req.ip;
  if (session.tooManyAttempts(ip)) return res.redirect('/?e=troppi');
  const n = accounts.normNumber(req.body.number);
  const pass = String(req.body.password || '');
  if (!req.body.number || !pass) return res.redirect('/?e=campi');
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
  openSession(req, res, n);
});

router.post('/login', (req, res) => {
  const ip = req.ip;
  if (session.tooManyAttempts(ip)) return res.redirect('/?e=troppi');
  const n = accounts.normNumber(req.body.number);
  const pass = String(req.body.password || '');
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
  openSession(req, res, n);
});

router.post('/logout', (req, res) => {
  session.setCookie(req, res, '', 0);
  res.redirect('/');
});

module.exports = router;
