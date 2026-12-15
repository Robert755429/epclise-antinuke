'use strict';
/**
 * Epclise KataBump - avvio del server web.
 * Moduli: src/login.js (accesso), src/panel.js (pannello), src/botManager.js (processi bot).
 */
const express = require('express');
const manager = require('./src/botManager');

const PORT = process.env.PORT || 3000;
const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
const path = require('path');
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(express.json({ limit: '10kb' }));
app.use('/css', express.static(path.join(__dirname, 'css')));

// Per UptimeRobot / health check di Render
app.get('/ping', (req, res) => res.type('text/plain').send('pong'));

app.use(require('./src/login'));
app.use(require('./src/panel'));

const server = app.listen(PORT, () => {
  console.log('Epclise KataBump in ascolto sulla porta ' + PORT);
  manager.startAll(); // auto-start dei bot
});

function shutdown() {
  manager.stopAllNow();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
