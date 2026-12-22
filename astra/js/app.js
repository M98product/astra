// Astra: the chat. All state (channels, messages) stays in the browser.
import { WHO, W, buildPrompt, parse, coin } from './crew.js';

const $ = (i) => document.getElementById(i);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const img = (id, a = '') => `<img src="img/${id}.webp" alt="${a}">`;

// The little symbols for channels and reactions
const SYM = {
  fleur: ['#ff7fb6', '<g><circle cx="12" cy="6.4" r="4.4"/><circle cx="17.4" cy="10.4" r="4.4"/><circle cx="15.3" cy="16.7" r="4.4"/><circle cx="8.7" cy="16.7" r="4.4"/><circle cx="6.6" cy="10.4" r="4.4"/></g><circle cx="12" cy="12" r="3" fill="#fff"/>'],
  eclair: ['#ffb800', '<path d="M13.5 2 4.5 13.5h6L9.5 22l10-12h-6.5z"/>'],
  nuage: ['#3b8cff', '<path d="M7 19a5 5 0 0 1-.6-9.96A6 6 0 0 1 17.8 9.6 4.75 4.75 0 0 1 17.5 19z"/>'],
  carre: ['#ff4b3e', '<rect x="3" y="3" width="18" height="18" rx="5.5"/><path d="m10 8.5-3.3 3.5L10 15.5M14 8.5l3.3 3.5-3.3 3.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'],
  feuille: ['#4db533', '<path d="M4 20C2 9 9 3 21 3c0 12-6 19-17 17z"/><path d="M4 20 13.5 10.5" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'],
  coeur: ['#f0356b', '<path d="M12 21C5 16 2 12.5 2 8.5A5.3 5.3 0 0 1 12 6a5.3 5.3 0 0 1 10 2.5C22 12.5 19 16 12 21z"/>'],
  etoile: ['#ff8a1f', '<path d="m12 2 3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21.1l1.4-7L2 9.3l7-.8z" stroke="#ff8a1f" stroke-width="1.5" stroke-linejoin="round"/>'],
  piece: ['#f5a700', '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M12 9v6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>'],
  lune: ['#8f73f5', '<path d="M20.5 14.5A9 9 0 1 1 10 3a7.5 7.5 0 0 0 10.5 11.5z"/>'],
};
const sym = (k, n = 22) => `<svg class="s" width="${n}" height="${n}" viewBox="0 0 24 24" fill="${(SYM[k] || SYM.fleur)[0]}" aria-hidden="true">${(SYM[k] || SYM.fleur)[1]}</svg>`;
const REACT = ['coeur', 'etoile', 'eclair', 'fleur'], SAY = { coeur: 'Love', etoile: 'Good point', eclair: 'Useful', fleur: 'Cute' };

const KEY = 'astra-chat-2';
const seed = () => ({
  cur: 'general', auto: true,
  rooms: [
    { id: 'general', name: 'general', s: 'fleur', who: WHO.map((w) => w.id) },
    { id: 'astra', name: 'astra', s: 'piece', who: ['pouf', 'abel', 'tuile', 'zest'] },
    { id: 'ideas', name: 'ideas', s: 'eclair', who: ['zest', 'abel', 'brume'] },
    { id: 'writing', name: 'writing', s: 'lune', who: ['brume', 'coco', 'pouf'] },
    { id: 'code', name: 'code', s: 'carre', who: ['tuile', 'abel'] },
    { id: 'food', name: 'food', s: 'feuille', who: ['nilo', 'coco', 'zest'] },
    { id: 'travel', name: 'travel', s: 'nuage', who: ['lagon', 'abel', 'nilo'] },
    { id: 'music', name: 'music', s: 'etoile', who: ['cora', 'lagon', 'zest'] },
  ],
  msgs: { general: [
    { w: 'me', t: 'Six of us tonight. I have pasta, courgettes and a lemon. What do I make?', x: 1 },
    { w: 'nilo', t: 'Lemon courgette pasta. Grate the courgettes, melt them for 10 minutes in olive oil with garlic, then add the zest, a little juice and a ladle of pasta water.', x: 1, r: ['coeur'] },
    { w: 'abel', t: 'For six, count **600 g of pasta** and four courgettes. Five if Zest is coming.', x: 1 },
  ] },
  draft: {},
});

let S, ai, ctl, busy = null, bad = null;
const save = () => { try { for (const k in S.msgs) if (S.msgs[k].length > 200) S.msgs[k] = S.msgs[k].slice(-200); localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const room = () => S.rooms.find((r) => r.id === S.cur);
const here = () => room() || { id: S.cur, dm: 1, name: W[S.cur.slice(3)].name, who: [S.cur.slice(3)] };
const list = (id) => (S.msgs[id] ??= []);

// Light formatting: bold, code, lists. All text is escaped first.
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
const time = (d) => (d ? new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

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
    $('crew').innerHTML = h.who.map((id) => `<button type="button" data-w="${id}" aria-label="Call ${W[id].name}" title="${W[id].name}, ${W[id].job}">${img(id)}</button>`).join('');
  }
  const b = busy?.room === S.cur ? busy : null;
  for (const el of $('crew').children) el.className = !b ? '' : b.think ? (b.think === '?' || b.think === el.dataset.w ? 'ponder' : '') : t.includes(el.dataset.w) ? 'talk' : '';
}
const HERO = '<figure class="hero"><img src="img/banner.webp" width="1500" height="640" alt="The whole Astra crew under the name astra"></figure>';
function log(stick = 1) {
  const h = here(), L = list(S.cur), b = busy?.room === S.cur ? busy : null, demo = L.some((m) => m.x);
  let x = '';
  if (!h.dm && (demo || (!L.length && !b))) x += HERO;
  if (demo) x += '<p class="note">Sample conversation</p>';
  if (!L.length && !b) x += `<div class="empty">${h.dm ? img(h.who[0]).replace('<img', '<img width="170"') : ''}<h2>${esc(h.name)}</h2><p>${h.dm ? `${h.name} is the one for ${W[h.who[0]].job}. Say hi, it stays between you two.` : 'Nobody has talked here yet. Start something.'}</p></div>`;
  x += L.map(mhtml).join('');
  if (b) x += '<div id="stream"></div>';
  if (bad?.room === S.cur) x += `<div class="err" role="alert"><span>${esc(bad.msg)}</span>${bad.retry ? '<button id="again">Try again</button>' : ''}</div>`;
  $('msgs').innerHTML = x;
  if (b) paint();
  if (stick) $('log').scrollTop = 1e9;
}
// While a reply is being revealed, only the nodes that change are touched: no flicker, and new messages slide in.
const node = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };
const thinking = (w) => `<div class="m think in">${W[w] ? img(w) : '<span class="who"></span>'}<div><b class="n">${W[w] ? W[w].name : 'The crew'}</b><span class="mut"> is thinking</span><span class="dots"><i></i><i></i><i></i></span></div></div>`;
function paint() {
  const box = $('stream'); if (!box || !busy) return;
  let th = box.querySelector(':scope > .think');
  const nodes = [...box.children].filter((n) => n !== th);
  while (nodes.length > busy.out.length) nodes.pop().remove();
  busy.out.forEach((m, i) => {
    let n = nodes[i];
    if (!n || n._w !== m.w) { const e = node(mhtml(m, -1)); e.classList.add('in'); e._w = m.w; n ? n.replaceWith(e) : box.insertBefore(e, th); nodes[i] = n = e; }
    if (n._t !== m.t) { n._t = m.t; n.querySelector('.t').innerHTML = md(m.t); }
  });
  const who = busy.think;
  if (!who) { th?.remove(); return; }
  if (!th || th._w !== who) { const e = node(thinking(who)); e._w = who; th ? th.replaceWith(e) : box.append(e); }
}
function head() {
  const h = here();
  $('hs').innerHTML = h.dm ? img(h.who[0]).replace('<img', '<img width="42" height="42"') : sym(h.s, 26);
  $('ht').textContent = h.name;
  $('hp').textContent = h.dm ? W[h.who[0]].job : h.who.map((i) => W[i].name).join(', ');
  $('edit').hidden = !!h.dm; $('clear').disabled = !!busy;
  $('q').placeholder = h.dm ? `Message ${h.name}` : `Message #${h.name}`;
  btn();
}
function btn() {
  const on = !!busy, q = $('q');
  $('go').textContent = on ? 'Stop' : 'Send'; $('go').disabled = !on && !q.value.trim();
  q.style.height = '42px'; q.style.height = Math.min(160, q.scrollHeight) + 'px';
}
function draw() { side(); head(); crew(); log(); }
function go(id) { S.draft[S.cur] = $('q').value; S.cur = id; $('q').value = S.draft[id] || ''; document.body.classList.remove('open'); save(); draw(); plan(7000); }

// Two ways to get a reply: on the site, the server (/api/chat);
// inside a Claude artifact, the page asks Claude directly.
const ART = !!window.claude?.use;
let granted = false;
async function reply(h, L, signal, onText, auto) {
  const msgs = L.slice(-24).map(({ w, t }) => ({ w, t }));
  if (ART) {
    ai ??= await Promise.race([window.claude.use('sample'), new Promise((r) => setTimeout(r, 20000, null))]);
    if (!ai) throw { msg: 'The crew can’t answer here. Open the page on claude.ai while signed in.' };
    const p = buildPrompt({ name: h.name, dm: !!h.dm }, h.who, msgs, { auto });
    try { const res = await ai(p.system + '\n\n' + p.user, { signal, cache: false, onText: ({ text }) => onText(text) }); granted = true; return res.text; }
    catch (e) {
      throw { text: e?.text, msg: e?.code === 'not_granted' ? 'Allow the page to use Claude so the crew can answer.'
        : e?.code === 'rate_limited' ? 'Too many messages at once. Give it a moment.' : 'The reply didn’t arrive.' };
    }
  }
  let r;
  try { r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, signal, body: JSON.stringify({ room: { name: h.name, dm: !!h.dm }, who: h.who, messages: msgs, auto: !!auto }) }); }
  catch { throw { msg: 'Can’t reach the server. Check your connection.' }; }
  if (!r.ok) { const j = await r.json().catch(() => null); throw { msg: j?.error?.message || 'The reply didn’t arrive.', retry: r.status !== 503 }; }
  const rd = r.body.getReader(), dec = new TextDecoder(); let full = '';
  try { for (;;) { const { done, value } = await rd.read(); if (done) break; full += dec.decode(value, { stream: true }); onText(full); } }
  catch { throw { text: full, msg: 'The reply was cut off.' }; }
  return full;
}
// auto = nobody asked: the crew chats on its own, and a failure stays silent.
// The text arrives fast. It is revealed at a steady pace, with a pause to think before each speaker.
async function ask(auto = false) {
  const h = here(), id = h.id, L = list(id);
  const call = auto ? [] : buildPrompt({ name: h.name, dm: !!h.dm }, h.who, L.slice(-1)).call;
  const first = call[0] || (h.dm ? h.who[0] : null);
  bad = null; ctl = new AbortController();
  busy = { room: id, out: [], think: first || '?', talk: [] };
  head(); crew(); log(auto ? near() : 1);
  let target = '', done = false, err = null;
  reply(h, L, ctl.signal, (t) => { target = t; }, auto)
    .then((t) => { target = t; }, (e) => { err = e; if (e?.text) target = e.text; })
    .finally(() => { done = true; });
  let idx = 0, chars = 0, hold = performance.now() + 600;
  await new Promise((res) => {
    const step = () => {
      if (ctl.signal.aborted) return res();
      const now = performance.now(), all = parse(target, h.who), cur = all[idx];
      if (!cur) { if (done) return res(); }
      else if (now >= hold) {
        if (chars < cur.t.length) {
          chars = Math.min(cur.t.length, chars + Math.max(3, Math.ceil((cur.t.length - chars) / 45)));
          const sp = cur.t.indexOf(' ', chars); if (sp > 0 && sp - chars < 9) chars = sp;
        } else if (idx < all.length - 1) { idx++; chars = 0; hold = now + 700 + Math.random() * 500; }
        else if (done) return res();
      }
      const now2 = all[idx];
      busy.out = all.slice(0, idx).concat(now2 && chars ? [{ w: now2.w, t: now2.t.slice(0, chars) }] : []);
      busy.think = !now2 ? first || '?' : chars ? null : now2.w;
      busy.talk = now2 ? [now2.w] : [];
      if (S.cur === id) { const st = near(); crew(); paint(); if (st) $('log').scrollTop = 1e9; }
      setTimeout(step, 33);
    };
    step();
  });
  const stopped = ctl.signal.aborted;
  const out = stopped ? busy.out.filter((o) => o.t.trim()) : parse(target, h.who);
  const failed = !!err || !out.length;
  if (!stopped && !auto) {
    if (err) bad = { room: id, msg: err.msg || 'The reply didn’t arrive.', retry: out.length ? 0 : err.retry ?? 1 };
    else if (!out.length) bad = { room: id, msg: 'No reply this time.', retry: 1 };
  }
  const d = Date.now(), st = S.cur !== id || near();
  if (h.dm || S.rooms.some((r) => r.id === id)) list(id).push(...out.map((o) => ({ ...o, d })));
  busy = null; save(); head(); crew(); log(auto ? st : 1);
  if (auto && failed) LIVE.n = LIVE.max; // stop quietly until the person does something
  plan();
}
const near = () => { const e = $('log'); return e.scrollHeight - e.scrollTop - e.clientHeight < 120 ? 1 : 0; };
function send() {
  const t = $('q').value.trim(); if (!t || busy) return;
  LIVE.n = 0; list(S.cur).push({ w: 'me', t, d: Date.now() }); $('q').value = ''; S.draft[S.cur] = ''; save(); ask();
  [...document.querySelectorAll('#msgs .me')].at(-1)?.classList.add('in');
}

// The crew chats on its own: in a channel, when the tab is visible and nobody is typing.
// It stops after a few rounds without any sign of life, so an idle tab doesn't run forever.
const LIVE = { n: 0, max: ART ? 3 : 8, t: 0 };
function plan(ms) {
  clearTimeout(LIVE.t);
  if (S.auto === false) return;
  LIVE.t = setTimeout(tick, ms ?? 16000 + Math.random() * 14000);
}
function tick() {
  const h = here();
  if (busy || document.hidden || h.dm || LIVE.n >= LIVE.max || $('q').value.trim() || $('dlg').open || (ART && !granted)) return plan();
  LIVE.n++; ask(true);
}
for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, () => { LIVE.n = 0; }, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) plan(6000); });

// The coin: contract address pill (top right), ticker, link.
const C = coin();
const short = (a) => (a.length > 13 ? a.slice(0, 4) + '…' + a.slice(-4) : a);
function coinUI() {
  const b = $('ca');
  b.textContent = C.ca ? 'CA · ' + short(C.ca) : 'CA · soon';
  b.disabled = !C.ca; b.title = C.ca ? 'Copy the contract address' : 'Contract address coming soon';
  $('tick').textContent = C.ticker ? '$' + C.ticker : '';
  const a = $('buy'); a.hidden = !C.buyUrl; if (C.buyUrl) { a.href = C.buyUrl; a.textContent = C.buyLabel; }
}
$('ca').onclick = async () => {
  if (!C.ca) return; const b = $('ca');
  try { await navigator.clipboard.writeText(C.ca); b.textContent = 'Copied'; } catch { b.textContent = C.ca; }
  setTimeout(coinUI, 1800);
};

// Create or edit a channel
let ed = null;
function open(r) {
  ed = r; $('dt').textContent = r ? 'Edit channel' : 'New channel'; $('dn').value = r?.name || '';
  $('del').hidden = !r || S.rooms.length < 2; $('ok').textContent = r ? 'Save' : 'Create';
  $('ds').innerHTML = Object.keys(SYM).map((k, i) => `<label><input type="radio" name="s" value="${k}" aria-label="${k}" ${(r ? r.s === k : !i) ? 'checked' : ''}>${sym(k, 24)}</label>`).join('');
  $('dw').innerHTML = WHO.map((w) => `<label><input type="checkbox" name="w" value="${w.id}" ${!r || r.who.includes(w.id) ? 'checked' : ''}>${img(w.id)}${w.name}</label>`).join('');
  $('dw').previousElementSibling.textContent = 'Who’s in';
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
  const reset = () => { b.classList.remove('sure'); b.title = 'Clear messages'; b.setAttribute('aria-label', 'Clear messages'); };
  if (b.classList.contains('sure')) { S.msgs[S.cur] = []; bad = null; save(); log(); reset(); }
  else { b.classList.add('sure'); b.title = 'Click again to clear'; b.setAttribute('aria-label', 'Click again to clear this conversation'); setTimeout(reset, 3000); }
};
$('del').onclick = () => {
  if (busy?.room === ed.id) ctl.abort();
  S.rooms = S.rooms.filter((r) => r !== ed); delete S.msgs[ed.id]; $('dlg').close(); $('q').value = ''; S.cur = S.rooms[0].id; save(); draw();
};
$('df').onsubmit = (e) => {
  e.preventDefault();
  const f = new FormData(e.target), name = $('dn').value.trim(), who = f.getAll('w'); if (!name) return;
  if (!who.length) { $('dw').querySelector('input').focus(); $('dw').previousElementSibling.textContent = 'Pick at least one character'; return; }
  $('dlg').close();
  if (ed) { Object.assign(ed, { name, s: f.get('s'), who }); save(); draw(); }
  else { const id = 's' + Date.now(); S.rooms.push({ id, name, s: f.get('s'), who }); go(id); }
};
$('f').onsubmit = (e) => { e.preventDefault(); busy ? ctl.abort() : send(); };
$('q').oninput = () => { S.draft[S.cur] = $('q').value; save(); btn(); };
$('q').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };
$('live').onchange = () => { S.auto = $('live').checked; LIVE.n = 0; save(); S.auto ? plan(4000) : clearTimeout(LIVE.t); };
$('menu').onclick = () => document.body.classList.add('open'); $('shade').onclick = () => document.body.classList.remove('open');
addEventListener('keydown', (e) => { if (e.key === 'Escape') document.body.classList.remove('open'); });

const start = (d) => {
  try { S = d?.S || JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!S?.rooms?.length) S = seed();
  S = structuredClone(S); S.draft ??= {}; S.msgs ??= {};
  for (const r of S.rooms) r.who = (r.who || []).filter((i) => W[i]);
  S.rooms = S.rooms.filter((r) => r.who.length); if (!S.rooms.length) S = seed();
  if (!room() && !W[S.cur?.slice(3)]) S.cur = S.rooms[0].id;
  $('q').value = S.draft[S.cur] || ''; $('live').checked = S.auto !== false; coinUI(); draw(); plan(ART ? undefined : 5000);
};
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ S }));
hot?.ready ? hot.ready(start) : start(hot?.data);
