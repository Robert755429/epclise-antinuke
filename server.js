'use strict';
/**
 * Epclise KataBump - pannello web + avvio del bot WhatsApp
 */
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PORT = process.env.PORT || 3000;
const PANEL_PASS = process.env.PANEL_PASS || '';
const PENDING_FILE = path.join(__dirname, 'pending.json');
const BLACKLIST_FILE = path.join(__dirname, 'blacklist.json');
const MAX_LOGS = 500;

// Crea i file dati se mancano
for (const f of [PENDING_FILE, BLACKLIST_FILE]) {
  if (!fs.existsSync(f)) fs.writeFileSync(f, '[]');
}

// ---------- Log ----------
let logs = [];

function stamp() {
  return new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' });
}

function addLog(line) {
  logs.push('[' + stamp() + '] ' + line);
  if (logs.length > MAX_LOGS) logs = logs.slice(logs.length - MAX_LOGS);
}

// ---------- Stato del bot ----------
let botProc = null;
let status = 'offline'; // online | offline | crashed
let lastCrash = null;   // { time, reason }
let manualStop = false;
let restartTimer = null;
let waConnected = false;
let lastFlood = null;   // { time, text }
let recentLines = [];   // ultime righe del processo, per capire il motivo del crash

function crashReason(code, text) {
  if (/Logged ?Out|\b401\b/i.test(text)) return 'Sessione scaduta - rifai pairing';
  if (/ECONNRESET|Connection Closed/i.test(text)) return 'Connessione chiusa';
  if (/Cannot find module/i.test(text)) return 'Manca file';
  if (/EADDRINUSE/i.test(text)) return 'Porta in uso';
  return 'Crash codice ' + code;
}

function handleLine(line, isErr) {
  if (!line.trim()) return;
  addLog(isErr ? '[ERR] ' + line : line);
  recentLines.push(line);
  if (recentLines.length > 60) recentLines.shift();
  if (/CONNESSO a WhatsApp/.test(line)) waConnected = true;
  if (/Riconnessione|CODICE PAIRING/.test(line)) waConnected = false;
  if (/\[FLOOD\]/.test(line)) lastFlood = { time: stamp(), text: line.replace('[FLOOD] ', '') };
}

function pipeStream(stream, isErr) {
  let buf = '';
  stream.on('data', (d) => {
    buf += d.toString();
    const parts = buf.split(/\r?\n/);
    buf = parts.pop();
    parts.forEach((l) => handleLine(l, isErr));
  });
  stream.on('end', () => {
    if (buf) handleLine(buf, isErr);
    buf = '';
  });
}

function handleExit(child, code, signal) {
  if (botProc !== child) return; // gia' gestito
  botProc = null;
  waConnected = false;
  addLog('[PANEL] Bot chiuso con codice ' + code + (signal ? ' (segnale ' + signal + ')' : ''));

  if (manualStop) {
    status = 'offline';
    manualStop = false;
    return;
  }
  if (code === 0) {
    status = 'offline';
    return;
  }
  const reason = crashReason(code === null ? signal : code, recentLines.join('\n'));
  lastCrash = { time: stamp(), reason: reason };
  status = 'crashed';
  addLog('[CRASH] ' + reason + ' - riavvio tra 5 secondi');
  restartTimer = setTimeout(() => {
    restartTimer = null;
    startBot();
  }, 5000);
}

function startBot() {
  if (botProc) return false;
  manualStop = false;
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
  recentLines = [];
  waConnected = false;
  addLog('[PANEL] Avvio del bot...');

  let child;
  try {
    child = spawn('node', ['bots/antinuke/index.js'], {
      cwd: __dirname,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (e) {
    addLog('[CRASH] Avvio fallito: ' + e.message);
    lastCrash = { time: stamp(), reason: 'Crash codice avvio' };
    status = 'crashed';
    restartTimer = setTimeout(() => {
      restartTimer = null;
      startBot();
    }, 5000);
    return false;
  }

  botProc = child;
  status = 'online';
  pipeStream(child.stdout, false);
  pipeStream(child.stderr, true);
  child.on('error', (err) => {
    addLog('[ERR] Errore avvio processo: ' + err.message);
    handleExit(child, 1, null);
  });
  child.on('close', (code, signal) => handleExit(child, code, signal));
  return true;
}

function stopBot() {
  return new Promise((resolve) => {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (!botProc) {
      status = 'offline';
      resolve();
      return;
    }
    manualStop = true;
    const p = botProc;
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

function pendingCount() {
  try {
    const d = JSON.parse(fs.readFileSync(PENDING_FILE, 'utf8'));
    return Array.isArray(d) ? d.length : 0;
  } catch (e) {
    return 0;
  }
}

// ---------- Sicurezza ----------
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function passOk(req) {
  return !!PANEL_PASS && safeEqual(req.query.pass === undefined ? '' : req.query.pass, PANEL_PASS);
}

function auth(req, res, next) {
  if (passOk(req)) return next();
  res.status(401).type('text/plain').send('Non autorizzato');
}

// ---------- Pagine ----------
const STYLE = `
:root{--bg:#070b09;--card:#0e1612;--line:#1c3a2a;--neon:#00ff88;--text:#d9fbe9;--dim:#7fa893;--red:#ff4d5e;--amber:#ffb020;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(1200px 600px at 50% -200px,#0f2a1d,var(--bg));color:var(--text);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;min-height:100vh}
.wrap{max-width:760px;margin:0 auto;padding:18px 14px 40px}
h1{margin:6px 0 2px;font-size:28px;color:var(--neon);text-shadow:0 0 18px rgba(0,255,136,.45);letter-spacing:.5px}
.sub{color:var(--dim);margin:0 0 18px;font-size:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.card .k{font-size:12px;color:var(--dim);text-transform:uppercase;letter-spacing:1px}
.card .v{font-size:26px;font-weight:800;margin-top:4px;word-break:break-word}
.card .s{font-size:12px;color:var(--dim);margin-top:4px;word-break:break-word}
.on{color:var(--neon);text-shadow:0 0 12px rgba(0,255,136,.5)}.off{color:var(--dim)}.bad{color:var(--red)}
.crash{background:#2a0c10;border:1px solid var(--red);color:#ffd5da;border-radius:14px;padding:14px 16px;margin-bottom:14px;display:none}
.crash b{color:var(--red);letter-spacing:1px}
.btns{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px}
button{font:inherit;font-weight:800;font-size:18px;letter-spacing:1px;padding:20px 10px;border-radius:14px;border:2px solid;cursor:pointer;background:var(--card);color:var(--text);transition:transform .08s,box-shadow .15s}
button:active{transform:scale(.97)}button:disabled{opacity:.5}
.b-start{border-color:var(--neon);color:var(--neon);box-shadow:0 0 16px rgba(0,255,136,.18)}
.b-stop{border-color:var(--red);color:var(--red)}
.b-restart{border-color:var(--amber);color:var(--amber)}
.b-clear{border-color:#4a6a58;color:var(--dim)}
.console{background:#000;color:#39ff88;border:1px solid var(--line);border-radius:14px;padding:12px;height:340px;overflow:auto;font:12.5px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word}
.console.err{color:#ff5d6c;border-color:var(--red)}
.lbl{margin:16px 0 8px;font-size:13px;color:var(--dim);text-transform:uppercase;letter-spacing:1px}
form{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin-top:20px}
input{width:100%;font:inherit;font-size:18px;padding:16px;border-radius:12px;border:1px solid var(--line);background:#000;color:var(--neon);margin:10px 0 14px}
.msg{color:var(--red);margin:8px 0 0;font-size:14px}
`;

function loginPage(message) {
  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Epclise KataBump</title><style>${STYLE}</style></head>
<body><div class="wrap">
<h1>Epclise KataBump</h1><p class="sub">Pannello di controllo</p>
<form method="GET" action="/">
<label for="pass">Password</label>
<input id="pass" name="pass" type="password" autocomplete="current-password" required>
<button class="b-start" type="submit" style="width:100%">ENTRA</button>
${message ? '<p class="msg">' + message + '</p>' : ''}
</form></div></body></html>`;
}

function panelPage(pass) {
  const passJs = JSON.stringify(pass).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Epclise KataBump</title><style>${STYLE}</style></head>
<body><div class="wrap">
<h1>Epclise KataBump</h1><p class="sub">Epclise Anti-Nuke Panel</p>

<div class="grid">
  <div class="card"><div class="k">Stato bot</div><div class="v off" id="state">...</div><div class="s" id="wa"></div></div>
  <div class="card"><div class="k">Pending</div><div class="v" id="pending">0</div><div class="s">promote in attesa</div></div>
  <div class="card"><div class="k">Flood</div><div class="v on" id="floodv">OK</div><div class="s" id="floods">Nessun flood rilevato</div></div>
</div>

<div class="crash" id="crash"><b>ULTIMO CRASH</b><div id="crashtxt" style="margin-top:6px"></div></div>

<div class="btns">
  <button class="b-start" onclick="act('start')">START</button>
  <button class="b-stop" onclick="act('stop')">STOP</button>
  <button class="b-restart" onclick="act('restart')">RESTART</button>
  <button class="b-clear" onclick="act('clear')">PULISCI LOG</button>
</div>

<div class="lbl">Console live</div>
<div class="console" id="console">Caricamento...</div>
</div>

<script>
var PASS = ${passJs};
var q = '?pass=' + encodeURIComponent(PASS);
function $(id){ return document.getElementById(id); }

function refreshStatus(){
  fetch('/status' + q).then(function(r){ return r.json(); }).then(function(s){
    var st = $('state');
    if (s.state === 'online'){ st.textContent = 'ONLINE'; st.className = 'v on'; }
    else if (s.state === 'crashed'){ st.textContent = 'CRASHATO'; st.className = 'v bad'; }
    else { st.textContent = 'OFFLINE'; st.className = 'v off'; }
    $('wa').textContent = s.state === 'online' ? (s.waConnected ? 'WhatsApp connesso' : 'In attesa di connessione / pairing') : '';
    $('pending').textContent = s.pending;
    if (s.flood){ $('floodv').textContent = 'FLOOD'; $('floodv').className = 'v bad'; $('floods').textContent = s.flood.time + ' - ' + s.flood.text; }
    else { $('floodv').textContent = 'OK'; $('floodv').className = 'v on'; $('floods').textContent = 'Nessun flood rilevato'; }
    if (s.lastCrash){ $('crash').style.display = 'block'; $('crashtxt').textContent = s.lastCrash.time + ' - ' + s.lastCrash.reason; }
    else { $('crash').style.display = 'none'; }
  }).catch(function(){});
}

function refreshLogs(){
  fetch('/logs' + q).then(function(r){ return r.text(); }).then(function(t){
    var c = $('console');
    var nearBottom = c.scrollHeight - c.scrollTop - c.clientHeight < 80;
    c.textContent = t || 'Nessun log.';
    c.className = 'console' + (/Error|CRASH/.test(t) ? ' err' : '');
    if (nearBottom) c.scrollTop = c.scrollHeight;
  }).catch(function(){});
}

function act(name){
  if (name === 'stop' && !confirm('Fermare il bot?')) return;
  var btns = document.querySelectorAll('button');
  btns.forEach(function(b){ b.disabled = true; });
  fetch('/api/' + name + q, { method: 'POST' }).catch(function(){}).then(function(){
    btns.forEach(function(b){ b.disabled = false; });
    refreshStatus(); refreshLogs();
  });
}

refreshStatus(); refreshLogs();
setTimeout(function(){ var c = $('console'); c.scrollTop = c.scrollHeight; }, 400);
setInterval(refreshStatus, 2000);
setInterval(refreshLogs, 2000);
</script>
</body></html>`;
}

// ---------- Server ----------
const app = express();
app.disable('x-powered-by');

// Per UptimeRobot / health check di Render
app.get('/ping', (req, res) => res.type('text/plain').send('pong'));

app.get('/', (req, res) => {
  if (req.query.pass === undefined) return res.send(loginPage(''));
  if (!PANEL_PASS) return res.status(503).send(loginPage('PANEL_PASS non impostata sul server.'));
  if (!passOk(req)) return res.status(401).send(loginPage('Password errata.'));
  res.send(panelPage(String(req.query.pass)));
});

app.get('/logs', auth, (req, res) => {
  res.type('text/plain; charset=utf-8').send(logs.join('\n'));
});

app.get('/status', auth, (req, res) => {
  res.json({
    state: status,
    waConnected: waConnected,
    lastCrash: lastCrash,
    pending: pendingCount(),
    flood: lastFlood
  });
});

app.post('/api/:action', auth, async (req, res) => {
  const action = req.params.action;
  try {
    if (action === 'start') {
      addLog('[PANEL] Comando START');
      startBot();
    } else if (action === 'stop') {
      addLog('[PANEL] Comando STOP');
      await stopBot();
    } else if (action === 'restart') {
      addLog('[PANEL] Comando RESTART');
      await stopBot();
      startBot();
    } else if (action === 'clear') {
      logs = [];
      addLog('[PANEL] Log puliti');
    } else {
      return res.status(404).json({ ok: false });
    }
    res.json({ ok: true });
  } catch (e) {
    addLog('[ERR] ' + e.message);
    res.status(500).json({ ok: false });
  }
});

const server = app.listen(PORT, () => {
  addLog('[PANEL] Pannello in ascolto sulla porta ' + PORT);
  if (!PANEL_PASS) addLog('[PANEL] ATTENZIONE: PANEL_PASS non impostata, il pannello resta bloccato');
  console.log('Epclise KataBump in ascolto sulla porta ' + PORT);
  startBot(); // auto-start all'avvio del server
});

function shutdown() {
  manualStop = true;
  if (restartTimer) clearTimeout(restartTimer);
  if (botProc) {
    try {
      botProc.kill('SIGTERM');
    } catch (e) {
      /* ignora */
    }
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
