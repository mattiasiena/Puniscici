{
'use strict';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KEY = 'puniscimi.v1';
const MAXP = 25; // giocatori al massimo
const TYPES = {s: 'Sfida', t: 'Snag', c: 'Penitenza'};
const PLUR = {s: 'Sfide', t: 'Snag', c: 'Penitenze'};
const MODES = {
  classica: {n: 'Classica', d: 'Figuracce, balletti e un po\' di flirt', t: 'Papà ha una penitenza per tutti', go: 'Siamo tutti maggiorenni, si gioca', re: 'Riprendi la partita', packs: {base: true, hot: true, adult: false}},
  adulti: {n: '+18', d: 'Confessioni bollenti, baci e provocazioni', t: 'Stasera papà chiude la porta', go: 'Siamo adulti e d\'accordo, si gioca', re: 'Siamo adulti e d\'accordo, si riprende', packs: {base: false, hot: true, adult: true}}
};
const PACKS = {
  base: ['Classico', 'Figuracce, balletti e imitazioni'],
  hot: ['Piccante', 'Flirt e confessioni, mai esplicito'],
  adult: ['+18', 'Confessioni bollenti, baci e provocazioni'],
  drink: ['Brindisi', 'Carte con i sorsi: va bene anche l\'acqua']
};

// ---------- Stato ----------
const fresh = () => ({
  v: 1, on: false, tab: 'gioca', players: [], turn: null, phase: 'draw', card: {s: null, t: null}, swaps: 0,
  piles: {s: [], t: [], c: []}, mode: 'classica', packs: {base: true, hot: true, adult: false, drink: false}, off: {}, edits: {}, mine: {s: [], t: [], c: []},
  rules: {goal: 5, swaps: 3, refuse: 'uno', refuse18: 'uno', skip: 'uno', skip18: 'uno'}, rv: 2, pending: [], log: [], sheet: null, deck: 's', editing: null, drafts: {}, seq: 1
});
let S = fresh(), flip = '', timer = 0, rest = 0, end = 0, toastT = 0, audio = null, armed = '';

const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* senza memoria si gioca lo stesso */ } };
const load = d => {
  if (!d || d.v !== 1) return;
  const f = fresh();
  S = {...f, ...d};
  for (const k of ['packs', 'rules', 'piles', 'mine', 'card']) S[k] = {...f[k], ...d[k]};
  // Partite salvate con le regole di prima (a zero, o niente in +18): passano alla nuova, meno un punto.
  if (d.rv !== 2) { S.rules.refuse = S.rules.refuse18 = 'uno'; S.rv = 2; }
  // Prima rifiuto e salto avevano una regola sola: chi salta parte da quella già scelta.
  if (!d.rules?.skip) { S.rules.skip = S.rules.refuse; S.rules.skip18 = S.rules.refuse18; }
  // Penitenza aperta quando si poteva scegliere chi punisce: ora è chi ha il turno.
  const h = S.sheet; if (h && !h.fail && !h.pend) { h.from = S.turn; if (h.to === S.turn) h.to = after(S.turn); }
};
const newId = p => p + (S.seq++) + Date.now().toString(36);

// ---------- Mazzo ----------
const builtin = {s: [], t: [], c: []}, byId = {};
for (const t in window.CARTE) for (const p in window.CARTE[t]) window.CARTE[t][p].forEach((x, i) => {
  const c = {id: `${t}-${p}-${i}`, x, p}; builtin[t].push(c); byId[c.id] = c;
});
const all = t => [...S.mine[t].map(c => ({...c, p: 'mie'})), ...builtin[t]];
const text = id => S.edits[id] ?? byId[id]?.x ?? ['s', 't', 'c'].flatMap(t => S.mine[t]).find(c => c.id === id)?.x ?? '';
const active = t => all(t).filter(c => !S.off[c.id] && (c.p === 'mie' || S.packs[c.p])).map(c => c.id);
const draw = (t, not) => {
  const ok = new Set(active(t));
  let pile = S.piles[t].filter(id => ok.has(id));
  if (!pile.some(id => id !== not)) {
    pile = [...ok].filter(id => id !== not);
    for (let i = pile.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pile[i], pile[j]] = [pile[j], pile[i]]; }
  }
  const i = pile.findIndex(id => id !== not);
  const id = i < 0 ? not ?? null : pile.splice(i, 1)[0];
  S.piles[t] = pile;
  return id;
};

// ---------- Aiuti ----------
const P = id => S.players.find(p => p.id === id);
const name = id => P(id)?.n ?? 'Il mazzo';
const after = id => { const i = S.players.findIndex(p => p.id === id); return S.players[(i + 1) % S.players.length]?.id ?? null; };
const pts = n => n === 1 ? '1 punto' : `${n} punti`;
const note = x => { S.log.unshift(x); S.log.length = Math.min(S.log.length, 30); };
const ranked = () => [...S.players].sort((a, b) => b.p - a.p);
const act = fn => { fn(); save(); render(); };
const toast = x => { $('toast').textContent = x; clearTimeout(toastT); toastT = setTimeout(() => $('toast').textContent = '', 2400); };
const goTurn = id => { S.turn = id; S.phase = 'draw'; S.card = {s: null, t: null}; S.swaps = 0; stopTimer(); };
// Penalità separate per chi rifiuta una penitenza ('refuse') e per chi salta il turno ('skip'). Ogni modalità ricorda le sue.
const ruleKey = k => S.mode === 'adulti' ? k + '18' : k;
const rule = k => S.rules[ruleKey(k)];
const penalty = (p, k) => { const r = rule(k); p.p = r === 'zero' ? 0 : r === 'uno' ? Math.max(0, p.p - 1) : p.p; };
const costs = k => ({zero: ', va a zero', uno: ', −1\u00a0punto', niente: ''}[rule(k)]);
const canSwap = () => S.rules.swaps === 0 || S.swaps < S.rules.swaps;

// rest: millisecondi rimasti. In pausa restano, così riprendendo si continua da lì; a zero il timer riparte da 30.
const stopTimer = () => { clearInterval(timer); timer = 0; rest = 0; };
const pauseTimer = () => { if (!timer) return; clearInterval(timer); timer = 0; rest = Math.max(1, end - Date.now()); };
const timerText = () => rest ? `${Math.ceil(rest / 1000)} s, ${timer ? 'ferma' : 'riprendi'}` : '30 secondi';
const beep = () => { try { const o = audio.createOscillator(), g = audio.createGain(); o.type = 'square'; o.frequency.value = 520; g.gain.setValueAtTime(.12, audio.currentTime); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .7); o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + .7); } catch (e) { /* niente audio */ } };
const startTimer = () => {
  clearInterval(timer);
  try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) { audio = null; }
  rest = rest || 30000; end = Date.now() + rest;
  timer = setInterval(() => {
    rest = end - Date.now();
    if (rest <= 0) { stopTimer(); beep(); navigator.vibrate?.([200, 80, 200]); toast('Tempo scaduto!'); }
    const b = $('timer'); if (b) b.textContent = timerText();
  }, 200);
};

// ---------- Disegni ----------
const BAFFI = '<svg viewBox="0 0 120 44" aria-hidden="true"><path d="M60 13C50-3 28 1 22 17 18 27 9 29 2 22 5 39 24 46 40 40 50 37 57 31 60 25 63 31 70 37 80 40 96 46 115 39 118 22 111 29 102 27 98 17 92 1 70-3 60 13Z"/></svg>';
let nDad = 0;
const dad = (m = 'serio') => {
  const k = 'd' + nDad++, mad = m === 'furioso', ok = m === 'felice', sly = m === 'malizioso';
  const brow = sly ? ['M110 112 152 116', 'M168 98Q190 82 212 98'] : mad ? ['M112 104 158 124', 'M208 104 162 124'] : ok ? ['M110 104Q130 88 150 102', 'M170 102Q190 88 210 104'] : ['M110 106 152 113', 'M210 106 168 113'];
  return `<svg viewBox="0 0 360 330" role="img" aria-label="${mad ? 'Papà furioso con la pantofola' : ok ? 'Papà sorridente' : sly ? 'Papà che alza un sopracciglio' : 'Papà severo con la pantofola'}">
  <defs><clipPath id="${k}h"><path d="M92 112C92 58 122 34 160 34s68 24 68 78c0 66-22 108-68 108s-68-42-68-108Z"/></clipPath>
  <clipPath id="${k}b"><path d="M22 330c0-66 42-92 104-104h68c62 12 104 38 104 104Z"/></clipPath></defs>
  <g clip-path="url(#${k}b)"><path fill="#451029" d="M0 200h360v130H0z"/><path fill="#2b0718" d="M196 200h130v130h-92Z"/>
   <path fill="#fff" d="M112 218h96l-48 112Z"/><path fill="#ffcf33" d="m160 238-15 14 8 16-14 62h42l-14-62 8-16Z"/><path fill="#e8ad10" d="m160 238 15 14-8 16 14 62h-21Z"/></g>
  <path fill="#d98a63" d="M132 196h56v34q-28 26-56 0Z"/>
  <path fill="#f2b48c" d="M95 118c-18-8-24 8-20 24 3 14 12 22 22 18Z"/><path fill="#d98a63" d="M225 118c18-8 24 8 20 24-3 14-12 22-22 18Z"/>
  <g clip-path="url(#${k}h)"><path fill="#f7c19c" d="M80 20h160v210H80z"/><path fill="#e79c74" d="M196 20h50v210h-92c40-20 58-90 42-210Z"/>
   <path fill="#2b0718" d="M84 128V20h152v108c-10-8-12-30-14-46-20 6-50-2-62-16-12 14-42 22-62 16-2 16-4 38-14 46Z"/>
   ${mad ? '<ellipse cx="112" cy="160" rx="17" ry="11" fill="#d81e5b" opacity=".45"/><ellipse cx="208" cy="160" rx="17" ry="11" fill="#d81e5b" opacity=".45"/>' : ''}</g>
  ${ok ? '<path d="M118 134q14-15 28 0M174 134q14-15 28 0" fill="none" stroke="#2b0718" stroke-width="7" stroke-linecap="round"/>'
       : `<ellipse cx="132" cy="134" rx="17" ry="${mad ? 11 : 13}" fill="#fff"/><ellipse cx="188" cy="134" rx="17" ry="${mad ? 11 : 13}" fill="#fff"/><circle cx="136" cy="135" r="7" fill="#2b0718"/><circle cx="184" cy="135" r="7" fill="#2b0718"/>${sly ? '<path d="M114 133a18 14 0 0 1 36 0Z" fill="#e79c74"/>' : ''}`}
  <g fill="none" stroke="#ffcf33" stroke-width="6"><rect x="105" y="113" width="50" height="42" rx="15"/><rect x="165" y="113" width="50" height="42" rx="15"/><path d="M155 128q5-5 10 0"/></g>
  <path d="${brow[0]}" fill="none" stroke="#2b0718" stroke-width="12" stroke-linecap="round"/><path d="${brow[1]}" fill="none" stroke="#2b0718" stroke-width="12" stroke-linecap="round"/>
  <path fill="#e08d66" d="M150 142c-8 16-10 24 0 28h20c10-4 8-12 0-28-6-6-14-6-20 0Z"/>
  ${ok ? '<path d="M136 190q24 26 48 0Z" fill="#7a1033"/><path d="M142 193h36l-5 5h-26Z" fill="#fff"/>' : mad ? '<path d="M138 206q22-20 44 0l-3 6h-38Z" fill="#7a1033"/><path d="M144 201q16-9 32 0v3h-32Z" fill="#fff"/>' : sly ? '<path d="M144 203q20 8 34-7" fill="none" stroke="#7a1033" stroke-width="6" stroke-linecap="round"/>' : '<path d="M146 204h28" stroke="#7a1033" stroke-width="6" stroke-linecap="round"/>'}
  <g transform="translate(98 162) scale(1.034)" fill="#2b0718"><path d="M60 13C50-3 28 1 22 17 18 27 9 29 2 22 5 39 24 46 40 40 50 37 57 31 60 25 63 31 70 37 80 40 96 46 115 39 118 22 111 29 102 27 98 17 92 1 70-3 60 13Z"/></g>
  <g class="${mad ? 'swing' : ''}">
   <path fill="#451029" d="M262 330c-8-46 4-76 18-98l44 14c0 34-4 60-8 84Z"/><path fill="#fff" d="m276 222 52 14-5 20-52-14Z"/>
   <g transform="rotate(10 300 120)"><path fill="#fff" d="M264 22c30-24 72-4 72 40 0 30-12 46-10 78 2 38-8 62-30 62s-32-24-28-62c4-36-28-84-4-118Z"/>
    <path fill="#ff9db9" d="M272 30c24-18 56-2 56 34 0 28-11 46-10 76 2 32-6 52-22 52s-24-20-20-52c4-36-24-82-4-110Z"/>
    <path fill="#c4144e" d="M273 96h47c-4 12-5 22-5 34q-18 10-36 0c0-12-2-22-6-34Z"/>
    <path fill="#ffcf33" d="M260 20c34-26 82-2 82 44 0 16-5 30-10 46-20-13-46-13-62 0-8-28-30-62-10-90Z"/>
    <path fill="none" stroke="#d81e5b" stroke-width="5" d="M254 46c26-10 60-10 86 0M260 78c22-9 54-9 78 0M284 10c-4 30-2 62 2 90M312 12c4 28 2 60-2 88"/>
    <path fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" d="M270 110q30-24 62 0"/></g>
   <path fill="#f7c19c" d="M264 196c-6-14 6-22 16-18l44 12c12 4 12 16 6 22 4 8 0 14-6 16-2 8-10 10-18 8l-30-8c-16-4-20-18-12-32Z"/>
   <path fill="none" stroke="#d98a63" stroke-width="4" stroke-linecap="round" d="M294 196l32 10M290 210l32 10"/></g>
  </svg>`;
};
const ICON = {
  gioca: '<rect x="3" y="5" width="11" height="15" rx="2" transform="rotate(-8 8 12)"/><path d="m16 5 4 1.2a2 2 0 0 1 1.4 2.4L18.5 19"/>',
  giocatori: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4.5a4 4 0 0 1 0 7M18.5 15.5c2.2.8 3.5 2.7 3.5 5.5"/>',
  carte: '<path d="M4 20h4L20 8l-4-4L4 16ZM13 7l4 4"/>',
  regole: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', meno: '<path d="M6 12h12"/>', piu: '<path d="M6 12h12M12 6v12"/>', cestino: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'
};
const ic = (n, a, label, extra = '') => `<button class="ic" data-a="${a}" ${extra} aria-label="${esc(label)}" title="${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg></button>`;
const draft = id => esc(S.drafts[id] ?? '');
const sw = (on, a, v, label, small = '') => `<button class="sw" role="switch" aria-checked="${!!on}" data-a="${a}" data-v="${esc(v)}" ${small === null ? `aria-label="${esc(label)}"` : ''}>${small === null ? '' : `<span>${esc(label)}${small ? `<small>${esc(small)}</small>` : ''}</span>`}<i></i></button>`;
const seg = (a, opts, cur) => `<div class="seg">${opts.map(([v, l]) => `<button data-a="${a}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>`;
const addForm = () => `<form class="add" data-f="addp"><input class="in" id="newp" maxlength="24" placeholder="Nome del giocatore" aria-label="Nome del giocatore" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="${draft('newp')}"><button class="btn s">Aggiungi</button></form>`;

// ---------- Schermate ----------
const modeBtns = () => Object.entries(MODES).map(([k, m]) => `<button data-a="mode" data-v="${k}" aria-pressed="${S.mode === k}"><b>${m.n}</b><span>${m.d}</span></button>`).join('');
// Partita lasciata a metà: dalla schermata iniziale si può riprendere.
const paused = () => S.phase !== 'win' && !!P(S.turn) && (S.phase !== 'draw' || S.log.length > 0 || S.turn !== S.players[0].id);
const home = () => `<div class="home"><section class="hero"><h2>${MODES[S.mode].t}</h2>${dad(S.mode === 'adulti' ? 'malizioso' : 'serio')}</section>
  <section class="setup"><div><h3>Modalità</h3><div class="mode" role="group" aria-label="Modalità di gioco">${modeBtns()}</div><h3>Chi gioca stasera?</h3>${addForm()}
  <ul class="pl">${S.players.map(p => `<li><input id="n-${p.id}" data-ren="${p.id}" maxlength="24" value="${esc(p.n)}" aria-label="Nome di ${esc(p.n)}">${ic('x', 'delp', 'Togli ' + p.n, `data-v="${p.id}"`)}</li>`).join('')}</ul>
  <button class="btn y go" data-a="start" ${S.players.length < 2 ? 'disabled' : ''}>${paused() ? MODES[S.mode].re : MODES[S.mode].go}</button>
  ${paused() ? `<button class="btn s o go" data-a="nuova" ${S.players.length < 2 ? 'disabled' : ''}>${armed === 'nuova' ? 'Sicuro? Tocca ancora' : 'Nuova partita, punti a zero'}</button>` : ''}
  <p class="hint">${S.players.length < 2 ? 'Servono almeno 2 giocatori, fino a ' + MAXP + '. ' : ''}Basta un telefono da passarsi. Ogni carta si può cambiare o rifiutare.</p></div></section></div>`;

const cardBox = (t, cls) => {
  const id = S.card[t], x = text(id);
  return `<article class="card ${cls} ${flip.includes(t) ? 'flip' : ''} ${x.length > 62 ? 'long' : ''}"><header><h3>${TYPES[t]}</h3><button class="chg" data-a="swap" data-v="${t}" ${canSwap() ? '' : 'disabled'} aria-label="Cambia ${TYPES[t]}">Cambia</button></header><p>${esc(x) || 'Il mazzo è vuoto: riattiva qualche carta'}</p></article>`;
};
const chips = () => `<div class="chips">${S.players.map(p => `<span class="${p.id === S.turn ? 'on' : ''}">${esc(p.n)}<b>${p.p}</b></span>`).join('')}</div>`;
const rank = () => `<ol class="rank">${ranked().map(p => `<li class="${p.id === S.turn && S.phase !== 'win' ? 'on' : ''}"><span>${esc(p.n)}</span><b>${p.p}</b></li>`).join('')}</ol>`;

const play = () => {
  const p = P(S.turn), n = after(S.turn); let body;
  if (S.phase === 'win') {
    const w = ranked()[0];
    body = `<div class="res">${dad('felice')}<h2>Vince ${esc(w.n)}!</h2><p>Papà è quasi fiero.</p>${rank()}</div>
      <div class="row"><button class="btn y" data-a="again">Rivincita</button><button class="btn" data-a="endless">Continua senza limite</button></div>`;
  } else if (S.phase === 'done') {
    body = `${chips()}<div class="res">${dad('felice')}<h2>Punto a ${esc(p.n)}!</h2><p>Ora può punire qualcuno, oppure essere clemente.</p></div>
      <div class="row"><button class="btn" data-a="punish">Punisci qualcuno</button><button class="btn y" data-a="next">Tocca a ${esc(name(n))}</button></div>`;
  } else {
    const d = S.phase === 'draw';
    const rest = S.rules.swaps ? S.rules.swaps - S.swaps : 0;
    body = `${chips()}<div class="who"><h2>Tocca a ${esc(p.n)}</h2>${d ? '' : `<button class="btn s" id="timer" data-a="timer">${timerText()}</button>`}</div>
      <div class="deck">${d ? `<div class="card dare back">${BAFFI}<h3>Sfida</h3></div><div class="card twist back">${BAFFI}<h3>Snag</h3></div>` : cardBox('s', 'dare') + cardBox('t', 'twist')}</div>
      ${d ? `<button class="btn y" data-a="draw">Pesca le carte</button><div class="row"><button class="btn s o" data-a="skip">Salta il turno${costs('skip')}</button><button class="btn s" data-a="punish">Punisci qualcuno</button></div>`
          : `<div class="row"><button class="btn w" data-a="fail">Non ce la faccio</button><button class="btn y" data-a="ok">Fatto, +1 punto</button></div>
             <div class="row"><button class="btn s" data-a="punish">Punisci qualcuno</button></div>
             ${S.rules.swaps ? `<p style="text-align:center">${rest ? `Puoi cambiare ancora ${rest} ${rest === 1 ? 'carta' : 'carte'}` : 'Cambi finiti per questo turno'}</p>` : ''}`}`;
  }
  return `<div class="play ${S.phase === 'win' ? '' : 'two'}"><section class="stage">${body}</section>${S.phase === 'win' ? '' : `<aside class="side"><h3>Classifica</h3>${rank()}</aside>`}</div>`;
};

const people = () => `<div class="white"><h2>Giocatori</h2>${addForm()}
  <ul class="gp">${S.players.map(p => `<li class="${p.id === S.turn ? 'on' : ''}"><div class="l1"><input id="n-${p.id}" data-ren="${p.id}" maxlength="24" value="${esc(p.n)}" aria-label="Nome di ${esc(p.n)}">
    ${ic('meno', 'pt', 'Togli un punto a ' + p.n, `data-v="${p.id}" data-d="-1" ${p.p ? '' : 'disabled'}`)}<output aria-label="Punti">${p.p}</output>${ic('piu', 'pt', 'Aggiungi un punto a ' + p.n, `data-v="${p.id}" data-d="1"`)}${ic('cestino', 'delp', 'Togli ' + p.n + ' dalla partita', `data-v="${p.id}"`)}</div>
    <div class="l2"><span>${p.id === S.turn ? 'È il suo turno. ' : ''}${p.c === 1 ? '1 penitenza fatta' : `${p.c} penitenze fatte`}</span>${p.id === S.turn ? '' : `<button class="btn s" data-a="punish" data-v="${p.id}">Punisci</button>`}</div></li>`).join('')}</ul>
  <div class="row" style="margin-top:14px"><button class="btn s o" data-a="shuffle">Mescola l'ordine dei turni</button></div>
  ${S.pending.length ? `<h3>Penitenze in sospeso</h3><ul class="pend">${S.pending.map(q => `<li><button data-a="openp" data-v="${q.id}"><b>${esc(name(q.to))}</b><span>${esc(q.x)}</span></button></li>`).join('')}</ul>` : ''}
  ${S.log.length ? `<h3>Ultime mosse</h3><ul class="log">${S.log.slice(0, 10).map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</div>`;

const cardList = () => {
  const t = S.deck, q = (S.drafts.q ?? '').trim().toLowerCase();
  const l = all(t).filter(c => (c.p === 'mie' || S.packs[c.p]) && (!q || text(c.id).toLowerCase().includes(q)));
  return l.map(c => {
    const x = text(c.id);
    if (S.editing === c.id) return `<li class="ed"><textarea class="in" id="edit" maxlength="200" aria-label="Testo della carta">${esc(S.drafts.edit ?? x)}</textarea><div class="row"><button class="btn s o" data-a="cancel">Annulla</button>${c.p !== 'mie' && S.edits[c.id] ? `<button class="btn s o" data-a="orig" data-v="${c.id}">Testo originale</button>` : ''}<button class="btn s" data-a="saveedit" data-v="${c.id}">Salva</button></div></li>`;
    return `<li class="${S.off[c.id] ? 'off' : ''}"><span>${esc(x)}<small>${c.p === 'mie' ? 'Scritta da voi' : PACKS[c.p][0]}${S.edits[c.id] ? ', modificata' : ''}${S.off[c.id] ? ', esclusa' : ''}</small></span>${ic('carte', 'edit', 'Modifica: ' + x, `data-v="${c.id}"`)}${c.p === 'mie' ? ic('cestino', 'delc', 'Elimina: ' + x, `data-v="${c.id}"`) : sw(!S.off[c.id], 'tog', c.id, 'Nel mazzo: ' + x, null)}</li>`;
  }).join('') || '<li><span>Nessuna carta trovata.</span></li>';
};
const deck = () => `<div class="white"><h2>Carte</h2><div>${seg('deck', Object.keys(PLUR).map(t => [t, `${PLUR[t]} ${active(t).length}`]), S.deck)}</div>
  <h3>Aggiungi ${PLUR[S.deck].toLowerCase()}</h3>
  <form data-f="addc"><textarea class="in" id="newc" aria-label="Nuove carte, una per riga" placeholder="${{s: 'Canta l\'inno nazionale', t: 'facendo la verticale contro il muro', c: 'Fai il caffè a tutti domattina'}[S.deck]}">${draft('newc')}</textarea><p class="hint">Una carta per riga: puoi incollarne tante insieme.</p>
  <div class="row" style="margin-top:10px"><button class="btn s">Aggiungi al mazzo</button><button type="button" class="btn s o" data-a="copy" ${S.mine[S.deck].length ? '' : 'disabled'}>Copia le nostre carte</button></div></form>
  <h3>Mazzi in gioco</h3><div>${Object.entries(PACKS).map(([k, v]) => sw(S.packs[k], 'pack', k, v[0], v[1])).join('')}</div>
  <h3>Tutte le carte</h3><input class="in" id="q" type="search" placeholder="Cerca una carta" aria-label="Cerca una carta" value="${draft('q')}"><ul class="cl" id="cl">${cardList()}</ul></div>`;

const REF = {zero: 'Perdi tutti i punti e riparti da zero', uno: 'Perdi 1 punto, ma non scendi mai sotto zero', niente: 'Non perdi punti'};
const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
const INFO = `<h3>Privacy, diritti e autore</h3><ul class="steps info">
  <li><b>Privacy.</b> Nomi, punti e carte aggiunte restano salvati solo su questo dispositivo: non vengono inviati all'autore né ad altri. Niente account, pubblicità, cookie o statistiche.
    <p>Il sito è ospitato da GitHub, che per sicurezza registra l'indirizzo IP di chi lo visita: ${link('https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement', 'informativa di GitHub')}.</p>
    <p>Per cancellare tutto, elimina i dati di questo sito dalle impostazioni del browser.</p></li>
  <li><b>Diritti.</b> © 2026 Mattia Siena, tutti i diritti riservati. Codice, grafica e testi delle carte non si possono copiare o ripubblicare senza il permesso dell'autore.
    <p>I caratteri Bowlby One e Rubik sono dei rispettivi autori, con licenza ${link('https://openfontlicense.org/', 'SIL Open Font License')}.</p></li>
  <li><b>Autore.</b> Puniscici è un gioco di Mattia Siena.
    <p>${link('https://mattts.it/', 'mattts.it')} e ${link('https://github.com/mattiasiena', 'github.com/mattiasiena')}</p></li></ul>`;
const PEN = [['zero', 'Va a zero'], ['uno', 'Perde 1'], ['niente', 'Niente']];
const rules = () => `<div class="white"><h2>Regole</h2><ol class="steps">
  <li><b>Pesca.</b> A ogni turno prendi una Sfida e uno Snag, e falli nello stesso momento. Il timer da 30 secondi parte da solo.</li>
  <li><b>Ce la fai?</b> Prendi 1 punto.</li>
  <li><b>Non ce la fai o non vuoi?</b> Ti tocca una Penitenza.</li>
  <li><b>Rifiuti la Penitenza?</b> ${REF[rule('refuse')]}.</li>
  <li><b>Salti il turno?</b> ${REF[rule('skip')]}.</li>
  <li><b>In più, in questa app:</b> puoi cambiare le carte che non ti piacciono, punire un altro giocatore quando è il tuo turno e lasciare una penitenza in sospeso per dopo.</li></ol>
  <h3>Impostazioni</h3>
  <div class="set"><p>Modalità</p>${seg('mode', Object.entries(MODES).map(([k, m]) => [k, m.n]), S.mode)}</div>
  <div class="set"><p>Punti per vincere</p>${seg('goal', [[3, '3'], [5, '5'], [10, '10'], [0, 'Senza fine']], S.rules.goal)}</div>
  <div class="set"><p>Cambi di carta per turno</p>${seg('swaps', [[1, '1'], [3, '3'], [5, '5'], [0, 'Illimitati']], S.rules.swaps)}</div>
  <div class="set"><p>Chi rifiuta una penitenza</p>${seg('refuse', PEN, rule('refuse'))}</div>
  <div class="set"><p>Chi salta il turno</p>${seg('skip', PEN, rule('skip'))}</div>
  <h3>Partita</h3><div class="row"><button class="btn s" data-a="again">${armed === 'again' ? 'Sicuro? Tocca ancora' : 'Azzera i punti e ricomincia'}</button><button class="btn s o" data-a="home">Torna alla schermata iniziale</button></div>
  <p class="hint" style="margin-top:22px">Solo per maggiorenni: nessuno è mai obbligato a fare nulla.</p>${INFO}</div>`;

const sheet = () => {
  const s = S.sheet; if (!s) return '';
  const q = s.pend && S.pending.find(p => p.id === s.pend), x = q ? q.x : text(s.c);
  const pick = (label, a, list, cur) => `<div class="pick"><p>${label}</p><div>${list.map(p => `<button data-a="${a}" data-v="${p.id}" aria-pressed="${p.id === cur}">${esc(p.n)}</button>`).join('')}</div></div>`;
  return `<div class="panel" role="dialog" aria-modal="true" aria-labelledby="sh">
  <div class="ph">${dad('furioso')}<h2 id="sh" tabindex="-1" class="${name(s.to).length > 10 ? 'lungo' : ''}">Penitenza per ${esc(name(s.to))}</h2>${ic('x', 'close', 'Chiudi')}</div>
  ${q || s.fail ? '' : `<p class="chi">Punisce <b>${esc(name(s.from))}</b>: è il suo turno</p>` + pick('Chi la riceve?', 'to', S.players.filter(p => p.id !== s.from), s.to)}
  <article class="card cast ${flip.includes('c') ? 'flip' : ''} ${x && x.length > 62 ? 'long' : ''}"><header><h3>Penitenza</h3>${q ? '' : '<button class="chg" data-a="swapc" aria-label="Cambia Penitenza">Cambia</button>'}</header><p>${esc(x) || 'Il mazzo è vuoto: riattiva qualche carta'}</p></article>
  <div class="row"><button class="btn w" data-a="refuse">${s.fail ? 'Rifiuta e salta' : 'Rifiuta'}${costs('refuse')}</button><button class="btn y" data-a="served">Penitenza fatta</button></div>
  ${q ? '' : '<button class="txt" data-a="later">Lasciala in sospeso</button>'}</div>`;
};

let wasSheet = false, lastFocus = '';
const render = () => {
  if (S.on && S.players.length < 2) { S.on = false; S.sheet = null; }
  if (S.on && !P(S.turn)) goTurn(S.players[0].id);
  const m = $('main'), y = m.scrollTop, view = S.on ? S.tab : 'home', same = m.dataset.view === view, ry = m.querySelector('.side .rank')?.scrollTop;
  const f = document.activeElement?.id, sel = f && 'selectionStart' in document.activeElement ? document.activeElement.selectionStart : null;
  m.innerHTML = {home, gioca: play, giocatori: people, carte: deck, regole: rules}[view]();
  document.documentElement.dataset.mode = S.mode;
  document.documentElement.dataset.vista = S.on ? 'gioco' : 'inizio';
  document.querySelector('meta[name=theme-color]').content = S.mode === 'adulti' ? '#8f0d33' : '#d81e5b';
  m.dataset.view = view; m.scrollTop = same ? y : 0;
  const on = m.querySelector('.chips .on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 60;
  // Classifica con tanti nomi: resta dov'era, ma a ogni nuovo turno porta in vista chi gioca.
  const rk = m.querySelector('.side .rank'), me = rk?.querySelector('.on');
  if (rk) { rk.scrollTop = ry ?? 0; if (me && (ry === undefined || m.dataset.turn !== S.turn)) rk.scrollTop = me.offsetTop - (rk.clientHeight - me.offsetHeight) / 2; }
  m.dataset.turn = S.turn;
  $('casa').hidden = !S.on;
  $('nav').hidden = !S.on;
  $('nav').innerHTML = [['gioca', 'Gioca'], ['giocatori', 'Giocatori'], ['carte', 'Carte'], ['regole', 'Regole']].map(([k, l]) => `<button data-a="tab" data-v="${k}" ${S.tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${l}${k === 'giocatori' && S.pending.length ? `<i aria-label="penitenze in sospeso">${S.pending.length}</i>` : ''}</button>`).join('');
  const py = document.querySelector('.panel')?.scrollTop ?? 0, ly = [...document.querySelectorAll('.pick div')].map(l => l.scrollTop);
  $('sheet').className = wasSheet && S.sheet ? 'still' : '';
  if (flip.includes('c')) $('sheet').className = '';
  $('sheet').innerHTML = sheet();
  const pn = document.querySelector('.panel');
  if (pn && wasSheet) { pn.style.animation = 'none'; pn.scrollTop = py; }
  document.querySelectorAll('.pick div').forEach((l, i) => {
    const c = l.querySelector('[aria-pressed=true]'); l.scrollTop = ly[i] ?? 0;
    if (c && (c.offsetTop < l.scrollTop || c.offsetTop + c.offsetHeight > l.scrollTop + l.clientHeight)) l.scrollTop = c.offsetTop - 46;
  });
  $('app').inert = !!S.sheet;
  if (S.sheet && !wasSheet) $('sh')?.focus({preventScroll: true});
  else if (f && $(f)) { $(f).focus({preventScroll: true}); if (sel !== null) try { $(f).setSelectionRange(sel, sel); } catch (e) { /* campo senza cursore */ } }
  wasSheet = !!S.sheet; flip = '';
};

// ---------- Azioni ----------
const openSheet = o => { S.sheet = {from: null, to: null, c: draw('c'), fail: false, pend: null, ...o}; flip = 'c'; };
const sheetText = () => { const s = S.sheet; return s.pend ? S.pending.find(p => p.id === s.pend)?.x : text(s.c); };
const closeSheet = done => { const s = S.sheet; if (s.pend && done) S.pending = S.pending.filter(p => p.id !== s.pend); S.sheet = null; if (s.fail && done) goTurn(after(S.turn)); };
const needText = () => { if (sheetText()) return true; toast('Riattiva qualche penitenza in Carte'); return false; };
const by = s => s.from ? `, decisa da ${name(s.from)}` : '';
const confirmTwice = (k, fn) => { if (armed === k) { armed = ''; act(fn); } else { armed = k; render(); setTimeout(() => { if (armed === k) { armed = ''; if (S.tab === 'regole' || !S.on) render(); } }, 3500); } };
const reset = () => { S.players.forEach(p => { p.p = 0; p.c = 0; }); S.pending = []; S.log = []; S.sheet = null; S.tab = 'gioca'; goTurn(S.players[0].id); };
const findCard = id => ['s', 't', 'c'].map(t => S.mine[t].find(c => c.id === id)).find(Boolean);

const A = {
  tab(v) { S.tab = v; armed = ''; save(); render(); },
  start() { act(() => { if (S.phase === 'win') reset(); S.on = true; S.tab = 'gioca'; if (!P(S.turn)) goTurn(S.players[0].id); }); },
  nuova() { confirmTwice('nuova', () => { reset(); S.on = true; }); },
  home() { pauseTimer(); act(() => { S.on = false; S.tab = 'gioca'; }); },
  delp(v) {
    const n = name(v);
    act(() => {
      if (S.turn === v) goTurn(after(v));
      S.players = S.players.filter(p => p.id !== v); S.pending = S.pending.filter(q => q.to !== v);
      if (S.turn === v) S.turn = null;
      if (S.on) note(`${n} lascia la partita`);
    });
    toast(`${n} è fuori dal gioco`);
  },
  pt(v, d) { act(() => { const p = P(v); p.p = Math.max(0, p.p + +d); note(`Punti di ${p.n} corretti a ${p.p}`); }); },
  shuffle() { act(() => { const a = S.players; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }); toast('Ordine mescolato'); },
  draw() { flip = 'st'; act(() => { S.card = {s: draw('s'), t: draw('t')}; S.swaps = 0; S.phase = 'play'; stopTimer(); if (S.card.s || S.card.t) startTimer(); }); },
  swap(v) { if (!canSwap()) return; flip = v; act(() => { S.card[v] = draw(v, S.card[v]); S.swaps++; }); },
  timer() { if (timer) pauseTimer(); else startTimer(); render(); },
  ok() {
    act(() => { const p = P(S.turn); p.p++; note(`${p.n} supera la sfida: ${text(S.card.s)}, ${text(S.card.t)}`); stopTimer(); S.phase = S.rules.goal && p.p >= S.rules.goal ? 'win' : 'done'; });
    navigator.vibrate?.(40);
  },
  fail() { pauseTimer(); act(() => openSheet({to: S.turn, fail: true})); },
  next() { act(() => goTurn(after(S.turn))); },
  skip() { const id = S.turn; act(() => { penalty(P(id), 'skip'); note(`${name(id)} salta il turno`); goTurn(after(id)); }); toast(rule('skip') === 'niente' ? `${name(id)} salta il turno` : `${name(id)} salta: resta a ${pts(P(id).p)}`); },
  // Punisce sempre chi è di turno, e mai se stesso.
  punish(v) { act(() => openSheet({from: S.turn, to: v && v !== S.turn ? v : after(S.turn)})); },
  openp(v) { act(() => openSheet({to: S.pending.find(p => p.id === v).to, from: S.pending.find(p => p.id === v).from, pend: v})); },
  to(v) { act(() => { S.sheet.to = v; }); },
  swapc() { flip = 'c'; act(() => { S.sheet.c = draw('c', S.sheet.c); }); },
  close() { act(() => closeSheet(false)); },
  served() { if (!needText()) return; const n = name(S.sheet.to); act(() => { const s = S.sheet; P(s.to).c++; note(`${n} sconta la penitenza${by(s)}: ${sheetText()}`); closeSheet(true); }); toast(`${n} ha pagato`); },
  refuse() {
    if (!needText()) return; const id = S.sheet.to, n = name(id);
    act(() => { const s = S.sheet; penalty(P(s.to), 'refuse'); note(`${n} rifiuta la penitenza${by(s)}: ${sheetText()}`); closeSheet(true); });
    toast(rule('refuse') === 'niente' ? `${n} ha rifiutato` : `${n} resta a ${pts(P(id).p)}`);
  },
  later() { if (!needText()) return; act(() => { const s = S.sheet; S.pending.push({id: newId('q'), from: s.from, to: s.to, x: sheetText()}); closeSheet(true); }); toast('In sospeso: la trovi in Giocatori'); },
  again() { S.phase === 'win' && S.tab === 'gioca' ? act(reset) : confirmTwice('again', reset); },
  endless() { act(() => { S.rules.goal = 0; goTurn(after(S.turn)); }); },
  deck(v) { S.deck = v; S.editing = null; save(); render(); },
  pack(v) { act(() => { S.packs[v] = !S.packs[v]; }); },
  tog(v) { act(() => { if (S.off[v]) delete S.off[v]; else S.off[v] = 1; }); },
  edit(v) { S.editing = v; delete S.drafts.edit; save(); render(); $('edit')?.focus(); },
  cancel() { S.editing = null; delete S.drafts.edit; save(); render(); },
  saveedit(v) {
    const x = $('edit').value.trim().replace(/\s+/g, ' '); if (!x) return toast('La carta è vuota');
    act(() => { const c = findCard(v); if (c) c.x = x; else if (x === byId[v].x) delete S.edits[v]; else S.edits[v] = x; S.editing = null; delete S.drafts.edit; }); toast('Carta salvata');
  },
  orig(v) { act(() => { delete S.edits[v]; S.editing = null; delete S.drafts.edit; }); },
  delc(v) { act(() => { for (const t in S.mine) { S.mine[t] = S.mine[t].filter(c => c.id !== v); if (S.card[t] === v) S.card[t] = draw(t, v); } }); toast('Carta eliminata'); },
  async copy() {
    const x = S.mine[S.deck].map(c => c.x).join('\n');
    try { await navigator.clipboard.writeText(x); toast('Carte copiate'); } catch (e) { act(() => { S.drafts.newc = x; }); $('newc').select(); toast('Seleziona e copia il testo dal riquadro'); }
  },
  mode(v) { if (v !== S.mode) act(() => { S.mode = v; Object.assign(S.packs, MODES[v].packs); if (S.phase === 'play') goTurn(S.turn); }); },
  goal(v) { act(() => { S.rules.goal = +v; if (S.phase === 'win') goTurn(after(S.turn)); }); },
  swaps(v) { act(() => { S.rules.swaps = +v; }); },
  setRule(k, v) { act(() => { S.rules[ruleKey(k)] = v; }); }
};

const F = {
  addp() {
    const i = $('newp'), n = i.value.trim().replace(/\s+/g, ' ');
    if (!n) return i.focus();
    if (S.players.length >= MAXP) return toast(`Siete già in ${MAXP}, il massimo`);
    if (S.players.some(p => p.n.toLowerCase() === n.toLowerCase())) return toast(`${n} c'è già: usa un altro nome`);
    delete S.drafts.newp; i.value = '';
    act(() => { S.players.push({id: newId('p'), n, p: 0, c: 0}); if (S.on) note(`${n} entra in partita`); });
    $('newp').focus();
  },
  addc() {
    const have = new Set(all(S.deck).map(c => text(c.id).toLowerCase()));
    const l = $('newc').value.split('\n').map(x => x.trim().replace(/\s+/g, ' ').slice(0, 200)).filter(x => x && !have.has(x.toLowerCase()) && have.add(x.toLowerCase()));
    if (!l.length) return toast('Scrivi almeno una carta nuova');
    delete S.drafts.newc; $('newc').value = '';
    act(() => { const made = l.map(x => ({id: newId('m'), x})); S.mine[S.deck].unshift(...made); S.piles[S.deck].unshift(...made.map(c => c.id)); });
    toast(l.length === 1 ? 'Carta aggiunta' : `${l.length} carte aggiunte`);
  }
};

document.addEventListener('click', e => {
  if (e.target.id === 'sheet') return A.close();
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const {a, v, d} = b.dataset; $('toast').textContent = '';
  // "refuse" e "skip" sono sia tasti di gioco sia impostazioni, che portano un valore.
  (a === 'refuse' || a === 'skip') && v ? A.setRule(a, v) : A[a](v, d);
});
document.addEventListener('submit', e => { e.preventDefault(); F[e.target.dataset.f]?.(); });
document.addEventListener('input', e => {
  const t = e.target; if (!t.id || t.dataset.ren) return;
  S.drafts[t.id] = t.value; save();
  if (t.id === 'q') $('cl').innerHTML = cardList();
});
document.addEventListener('change', e => {
  const id = e.target.dataset.ren; if (!id || !P(id)) return;
  const n = e.target.value.trim().replace(/\s+/g, ' ');
  if (!n || S.players.some(p => p.id !== id && p.n.toLowerCase() === n.toLowerCase())) { e.target.value = P(id).n; return toast(n ? 'Nome già usato' : 'Il nome non può essere vuoto'); }
  // Aggiorna dopo il tocco in corso, così un tasto premuto subito dopo non va perso.
  setTimeout(() => P(id) && act(() => { P(id).n = n; }), 0);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.sheet) A.close(); });
// Tasto indietro di Android: true se l'app ha gestito il tocco.
window.indietro = () => { if (S.sheet) { A.close(); return true; } if (S.on && S.tab !== 'gioca') { A.tab('gioca'); return true; } if (S.on) { A.home(); return true; } return false; };

// ---------- Avvio ----------
const boot = d => { let x = d && d.v ? d : null; if (!x) try { x = JSON.parse(localStorage.getItem(KEY)); } catch (e) { x = null; } load(x); render(); };
const hot = window.claude?.hot;
hot?.snapshot?.(() => S);
hot?.ready ? hot.ready(boot) : boot(hot?.data);

// Versione installabile (sito proprio): icona, schermo intero e gioco senza rete.
if (!window.claude && window.top === window.self && window.isSecureContext && !location.hostname.endsWith('.invalid')) {
  document.head.insertAdjacentHTML('beforeend', '<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icone/icona-180.png">');
  navigator.serviceWorker?.register('sw.js').catch(() => {});
}
}
