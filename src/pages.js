'use strict';
/**
 * Pagine HTML: login/registrazione, pannello (stile KataBump, dark, verde neon),
 * Termini e Condizioni, Cookie Policy e link GitHub.
 */
const GITHUB_URL = 'https://github.com/Robert755429';


const GITHUB_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11.03 11.03 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/></svg>`;

const FOOTER_HTML = `
<footer class="ft">
  <div class="ft-links">
    <a href="/terms">Termini e Condizioni d'uso</a>
    <a href="/cookies">Informativa Cookie</a>
  </div>
  <a class="gh-link" href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">${GITHUB_ICON} GitHub @Robert755429</a>
</footer>
<div class="cookie-banner" id="cookie-banner">
  <p>Questo sito utilizza cookie tecnici essenziali per mantenere attiva la sessione ("Ricordati di me") e proteggere l'accesso al pannello. Leggi l'<a href="/cookies">Informativa Cookie</a> e i <a href="/terms">Termini e Condizioni</a>.</p>
  <button type="button" class="b-start b-small" onclick="acceptCookies()">ACCETTA</button>
</div>
<script>
(function(){
  try {
    if (!localStorage.getItem('epc_cookie_ok')) {
      var b = document.getElementById('cookie-banner');
      if (b) b.style.display = 'flex';
    }
  } catch (e) {}
})();
function acceptCookies(){
  try { localStorage.setItem('epc_cookie_ok', '1'); } catch (e) {}
  var b = document.getElementById('cookie-banner');
  if (b) b.style.display = 'none';
}
</script>
`;

const MESSAGES = {
  campi: 'Inserisci numero e password.',
  numero: 'Numero non valido: usa il prefisso internazionale, senza + (es. 393331234567).',
  pass: 'La password deve avere almeno 6 caratteri.',
  termini: 'Devi accettare i Termini e Condizioni d\'uso per registrarti.',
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
<title>Epclise KataBump</title><link rel="stylesheet" href="/css/style.css"></head>
<body><div class="wrap">
<h1>Epclise KataBump</h1><p class="sub">Accedi o registrati con il tuo numero WhatsApp</p>
<form class="box" method="POST" action="/login">
${msg}
<label for="number">Numero WhatsApp (con prefisso, senza +)</label>
<input id="number" name="number" type="tel" inputmode="numeric" placeholder="393331234567" autocomplete="username" required>
<p class="msg" id="numhint" style="display:none"></p>
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required>
<label class="chk-row">
  <input type="checkbox" name="remember" value="1" checked>
  <span>Ricordati di me (resta connesso senza rifare il login)</span>
</label>
<label class="chk-row">
  <input type="checkbox" name="terms" value="1" checked>
  <span>Accetto i <a href="/terms" target="_blank">Termini e Condizioni d'uso</a> e l'<a href="/cookies" target="_blank">Informativa Cookie</a></span>
</label>
<div class="two">
  <button class="b-start" type="submit" formaction="/login" id="btn-login">ACCEDI</button>
  <button class="b-restart" type="submit" formaction="/signup" id="btn-signup">REGISTRATI</button>
</div>
</form></div>${FOOTER_HTML}
<script>
(function(){
  var input = document.getElementById('number');
  var hint = document.getElementById('numhint');
  var btnLogin = document.getElementById('btn-login');
  var btnSignup = document.getElementById('btn-signup');
  var timer = null;
  var lastChecked = '';

  function resetHint(){
    hint.style.display = 'none';
    hint.className = 'msg';
    btnLogin.classList.remove('b-suggested');
    btnSignup.classList.remove('b-suggested');
  }

  function showHint(text, kind){
    hint.textContent = text;
    hint.className = 'msg' + (kind === 'warn' ? ' msg-warn' : ' msg-ok');
    hint.style.display = 'block';
  }

  function check(number){
    fetch('/api/check-number?number=' + encodeURIComponent(number))
      .then(function(r){ return r.json(); })
      .then(function(j){
        if (number !== input.value.replace(/\\D/g, '')) return; // l'utente ha gia' cambiato il numero
        if (!j || !j.ok || !j.valid) { resetHint(); return; }
        if (j.exists) {
          showHint('Numero gia\\' registrato: hai gia\\' un account, premi ACCEDI.', 'warn');
          btnLogin.classList.add('b-suggested');
          btnSignup.classList.remove('b-suggested');
        } else {
          showHint('Numero non ancora registrato: premi REGISTRATI per creare l\\'account.', 'ok');
          btnSignup.classList.add('b-suggested');
          btnLogin.classList.remove('b-suggested');
        }
      })
      .catch(function(){});
  }

  input.addEventListener('input', function(){
    var digits = input.value.replace(/\\D/g, '');
    resetHint();
    clearTimeout(timer);
    if (digits.length < 8) return;
    timer = setTimeout(function(){
      if (digits === lastChecked) return;
      lastChecked = digits;
      check(digits);
    }, 500);
  });
})();
</script>
</body></html>`;
}

function panelPage(number) {
  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Epclise KataBump</title><link rel="stylesheet" href="/css/style.css"></head>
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
    $('wa').textContent = s.state === 'online' ? (s.waConnected ? 'Epclise Anti-nuke collegato - tutto sotto controllo' : 'In attesa di connessione / pairing') : '';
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
${FOOTER_HTML}
</body></html>`;
}

function termsPage() {
  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Termini e Condizioni - Epclise KataBump</title><link rel="stylesheet" href="/css/style.css"></head>
<body><div class="wrap legal">
<div class="top">
  <div><h1>Termini e Condizioni d'uso</h1><p class="sub">Epclise Anti-Nuke Panel</p></div>
  <a href="/"><button class="b-start b-small" type="button">TORNA AL PANNELLO</button></a>
</div>
<div class="card">
  <h2>1. Oggetto del servizio</h2>
  <p>Epclise KataBump fornisce un pannello web di gestione per bot di moderazione e protezione anti-nuke/anti-flood su gruppi WhatsApp.</p>
  <h2>2. Responsabilita' dell'utente</h2>
  <p>L'utente e' l'unico responsabile del numero collegato, delle credenziali di accesso e dell'utilizzo del bot nei gruppi in cui viene inserito. E' vietato utilizzare il servizio per spam, violazioni dei termini di WhatsApp o attivita' illecite.</p>
  <h2>3. Disponibilita' e sicurezza</h2>
  <p>Il servizio e' fornito "cosi' com'e'". L'utente si impegna a custodire la propria password e a disconnettersi (tasto ESCI) qualora utilizzi dispositivi condivisi.</p>
  <h2>4. Codice sorgente</h2>
  <p>Il progetto e' sviluppato e mantenuto su GitHub: <a href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer" style="color:var(--neon)">${GITHUB_URL}</a>.</p>
</div>
</div>${FOOTER_HTML}</body></html>`;
}

function cookiesPage() {
  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Informativa Cookie - Epclise KataBump</title><link rel="stylesheet" href="/css/style.css"></head>
<body><div class="wrap legal">
<div class="top">
  <div><h1>Informativa sull'uso dei Cookie</h1><p class="sub">Epclise Anti-Nuke Panel</p></div>
  <a href="/"><button class="b-start b-small" type="button">TORNA AL PANNELLO</button></a>
</div>
<div class="card">
  <h2>1. Cosa sono i cookie utilizzati</h2>
  <p>Questo pannello utilizza esclusivamente <b>cookie tecnici essenziali</b> e archiviazione locale (localStorage), senza alcun cookie pubblicitario o di tracciamento di terze parti.</p>
  <h2>2. Elenco dei cookie tecnici</h2>
  <ul>
    <li><b>epc (Cookie di sessione firmato HMAC, HttpOnly, SameSite=Lax):</b> identifica l'account autenticato. Se selezioni <i>"Ricordati di me"</i>, il cookie resta valido fino a 365 giorni per evitare di dover ripetere il login ad ogni apertura; altrimenti scade alla chiusura del browser.</li>
    <li><b>epc_cookie_ok (localStorage):</b> memorizza la chiusura del banner informativo sui cookie.</li>
  </ul>
  <h2>3. Gestione e revoca</h2>
  <p>Puoi cancellare il cookie di sessione in qualsiasi momento cliccando sul pulsante <b>ESCI</b> in alto a destra nel pannello oppure eliminando i cookie dalle impostazioni del tuo browser.</p>
</div>
</div>${FOOTER_HTML}</body></html>`;
}

module.exports = { loginPage, panelPage, termsPage, cookiesPage };
