'use strict';
/**
 * Pagine HTML: login/registrazione e pannello (stile KataBump, dark, verde neon).
 */
const STYLE = `
:root{--bg:#070b09;--card:#0e1612;--line:#1c3a2a;--neon:#00ff88;--text:#d9fbe9;--dim:#7fa893;--red:#ff4d5e;--amber:#ffb020;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(1200px 600px at 50% -200px,#0f2a1d,var(--bg));color:var(--text);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;min-height:100vh}
.wrap{max-width:760px;margin:0 auto;padding:18px 14px 40px}
h1{margin:6px 0 2px;font-size:28px;color:var(--neon);text-shadow:0 0 18px rgba(0,255,136,.45);letter-spacing:.5px}
.sub{color:var(--dim);margin:0 0 18px;font-size:14px}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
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
.b-small{padding:10px 14px;font-size:14px;border-radius:10px}
.console{background:#000;color:#39ff88;border:1px solid var(--line);border-radius:14px;padding:12px;height:340px;overflow:auto;font:12.5px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word}
.console.err{color:#ff5d6c;border-color:var(--red)}
.lbl{margin:16px 0 8px;font-size:13px;color:var(--dim);text-transform:uppercase;letter-spacing:1px}
form.box{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin-top:20px}
label{font-size:13px;color:var(--dim)}
input{width:100%;font:inherit;font-size:18px;padding:16px;border-radius:12px;border:1px solid var(--line);background:#000;color:var(--neon);margin:8px 0 14px}
.msg{color:var(--red);margin:0 0 12px;font-size:14px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.owner{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line);font-size:15px}
.owner:last-child{border-bottom:0}
.row{display:flex;gap:8px;margin-top:10px}.row input{margin:0;font-size:16px;padding:12px}
`;

const MESSAGES = {
  campi: 'Inserisci numero e password.',
  numero: 'Numero non valido: usa il prefisso internazionale, senza + (es. 393331234567).',
  pass: 'La password deve avere almeno 6 caratteri.',
  errati: 'Numero o password errati.',
  esiste: 'Questo numero e\' gia\' registrato: usa ACCEDI.',
  nonreg: 'Numero non registrato: usa REGISTRATI.',
  vietato: 'Registrazione non consentita per questo numero.',
  troppi: 'Troppi tentativi. Riprova tra qualche minuto.'
};

function loginPage(code) {
  const msg = MESSAGES[code] ? '<p class="msg">' + MESSAGES[code] + '</p>' : '';
  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Epclise KataBump</title><style>${STYLE}</style></head>
<body><div class="wrap">
<h1>Epclise KataBump</h1><p class="sub">Accedi o registrati con il tuo numero WhatsApp</p>
<form class="box" method="POST" action="/login">
${msg}
<label for="number">Numero WhatsApp (con prefisso, senza +)</label>
<input id="number" name="number" type="tel" inputmode="numeric" placeholder="393331234567" autocomplete="username" required>
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required>
<div class="two">
  <button class="b-start" type="submit" formaction="/login">ACCEDI</button>
  <button class="b-restart" type="submit" formaction="/signup">REGISTRATI</button>
</div>
</form></div></body></html>`;
}

function panelPage(number) {
  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Epclise KataBump</title><style>${STYLE}</style></head>
<body><div class="wrap">
<div class="top">
  <div><h1>Epclise KataBump</h1><p class="sub">Bot: +${number}</p></div>
  <form method="POST" action="/logout"><button class="b-clear b-small" type="submit">ESCI</button></form>
</div>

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

<div class="card" style="margin-bottom:14px">
  <div class="k">Owner (ricevono gli avvisi e usano i comandi)</div>
  <div id="owners"></div>
  <div class="row"><input id="newowner" type="tel" inputmode="numeric" placeholder="Aggiungi owner: 393331234567"><button class="b-start b-small" onclick="addOwner()">AGGIUNGI</button></div>
  <div class="s" id="ownermsg"></div>
</div>

<div class="lbl">Console live</div>
<div class="console" id="console">Caricamento...</div>
</div>

<script>
function $(id){ return document.getElementById(id); }

function refreshStatus(){
  fetch('/status').then(function(r){ if (r.status === 401) { location.reload(); return null; } return r.json(); }).then(function(s){
    if (!s) return;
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
    renderOwners(s.owners, s.number);
  }).catch(function(){});
}

var lastOwners = '';
function renderOwners(list, me){
  var key = list.join(',');
  if (key === lastOwners) return;
  lastOwners = key;
  var box = $('owners');
  box.textContent = '';
  list.forEach(function(n){
    var row = document.createElement('div'); row.className = 'owner';
    var t = document.createElement('span'); t.textContent = '+' + n + (n === me ? '  (tu / bot)' : '');
    row.appendChild(t);
    if (n !== me){
      var b = document.createElement('button'); b.className = 'b-stop b-small'; b.textContent = 'RIMUOVI';
      b.onclick = function(){ post('owner-remove', { number: n }, true); };
      row.appendChild(b);
    }
    box.appendChild(row);
  });
}

function refreshLogs(){
  fetch('/logs').then(function(r){ return r.text(); }).then(function(t){
    var c = $('console');
    var nearBottom = c.scrollHeight - c.scrollTop - c.clientHeight < 80;
    c.textContent = t || 'Nessun log.';
    c.className = 'console' + (/Error|CRASH/.test(t) ? ' err' : '');
    if (nearBottom) c.scrollTop = c.scrollHeight;
  }).catch(function(){});
}

function post(name, body, showMsg){
  return fetch('/api/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
    .then(function(r){ return r.json(); })
    .then(function(j){ if (showMsg){ $('ownermsg').textContent = j.message || ''; } refreshStatus(); refreshLogs(); return j; })
    .catch(function(){});
}

function act(name){
  if (name === 'stop' && !confirm('Fermare il bot?')) return;
  var btns = document.querySelectorAll('.btns button');
  btns.forEach(function(b){ b.disabled = true; });
  post(name).then(function(){ btns.forEach(function(b){ b.disabled = false; }); });
}

function addOwner(){
  var v = $('newowner').value;
  post('owner-add', { number: v }, true).then(function(j){ if (j && j.ok) $('newowner').value = ''; });
}

refreshStatus(); refreshLogs();
setTimeout(function(){ var c = $('console'); c.scrollTop = c.scrollHeight; }, 400);
setInterval(refreshStatus, 2000);
setInterval(refreshLogs, 2000);
</script>
</body></html>`;
}

module.exports = { loginPage, panelPage };
