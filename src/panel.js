'use strict';
/**
 * Pannello: pagina principale, /logs, /status e azioni (start/stop/restart/owner).
 */
const express = require('express');
const accounts = require('./accounts');
const session = require('./session');
const manager = require('./botManager');
const pages = require('./pages');

const router = express.Router();

router.get('/', (req, res) => {
  const n = session.getSession(req);
  if (n) return res.send(pages.panelPage(n));
  res.send(pages.loginPage(String(req.query.e || ''))); // 200 anche senza login (health check Render)
});

router.get('/terms', (req, res) => {
  res.send(pages.termsPage());
});

router.get('/cookies', (req, res) => {
  res.send(pages.cookiesPage());
});

router.get('/logs', session.auth, (req, res) => {
  res.type('text/plain; charset=utf-8').send(manager.getBot(req.account).logs.join('\n'));
});

router.get('/status', session.auth, (req, res) => {
  const b = manager.getBot(req.account);
  res.json({
    number: req.account,
    state: b.status,
    waConnected: b.waConnected,
    lastCrash: b.lastCrash,
    pending: manager.pendingCount(req.account),
    flood: b.lastFlood,
    owners: accounts.accounts[req.account].owners || []
  });
});

router.post('/api/:action', session.auth, async (req, res) => {
  const n = req.account;
  const b = manager.getBot(n);
  try {
    switch (req.params.action) {
      case 'start':
        manager.addLog(b, '[PANEL] Comando START');
        manager.startBot(b);
        break;
      case 'stop':
        manager.addLog(b, '[PANEL] Comando STOP');
        await manager.stopBot(b);
        break;
      case 'restart':
        manager.addLog(b, '[PANEL] Comando RESTART');
        await manager.restartBot(b);
        break;
      case 'clear':
        b.logs = [];
        manager.addLog(b, '[PANEL] Log puliti');
        break;
      case 'owner-add': {
        const r = accounts.addOwner(n, req.body.number);
        if (r.ok) {
          manager.addLog(b, '[PANEL] Owner aggiunto: +' + r.number);
          if (b.proc) await manager.restartBot(b); // il bot rilegge gli owner all'avvio
        }
        return res.json(r);
      }
      case 'owner-remove': {
        const r = accounts.removeOwner(n, req.body.number);
        if (r.ok) {
          manager.addLog(b, '[PANEL] Owner rimosso: +' + r.number);
          if (b.proc) await manager.restartBot(b);
        }
        return res.json(r);
      }
      default:
        return res.status(404).json({ ok: false });
    }
    res.json({ ok: true });
  } catch (e) {
    manager.addLog(b, '[ERR] ' + e.message);
    res.status(500).json({ ok: false });
  }
});

module.exports = router;
