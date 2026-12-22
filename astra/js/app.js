// Astra : le chat. Tout l'état (salons, messages) reste dans le navigateur.
import { WHO, W, buildPrompt, parse } from './crew.js';

const $ = (i) => document.getElementById(i);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const img = (id, a = '') => `<img src="img/${id}.webp" alt="${a}">`;

// Les petits symboles des salons et des réactions
const SYM = {
  fleur: ['#ff7fb6', '<g><circle cx="12" cy="6.4" r="4.4"/><circle cx="17.4" cy="10.4" r="4.4"/><circle cx="15.3" cy="16.7" r="4.4"/><circle cx="8.7" cy="16.7" r="4.4"/><circle cx="6.6" cy="10.4" r="4.4"/></g><circle cx="12" cy="12" r="3" fill="#fff"/>'],
  eclair: ['#ffb800', '<path d="M13.5 2 4.5 13.5h6L9.5 22l10-12h-6.5z"/>'],
  nuage: ['#3b8cff', '<path d="M7 19a5 5 0 0 1-.6-9.96A6 6 0 0 1 17.8 9.6 4.75 4.75 0 0 1 17.5 19z"/>'],
  carre: ['#ff4b3e', '<rect x="3" y="3" width="18" height="18" rx="5.5"/><path d="m10 8.5-3.3 3.5L10 15.5M14 8.5l3.3 3.5-3.3 3.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'],
  feuille: ['#4db533', '<path d="M4 20C2 9 9 3 21 3c0 12-6 19-17 17z"/><path d="M4 20 13.5 10.5" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'],
  coeur: ['#f0356b', '<path d="M12 21C5 16 2 12.5 2 8.5A5.3 5.3 0 0 1 12 6a5.3 5.3 0 0 1 10 2.5C22 12.5 19 16 12 21z"/>'],
  etoile: ['#ff8a1f', '<path d="m12 2 3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21.1l1.4-7L2 9.3l7-.8z" stroke="#ff8a1f" stroke-width="1.5" stroke-linejoin="round"/>'],
  lune: ['#8f73f5', '<path d="M20.5 14.5A9 9 0 1 1 10 3a7.5 7.5 0 0 0 10.5 11.5z"/>'],
};
const sym = (k, n = 22) => `<svg class="s" width="${n}" height="${n}" viewBox="0 0 24 24" fill="${(SYM[k] || SYM.fleur)[0]}" aria-hidden="true">${(SYM[k] || SYM.fleur)[1]}</svg>`;
const REACT = ['coeur', 'etoile', 'eclair', 'fleur'], SAY = { coeur: 'J’aime', etoile: 'Bien vu', eclair: 'Efficace', fleur: 'Mignon' };

const KEY = 'astra-chat-1';
const seed = () => ({
  cur: 'general',
  rooms: [
    { id: 'general', name: 'général', s: 'fleur', who: WHO.map((w) => w.id) },
    { id: 'idees', name: 'idées', s: 'eclair', who: ['zest', 'abel', 'brume'] },
    { id: 'ecriture', name: 'écriture', s: 'lune', who: ['brume', 'coco', 'pouf'] },
    { id: 'code', name: 'code', s: 'carre', who: ['tuile', 'abel'] },
    { id: 'cuisine', name: 'cuisine', s: 'feuille', who: ['nilo', 'coco', 'zest'] },
    { id: 'voyages', name: 'voyages', s: 'nuage', who: ['lagon', 'abel', 'nilo'] },
    { id: 'sorties', name: 'sorties', s: 'etoile', who: ['cora', 'lagon', 'zest'] },
  ],
  msgs: { general: [
    { w: 'me', t: 'On est six ce soir, j’ai des pâtes, des courgettes et du citron. Je fais quoi ?', x: 1 },
    { w: 'nilo', t: 'Pâtes courgette-citron. Râpe les courgettes, fais-les fondre 10 minutes à l’huile avec de l’ail, puis ajoute le zeste, un peu de jus et une louche d’eau de cuisson.', x: 1, r: ['coeur'] },
    { w: 'abel', t: 'Pour six, comptez **600 g de pâtes** et quatre courgettes. Cinq, si Zest vient.', x: 1 },
  ] },
  draft: {},
});

let S, ai, ctl, busy = null, bad = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const room = () => S.rooms.find((r) => r.id === S.cur);
const here = () => room() || { id: S.cur, dm: 1, name: W[S.cur.slice(3)].name, who: [S.cur.slice(3)] };
const list = (id) => (S.msgs[id] ??= []);

// Mise en forme légère : gras, code, listes. Tout le texte est échappé d'abord.
function md(s) {
  const inl = (x) => esc(x).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/@([A-Za-zÀ-ÿ]+)/g, (m, n) => (WHO.some((w) => w.name.toLowerCase() === n.toLowerCase()) ? `<mark>${m}</mark>` : m));
  return s.split(/```/).map((b, i) => {
    if (i % 2) return `<pre><code>${esc(b.replace(/^[\w+-]*\n/, '').replace(/\n$/, ''))}</code></pre>`;
    return b.trim().split(/\n{2,}/).filter(Boolean).map((p) => {
      let h = '', tag = '', buf = [];
      const flush = () => { if (buf.length) h += tag ? `<${tag}>${buf.map((l) => `<li>${l}</li>`).join('')}</${tag}>` : `<p>${buf.join('<br>')}</p>`; buf = []; };
      for (const l of p.split('\n')) {
        const u = l.match(/^\s*[-*•]\s+(.*)/), o = l.match(/^\s*\d+[.)]\s+(.*)/), t = u ? 'ul' : o ? 'ol' : '';
        if (t !== tag) { flush(); tag = t; }
        buf.push(inl((u || o)?.[1] ?? l.replace(/^#+\s*/, '')));
      }
      flush(); return h;
    }).join('');
  }).join('');
}
const time = (d) => (d ? new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '');

function mhtml(m, i) {
  if (m.w === 'me') return `<div class="me"><div class="t">${md(m.t)}</div></div>`;
  const w = W[m.w]; if (!w) return '';
  const reacts = i < 0 ? '' : `<div class="r">${REACT.map((k) => { const on = m.r?.includes(k); return `<button data-i="${i}" data-k="${k}" class="${on ? 'on' : ''}" aria-pressed="${!!on}" aria-label="${SAY[k]}" title="${SAY[k]}">${sym(k, 18)}</button>`; }).join('')}</div>`;
  return `<article class="m">${img(w.id)}<div><b class="n">${w.name}</b><time>${time(m.d)}</time><div class="t">${md(m.t)}</div>${reacts}</div></article>`;
}
function side() {
  $('rooms').innerHTML = S.rooms.map((r) => `<button class="row" data-go="${esc(r.id)}" aria-current="${r.id === S.cur}">${sym(r.s)}<span>${esc(r.name)}</span></button>`).join('');
  $('dms').innerHTML = WHO.map((w) => `<button class="row" data-go="dm-${w.id}" aria-current="${'dm-' + w.id === S.cur}">${img(w.id)}<span>${w.name}<small>${w.job}</small></span></button>`).join('');
}
function crew() {
  const h = here(), t = busy?.room === S.cur ? busy.talk : [];
  if ($('crew').dataset.r !== S.cur + h.who) {
    $('crew').dataset.r = S.cur + h.who;
    $('crew').innerHTML = h.who.map((id) => `<button type="button" data-w="${id}" aria-label="Appeler ${W[id].name}" title="${W[id].name}, ${W[id].job}">${img(id)}</button>`).join('');
  }
  for (const b of $('crew').children) b.className = t.includes(b.dataset.w) ? 'talk' : '';
}
const HERO = '<figure class="hero"><img src="img/banner.webp" width="1500" height="640" alt="La bande d’Astra au complet sous le nom astra qui brille"></figure>';
function log(stick = 1) {
  const h = here(), L = list(S.cur), b = busy?.room === S.cur ? busy : null, demo = L.some((m) => m.x);
  let x = '';
  if (!h.dm && (demo || (!L.length && !b))) x += HERO;
  if (demo) x += '<p class="note">Conversation d’exemple</p>';
  if (!L.length && !b) x += `<div class="empty">${h.dm ? img(h.who[0]).replace('<img', '<img width="170"') : ''}<h2>${esc(h.name)}</h2><p>${h.dm ? `${h.name}, c’est ${W[h.who[0]].job}. Écris-lui, ça reste entre vous.` : 'Personne n’a encore parlé ici. Lance un sujet.'}</p></div>`;
  x += L.map(mhtml).join('');
  if (b) x += b.out.map((m) => mhtml(m, -1)).join('');
  if (bad?.room === S.cur) x += `<div class="err" role="alert"><span>${esc(bad.msg)}</span>${bad.retry ? '<button id="again">Réessayer</button>' : ''}</div>`;
  $('msgs').innerHTML = x;
  if (stick) $('log').scrollTop = 1e9;
}
function head() {
  const h = here();
  $('hs').innerHTML = h.dm ? img(h.who[0]).replace('<img', '<img width="42" height="42"') : sym(h.s, 26);
  $('ht').textContent = h.name;
  $('hp').textContent = h.dm ? W[h.who[0]].job : h.who.map((i) => W[i].name).join(', ');
  $('edit').hidden = !!h.dm; $('clear').disabled = !!busy;
  $('q').placeholder = h.dm ? `Écrire à ${h.name}` : `Écrire dans ${h.name}`;
  btn();
}
function btn() {
  const on = !!busy, q = $('q');
  $('go').textContent = on ? 'Stop' : 'Envoyer'; $('go').disabled = !on && !q.value.trim();
  q.style.height = '42px'; q.style.height = Math.min(160, q.scrollHeight) + 'px';
}
function draw() { side(); head(); crew(); log(); }
function go(id) { S.draft[S.cur] = $('q').value; S.cur = id; $('q').value = S.draft[id] || ''; document.body.classList.remove('open'); save(); draw(); }

// Deux façons d'obtenir une réponse : sur le site, le serveur (/api/chat) ;
// dans un artefact Claude, la page demande directement à Claude.
async function reply(h, L, signal, onText) {
  const msgs = L.slice(-24).map(({ w, t }) => ({ w, t }));
  if (window.claude?.use) {
    ai ??= await Promise.race([window.claude.use('sample'), new Promise((r) => setTimeout(r, 20000, null))]);
    if (!ai) throw { msg: 'La bande ne peut pas répondre ici. Ouvre la page sur claude.ai en étant connecté.' };
    const p = buildPrompt({ name: h.name, dm: !!h.dm }, h.who, msgs);
    try { return (await ai(p.system + '\n\n' + p.user, { signal, cache: false, onText: ({ text }) => onText(text) })).text; }
    catch (e) {
      throw { text: e?.text, msg: e?.code === 'not_granted' ? 'Il faut autoriser la page à utiliser Claude pour que la bande réponde.'
        : e?.code === 'rate_limited' ? 'Trop de messages d’un coup. Attends un peu.' : 'La réponse n’est pas arrivée.' };
    }
  }
  let r;
  try { r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, signal, body: JSON.stringify({ room: { name: h.name, dm: !!h.dm }, who: h.who, messages: msgs }) }); }
  catch { throw { msg: 'Impossible de joindre le serveur. Vérifie ta connexion.' }; }
  if (!r.ok) { const j = await r.json().catch(() => null); throw { msg: j?.error?.message || 'La réponse n’est pas arrivée.', retry: r.status !== 503 }; }
  const rd = r.body.getReader(), dec = new TextDecoder(); let full = '';
  try { for (;;) { const { done, value } = await rd.read(); if (done) break; full += dec.decode(value, { stream: true }); onText(full); } }
  catch { throw { text: full, msg: 'La réponse a été coupée.' }; }
  return full;
}
async function ask() {
  const h = here(), id = h.id, L = list(id);
  const call = buildPrompt({ name: h.name, dm: !!h.dm }, h.who, L.slice(-1)).call;
  bad = null; ctl = new AbortController();
  busy = { room: id, out: [], talk: call.length ? call : h.dm ? h.who : [] };
  head(); crew(); log();
  let full = '';
  const show = (text) => {
    if (!text.includes('[[') && text.length < 40) return;
    full = text; busy.out = parse(text, h.who); if (busy.out.length) busy.talk = [busy.out.at(-1).w];
    if (S.cur === id) { const e = $('log'), st = e.scrollHeight - e.scrollTop - e.clientHeight < 90; crew(); log(st); }
  };
  try { full = await reply(h, L, ctl.signal, show); if (!parse(full, h.who).length) bad = { room: id, msg: 'Pas de réponse cette fois.', retry: 1 }; }
  catch (e) { if (e?.text) full = e.text; if (!ctl.signal.aborted) bad = { room: id, msg: e?.msg || 'La réponse n’est pas arrivée.', retry: e?.retry ?? 1 }; }
  const d = Date.now(), out = parse(full, h.who);
  if (out.length && bad?.room === id) bad.retry = 0;
  if (h.dm || S.rooms.some((r) => r.id === id)) list(id).push(...out.map((o) => ({ ...o, d })));
  busy = null; save(); head(); crew(); log();
}
function send() {
  const t = $('q').value.trim(); if (!t || busy) return;
  list(S.cur).push({ w: 'me', t, d: Date.now() }); $('q').value = ''; S.draft[S.cur] = ''; save(); ask();
}

// Créer ou modifier un salon
let ed = null;
function open(r) {
  ed = r; $('dt').textContent = r ? 'Modifier le salon' : 'Nouveau salon'; $('dn').value = r?.name || '';
  $('del').hidden = !r || S.rooms.length < 2; $('ok').textContent = r ? 'Enregistrer' : 'Créer';
  $('ds').innerHTML = Object.keys(SYM).map((k, i) => `<label><input type="radio" name="s" value="${k}" aria-label="${k}" ${(r ? r.s === k : !i) ? 'checked' : ''}>${sym(k, 24)}</label>`).join('');
  $('dw').innerHTML = WHO.map((w) => `<label><input type="checkbox" name="w" value="${w.id}" ${!r || r.who.includes(w.id) ? 'checked' : ''}>${img(w.id)}${w.name}</label>`).join('');
  $('dw').previousElementSibling.textContent = 'Qui est dedans';
  $('dlg').showModal();
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  if (d.go) go(d.go);
  else if (d.w) { const q = $('q'), n = '@' + W[d.w].name + ' '; if (!q.value.includes(n.trim())) q.value = n + q.value; q.focus(); S.draft[S.cur] = q.value; btn(); }
  else if (d.k) { const m = list(S.cur)[d.i], r = (m.r ??= []), j = r.indexOf(d.k); j < 0 ? r.push(d.k) : r.splice(j, 1); save(); t.classList.toggle('on', j < 0); t.setAttribute('aria-pressed', j < 0); }
  else if (t.id === 'again') ask();
});
$('add').onclick = () => open(); $('edit').onclick = () => open(room()); $('no').onclick = () => $('dlg').close();
$('clear').onclick = () => {
  if (busy) return; const b = $('clear');
  if (b.dataset.s) { S.msgs[S.cur] = []; bad = null; save(); log(); b.textContent = 'Vider'; delete b.dataset.s; }
  else { b.dataset.s = 1; b.textContent = 'Vraiment ?'; setTimeout(() => { b.textContent = 'Vider'; delete b.dataset.s; }, 3000); }
};
$('del').onclick = () => {
  if (busy?.room === ed.id) ctl.abort();
  S.rooms = S.rooms.filter((r) => r !== ed); delete S.msgs[ed.id]; $('dlg').close(); $('q').value = ''; S.cur = S.rooms[0].id; save(); draw();
};
$('df').onsubmit = (e) => {
  e.preventDefault();
  const f = new FormData(e.target), name = $('dn').value.trim(), who = f.getAll('w'); if (!name) return;
  if (!who.length) { $('dw').querySelector('input').focus(); $('dw').previousElementSibling.textContent = 'Choisis au moins une personne'; return; }
  $('dlg').close();
  if (ed) { Object.assign(ed, { name, s: f.get('s'), who }); save(); draw(); }
  else { const id = 's' + Date.now(); S.rooms.push({ id, name, s: f.get('s'), who }); go(id); }
};
$('f').onsubmit = (e) => { e.preventDefault(); busy ? ctl.abort() : send(); };
$('q').oninput = () => { S.draft[S.cur] = $('q').value; save(); btn(); };
$('q').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
$('menu').onclick = () => document.body.classList.add('open'); $('shade').onclick = () => document.body.classList.remove('open');
addEventListener('keydown', (e) => { if (e.key === 'Escape') document.body.classList.remove('open'); });

const start = (d) => {
  try { S = d?.S || JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!S?.rooms?.length) S = seed();
  S = structuredClone(S); S.draft ??= {}; S.msgs ??= {};
  for (const r of S.rooms) r.who = (r.who || []).filter((i) => W[i]);
  S.rooms = S.rooms.filter((r) => r.who.length); if (!S.rooms.length) S = seed();
  if (!room() && !W[S.cur?.slice(3)]) S.cur = S.rooms[0].id;
  $('q').value = S.draft[S.cur] || ''; draw();
};
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ S }));
hot?.ready ? hot.ready(start) : start(hot?.data);
