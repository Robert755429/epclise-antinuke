'use strict';
/**
 * Gestione dei processi bot (uno per account): start, stop, log, crash e auto-restart.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { accounts, accountDir, ensureOwner } = require('./accounts');

const MAX_LOGS = 500;
const bots = new Map();

function getBot(n) {
  if (!bots.has(n)) {
    bots.set(n, {
      number: n,
      proc: null,
      status: 'offline', // online | offline | crashed
      lastCrash: null,   // { time, reason }
      manualStop: false,
      restartTimer: null,
      waConnected: false,
      lastFlood: null,   // { time, text }
      recentLines: [],
      logs: []
    });
  }
  return bots.get(n);
}

function stamp() {
  return new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' });
}

function addLog(b, line) {
  b.logs.push('[' + stamp() + '] ' + line);
  if (b.logs.length > MAX_LOGS) b.logs = b.logs.slice(b.logs.length - MAX_LOGS);
}

function crashReason(code, text) {
  if (/Logged ?Out|\b401\b/i.test(text)) return 'Sessione scaduta - rifai pairing';
  if (/ECONNRESET|Connection Closed/i.test(text)) return 'Connessione chiusa';
  if (/Cannot find module/i.test(text)) return 'Manca file';
  if (/EADDRINUSE/i.test(text)) return 'Porta in uso';
  return 'Crash codice ' + code;
}

function handleLine(b, line, isErr) {
  if (!line.trim()) return;
  addLog(b, isErr ? '[ERR] ' + line : line);
  b.recentLines.push(line);
  if (b.recentLines.length > 60) b.recentLines.shift();
  if (/Epclise Anti-nuke  collegato tutto sotto controllo|CONNESSO a WhatsApp/.test(line)) b.waConnected = true;
  if (/Riconnessione|CODICE PAIRING|Logged Out/.test(line)) b.waConnected = false;
  if (/\[FLOOD\]/.test(line)) b.lastFlood = { time: stamp(), text: line.replace('[FLOOD] ', '') };
}

function pipeStream(b, stream, isErr) {
  let buf = '';
  stream.on('data', (d) => {
    buf += d.toString();
    const parts = buf.split(/\r?\n/);
    buf = parts.pop();
    parts.forEach((l) => handleLine(b, l, isErr));
  });
  stream.on('end', () => {
    if (buf) handleLine(b, buf, isErr);
    buf = '';
  });
}

function scheduleRestart(b) {
  b.restartTimer = setTimeout(() => {
    b.restartTimer = null;
    startBot(b);
  }, 5000);
}

function handleExit(b, child, code, signal) {
  if (b.proc !== child) return;
  b.proc = null;
  b.waConnected = false;
  addLog(b, '[PANEL] Bot chiuso con codice ' + code + (signal ? ' (segnale ' + signal + ')' : ''));
  if (b.manualStop) {
    b.status = 'offline';
    b.manualStop = false;
    return;
  }
  if (code === 0) {
    b.status = 'offline';
    return;
  }
  const reason = crashReason(code === null ? signal : code, b.recentLines.join('\n'));
  b.lastCrash = { time: stamp(), reason: reason };
  b.status = 'crashed';
  addLog(b, '[CRASH] ' + reason + ' - riavvio tra 5 secondi');
  scheduleRestart(b);
}

function startBot(b) {
  if (b.proc) return false;
  const acc = accounts[b.number];
  if (!acc) return false;
  b.manualStop = false;
  if (b.restartTimer) {
    clearTimeout(b.restartTimer);
    b.restartTimer = null;
  }
  b.recentLines = [];
  b.waConnected = false;
  addLog(b, '[PANEL] Avvio del bot +' + b.number + '...');

  let child;
  try {
    child = spawn('node', ['bots/antinuke/index.js'], {
      cwd: path.join(__dirname, '..'),
      env: Object.assign({}, process.env, {
        BOT_NUMBER: b.number,
        OWNER_NUMBERS: (acc.owners || []).join(','),
        DATA_DIR: accountDir(b.number)
      }),
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (e) {
    addLog(b, '[CRASH] Avvio fallito: ' + e.message);
    b.lastCrash = { time: stamp(), reason: 'Crash codice avvio' };
    b.status = 'crashed';
    scheduleRestart(b);
    return false;
  }
  b.proc = child;
  b.status = 'online';
  pipeStream(b, child.stdout, false);
  pipeStream(b, child.stderr, true);
  child.on('error', (err) => {
    addLog(b, '[ERR] Errore avvio processo: ' + err.message);
    handleExit(b, child, 1, null);
  });
  child.on('close', (code, signal) => handleExit(b, child, code, signal));
  return true;
}

function stopBot(b) {
  return new Promise((resolve) => {
    if (b.restartTimer) {
      clearTimeout(b.restartTimer);
      b.restartTimer = null;
    }
    if (!b.proc) {
      b.status = 'offline';
      resolve();
      return;
    }
    b.manualStop = true;
    const p = b.proc;
    const killTimer = setTimeout(() => {
      try {
        p.kill('SIGKILL');
      } catch (e) {
        /* ignora */
      }
    }, 3000);
    p.once('close', () => {
      clearTimeout(killTimer);
      resolve();
    });
    try {
      p.kill('SIGTERM');
    } catch (e) {
      clearTimeout(killTimer);
      resolve();
    }
  });
}

async function restartBot(b) {
  await stopBot(b);
  startBot(b);
}

function pendingCount(n) {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(accountDir(n), 'pending.json'), 'utf8'));
    return Array.isArray(d) ? d.length : 0;
  } catch (e) {
    return 0;
  }
}

// Avvia i bot di tutti gli account esistenti (auto-start)
function startAll() {
  for (const n of Object.keys(accounts)) {
    ensureOwner(n);
    const b = getBot(n);
    addLog(b, '[PANEL] Server avviato');
    startBot(b);
  }
}

function stopAllNow() {
  for (const b of bots.values()) {
    b.manualStop = true;
    if (b.restartTimer) clearTimeout(b.restartTimer);
    if (b.proc) {
      try {
        b.proc.kill('SIGTERM');
      } catch (e) {
        /* ignora */
      }
    }
  }
}

module.exports = { getBot, addLog, startBot, stopBot, restartBot, pendingCount, startAll, stopAllNow };
