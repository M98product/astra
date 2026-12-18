// Astra Sentinel — the wallet app. Keys are generated, encrypted and used only in this browser.
/* global ethers, qrcode, Vault, Demo, toast */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '');
  const NETS = {
    testnet: { key: 'testnet', id: 46630, name: 'Robinhood Chain Testnet', explorer: 'https://explorer.testnet.chain.robinhood.com' },
    mainnet: { key: 'mainnet', id: 4663, name: 'Robinhood Chain', explorer: 'https://robinhoodchain.blockscout.com' },
  };
  const PATHS = ["m/44'/60'/0'/0/0", "m/44'/60'/0'/0/1"];
  const CONFIRM_WORDS = 'SIGN ANYWAY';
  const fmt = (wei, d = 4) => { try { const n = Number(ethers.formatEther(BigInt(wei || 0))); return n.toLocaleString('en-US', { maximumFractionDigits: d }); } catch { return '0'; } };
  const ago = (t) => { const s = Math.max(1, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`; };

  // ---------------- state ----------------
  const S = {
    demo: new URLSearchParams(location.search).has('demo'),
    screen: 'boot', tab: 'home',
    V: null,           // persisted vault (public data + encrypted phrase)
    signers: null,     // unlocked HD wallets (memory only)
    create: null,      // creation flow scratch
    ai: false,
    acct: {},          // address -> {balance, nonce, txs}
    q: {},             // address -> quantum result
    send: { from: 0, to: '', amount: '', data: '' },
    result: null, explain: null, busy: false, sent: null,
    chat: [], chatBusy: false,
    feed: [], stats: { analysed: 0, blocked: 0, saved: 0 },
  };
  const net = () => NETS[(S.V && S.V.net) || 'testnet'];
  const accounts = () => (S.demo ? Demo.accounts : (S.V ? S.V.accounts : []));
  const known = () => (S.demo ? Demo.known : (S.V && S.V.known) || []);
  const persist = () => { if (!S.demo) Vault.save(S.V); };

  const api = async (op, { query = {}, body } = {}) => {
    const qs = new URLSearchParams({ net: net().key, ...query }).toString();
    const r = await fetch(`/api/${op}?${qs}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ net: net().key, ...body }) } : {});
    const j = await r.json().catch(() => ({ ok: false, error: { message: `Error ${r.status}` } }));
    if (!j.ok) { const e = new Error((j.error && j.error.message) || 'Error'); e.code = j.error && j.error.code; throw e; }
    return j;
  };
  const provider = () => new ethers.JsonRpcProvider(`${location.origin}/api/rpc?net=${net().key}`, ethers.Network.from(net().id), { staticNetwork: true, batchMaxCount: 1 });

  const journal = (level, title, sub) => {
    const e = { t: Date.now(), level, title, sub };
    if (S.demo) { S.feed.unshift(e); S.feed = S.feed.slice(0, 30); return; }
    S.V.journal = [e, ...(S.V.journal || [])].slice(0, 60);
    const st = S.V.stats || (S.V.stats = { analysed: 0, blocked: 0 });
    if (title.startsWith('Analysis')) st.analysed++;
    persist();
  };

  // ---------------- header ----------------
  function chrome() {
    $('#demoPill').hidden = !S.demo;
    const inWallet = S.screen === 'wallet';
    $('#netPill').hidden = !inWallet;
    $('#netName').textContent = net().name;
    $('#lockBtn').hidden = !inWallet || S.demo;
  }
  $('#lockBtn').addEventListener('click', () => { S.signers = null; S.screen = 'lock'; render(); });

  // ---------------- screens ----------------
  const CUBE = '<svg viewBox="72 72 368 368" aria-hidden="true"><g fill="currentColor" stroke="currentColor" stroke-width="8" stroke-linejoin="round"><path d="M91.0 157.3 133.0 146.1 133.0 330.1 91.0 173.3Z"/><path d="M163.0 138.1 205.0 126.8 205.0 412.5 163.0 423.8Z"/><path d="M235.0 118.8 277.0 107.5 277.0 393.2 235.0 404.5Z"/><path d="M307.0 99.5 349.0 88.2 349.0 373.9 307.0 385.2Z"/><path d="M379.0 181.9 421.0 338.7 421.0 354.7 379.0 365.9Z"/></g></svg>';

  function vWelcome() {
    return `<section class="center">
      <div class="hero-mark">${CUBE}</div>
      <h1>Welcome to Astra Sentinel</h1>
      <p class="muted lead">A Robinhood Chain wallet guarded by an AI agent: every transaction is analysed before you sign it.</p>
      <div class="choice">
        <button class="choice-card" data-act="start-create">
          <span class="k">Recommended</span><b>Create my wallet</b>
          <span class="muted">A fresh Robinhood Chain address, generated on this device. One minute.</span><span class="go">→</span>
        </button>
        <a class="choice-card" href="/app?demo=1">
          <span class="k">Risk-free</span><b>Try the demo</b>
          <span class="muted">A fictional wallet and simulated attacks in real time.</span><span class="go">→</span>
        </a>
      </div>
      <p class="fine">Astra will never ask for your recovery phrase. Importing an existing wallet is deliberately not offered: a fresh wallet starts clean.</p>
    </section>`;
  }

  function vCreate() {
    const c = S.create;
    const steps = ['Password', 'Phrase', 'Verify'];
    const head = `<ol class="stepper">${steps.map((s, i) => `<li class="${i < c.step ? 'done' : i === c.step ? 'on' : ''}"><span>${i + 1}</span>${s}</li>`).join('')}</ol>`;
    if (c.step === 0) {
      return `<section class="panel narrow">${head}
        <h2>Create your wallet</h2>
        <p class="muted">The password encrypts your wallet on this device. It does not replace the recovery phrase.</p>
        <form id="fCreate" class="form" autocomplete="off">
          <fieldset class="seg"><legend>Network</legend>
            <label><input type="radio" name="net" value="testnet" ${c.net === 'testnet' ? 'checked' : ''}><span><b>Testnet</b><small>Chain ID 46630 · free test ETH</small></span></label>
            <label><input type="radio" name="net" value="mainnet" ${c.net === 'mainnet' ? 'checked' : ''}><span><b>Mainnet</b><small>Chain ID 4663 · real funds</small></span></label>
          </fieldset>
          <label class="field"><span>Password (10 characters minimum)</span><input type="password" name="p1" minlength="10" required autocomplete="new-password"></label>
          <label class="field"><span>Confirm password</span><input type="password" name="p2" minlength="10" required autocomplete="new-password"></label>
          <p class="err" id="cErr" hidden></p>
          <div class="row"><button type="button" class="btn ghost" data-act="back-welcome">Back</button><button class="btn primary" id="cGo">Generate my wallet</button></div>
        </form></section>`;
    }
    if (c.step === 1) {
      const words = c.phrase.split(' ');
      return `<section class="panel narrow">${head}
        <h2>Your recovery phrase</h2>
        <p class="muted">These 12 words are the only way to recover your wallet. Write them on paper, in order. Do not photograph them or send them to anyone.</p>
        <div class="words ${c.reveal ? '' : 'blur'}">${words.map((w, i) => `<span><i>${i + 1}</i>${esc(w)}</span>`).join('')}
          ${c.reveal ? '' : '<button class="btn ghost reveal" data-act="reveal">Show the words</button>'}</div>
        <label class="check"><input type="checkbox" id="wrote" ${c.wrote ? 'checked' : ''}><span>I have written my 12 words on paper, in order.</span></label>
        <div class="row"><button class="btn primary" data-act="to-verify" ${c.reveal && c.wrote ? '' : 'disabled'}>Continue</button></div>
      </section>`;
    }
    return `<section class="panel narrow">${head}
      <h2>Verify</h2>
      <p class="muted">Enter the requested words to confirm your backup.</p>
      <form id="fVerify" class="form" autocomplete="off">
        ${c.ask.map((i) => `<label class="field"><span>Word #${i + 1}</span><input name="w${i}" required spellcheck="false" autocapitalize="off"></label>`).join('')}
        <p class="err" id="vErr" hidden></p>
        <div class="row"><button type="button" class="btn ghost" data-act="back-words">See the words again</button><button class="btn primary">Activate Astra</button></div>
      </form></section>`;
  }

  function vLock() {
    return `<section class="panel narrow center-text">
      <div class="hero-mark sm">${CUBE}</div>
      <h2>Unlock</h2>
      <p class="muted mono">${esc(short(S.V.accounts[0].address))} · ${esc(net().name)}</p>
      <form id="fUnlock" class="form" autocomplete="off">
        <label class="field"><span>Password</span><input type="password" name="p" required autocomplete="current-password" autofocus></label>
        <p class="err" id="uErr" hidden></p>
        <button class="btn primary block" id="uGo">Unlock</button>
      </form>
      <button class="linkbtn" data-act="forget">Not my wallet / remove from this device</button>
    </section>`;
  }

  // ---------------- wallet ----------------
  const TABS = [
    ['home', 'Overview', '<path d="M3 11 12 4l9 7v9H3z"/>'],
    ['send', 'Send', '<path d="M4 12h15M13 6l6 6-6 6"/>'],
    ['receive', 'Receive', '<path d="M20 12H5M11 6l-6 6 6 6"/>'],
    ['analyze', 'Analyse', '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>'],
    ['core', 'Astra Core', '<path d="M4 5h16v11H9l-5 4V5Z"/>'],
    ['settings', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'],
  ];

  function vWallet() {
    const body = { home: tHome, send: tSend, receive: tReceive, analyze: tAnalyze, core: tCore, settings: tSettings }[S.tab]();
    return `<div class="shell">
      <nav class="side" aria-label="Sections">${TABS.map(([k, l, ic]) => `<button class="${S.tab === k ? 'on' : ''}" data-tab="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ic}</svg><span>${l}</span></button>`).join('')}
        <div class="side-foot"><span class="shield-on"><i></i>Shield active</span></div>
      </nav>
      <section class="content">${body}</section>
    </div>`;
  }

    const evRow = (e) => `<li class="ev ${e.level}"><span class="ic">${e.level === 'danger' ? '✕' : e.level === 'warn' ? '!' : '✓'}</span><div><b>${esc(e.title)}</b><small>${esc(e.sub || '')}</small></div><time>${esc(ago(e.t))}</time></li>`;

  function gauge(score, size = 'md') {
    const C = 326.7, off = C * (1 - (score ?? 0) / 100);
    const col = score == null ? '#2c2c2c' : score >= 70 ? '#4ade80' : score >= 45 ? '#fbbf24' : '#f87171';
    return `<div class="gauge ${size}"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="#1f1f1f" stroke-width="9"/><circle cx="60" cy="60" r="52" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${off}"/></svg><b>${score == null ? '–' : score}</b></div>`;
  }

  function tHome() {
    const accs = accounts();
    const stats = S.demo ? S.stats : { analysed: (S.V.stats && S.V.stats.analysed) || 0, blocked: (S.V.journal || []).filter((e) => e.level === 'danger').length };
    const feed = S.demo ? S.feed : (S.V.journal || []);
    const total = accs.reduce((s, a) => s + BigInt((S.acct[a.address] && S.acct[a.address].balance) || 0), 0n);
    const netErr = accs.some((a) => S.acct[a.address] && S.acct[a.address].err);
    const bal = (a) => { const x = S.acct[a.address]; return !x ? '…' : x.err ? 'unavailable' : fmt(x.balance) + ' ETH'; };
    const qTxt = (q) => !q ? 'Computing…' : q.err ? 'Unavailable' : q.nonce > 0 ? `Key exposed · ${q.nonce} signature${q.nonce > 1 ? 's' : ''}` : 'Public key hidden';
    const q0 = S.q[accs[0].address], q1 = S.q[accs[1].address];
    const txs = !S.demo && S.acct[accs[0].address] && S.acct[accs[0].address].txs;
    return `
      <div class="head"><div><p class="kicker">${esc(net().name)}</p><h1>Overview</h1></div>
        <div class="head-r"><button class="btn ghost sm" data-act="refresh">Refresh</button><button class="btn primary sm" data-tab="send">Send</button></div></div>
      <div class="grid">
        <article class="card span2 balance">
          <p class="lbl">Total balance</p>
          <p class="big">${netErr ? '—' : fmt(total, 5)} <span>ETH</span></p>${netErr ? `<p class="err small" style="margin:-12px 0 16px">${esc(net().name)} is not responding right now. Try Refresh.</p>` : ''}
          <div class="accts">${accs.map((a) => `<div class="acct"><div><b>${esc(a.label)}</b><button class="mono addr" data-copy="${esc(a.address)}" title="Copy">${esc(short(a.address))}</button></div><span class="mono">${bal(a)}</span></div>`).join('')}</div>
        </article>
        <article class="card shield">
          <p class="lbl">Astra shield</p>
          <div class="radar" aria-hidden="true"><i></i><i></i><i></i><span class="sweep"></span>${CUBE}</div>
          <div class="kpis"><div><b>${stats.analysed}</b><span>analysed</span></div><div><b>${stats.blocked}</b><span>blocked</span></div>${S.demo ? `<div><b>${stats.saved.toFixed(2)}</b><span>ETH protected</span></div>` : ''}</div>
        </article>
        <article class="card span2 qcard">
          <div class="qhead"><p class="lbl">Quantum readiness</p><button class="linkbtn" data-tab="receive">Vault address →</button></div>
          <div class="qrow">
            <div class="qacc">${gauge(q0 && q0.score)}<div><b>Main</b><p class="muted small">${qTxt(q0)}</p></div></div>
            <div class="qacc">${gauge(q1 && q1.score)}<div><b>Vault</b><p class="muted small">${qTxt(q1)}</p></div></div>
          </div>
          ${q0 && q0.tips ? `<p class="tip">${esc(q0.tips[0])}</p>` : ''}
        </article>
        <article class="card">
          <p class="lbl">Astra Core</p>
          <p class="core-say">${S.ai || S.demo ? 'Online. Ask about a transaction, an address or your score.' : 'Not configured on this server yet. The firewall still works: only the chat is unavailable.'}</p>
          <button class="btn ghost sm" data-tab="core">Talk to Astra Core</button>
        </article>
        <article class="card span3">
          <div class="qhead"><p class="lbl">${S.demo ? 'Threat feed · live' : 'Astra log'}</p>${S.demo ? '<span class="live">simulation</span>' : ''}</div>
          ${feed.length ? `<ul class="evs">${feed.slice(0, 8).map(evRow).join('')}</ul>` : '<p class="empty">No analysis yet. Every transaction you prepare will show up here with its verdict.</p>'}
        </article>
        ${!S.demo ? `<article class="card span3"><p class="lbl">On-chain activity · Main</p>${
          txs ? (txs.length ? `<ul class="txs">${txs.map((t) => `<li><a href="${net().explorer}/tx/${esc(t.hash)}" target="_blank" rel="noopener" class="mono">${esc(short(t.hash))}</a><span>${esc(t.method || (t.from && t.from.toLowerCase() === accs[0].address.toLowerCase() ? 'sent' : 'received'))}</span><span class="mono">${fmt(t.value)} ETH</span><span class="${t.ok ? 'ok' : 'ko'}">${t.ok ? 'ok' : 'failed'}</span></li>`).join('')}</ul>` : '<p class="empty">No transactions yet.</p>')
          : `<p class="empty">History unavailable right now. <a href="${net().explorer}/address/${esc(accs[0].address)}" target="_blank" rel="noopener">View on the explorer →</a></p>`}</article>` : ''}
      </div>`;
  }

  function findingsHTML(r) {
    return `<ul class="finds">${r.findings.map((f) => `<li class="${f.level}"><span class="lv">${f.level === 'danger' ? 'Risk' : f.level === 'warn' ? 'Caution' : 'Info'}</span><div><b>${esc(f.title)}</b><p>${esc(f.detail)}</p></div></li>`).join('')}</ul>`;
  }
  function verdictHTML(r, ctx) {
    const lvl = r.level;
    return `<article class="verdict ${lvl}">
      <div class="v-top">${gauge(r.score, 'sm')}<div><p class="kicker">${ctx}</p><h3>${lvl === 'danger' ? 'Transaction blocked' : lvl === 'warn' ? 'Caution' : 'All clear'}</h3><p>${esc(r.verdict)}</p></div></div>
      ${S.explain ? `<div class="explain"><span class="who">${S.explain.ai ? 'Astra Core' : 'Automatic summary'}</span><p>${esc(S.explain.text)}</p></div>` : (S.explainBusy ? '<div class="explain"><span class="who">Astra Core</span><p class="typing"><i></i><i></i><i></i></p></div>' : '')}
      ${findingsHTML(r)}
      ${r.facts ? `<dl class="facts">${r.facts.to ? `<div><dt>Destination</dt><dd class="mono">${esc(r.facts.to)}</dd></div>` : ''}<div><dt>Amount</dt><dd class="mono">${esc(r.facts.value)} ETH</dd></div>${r.facts.gas ? `<div><dt>Estimated gas</dt><dd class="mono">${esc(r.facts.gas)}</dd></div>` : ''}${r.facts.status ? `<div><dt>Status</dt><dd>${esc(r.facts.status)}</dd></div>` : ''}${r.decoded && r.decoded.fn ? `<div><dt>Function</dt><dd class="mono">${esc(r.decoded.fn)}</dd></div>` : ''}</dl>` : ''}
    </article>`;
  }

  function tSend() {
    const accs = accounts(), s = S.send, r = S.result;
    if (S.sent) {
      return `<div class="head"><div><p class="kicker">Send</p><h1>${S.demo ? 'Signed (demo)' : 'Transaction sent'}</h1></div></div>
        <article class="card done-card"><div class="ok-mark">✓</div>
        <p>${S.demo ? 'In the demo nothing is broadcast. In your real wallet the transaction would be signed on this device, then sent.' : 'Signed on this device and broadcast on ' + esc(net().name) + '.'}</p>
        <p class="mono small muted">${esc(S.sent.hash)}</p>
        <div class="row">${S.demo ? '' : `<a class="btn ghost" href="${net().explorer}/tx/${esc(S.sent.hash)}" target="_blank" rel="noopener">View on the explorer</a>`}<button class="btn primary" data-act="send-new">New transaction</button></div></article>`;
    }
    return `<div class="head"><div><p class="kicker">Send</p><h1>Send ETH</h1></div></div>
      ${S.demo ? `<div class="scen"><span class="muted small">Demo scenarios:</span>${Demo.scenarios.map((x) => `<button class="chip" data-scen="${x.id}">${esc(x.label)}</button>`).join('')}</div>` : ''}
      <div class="split">
        <form id="fSend" class="card form" autocomplete="off">
          <label class="field"><span>From</span><select name="from">${accs.map((a, i) => `<option value="${i}" ${+s.from === i ? 'selected' : ''}>${esc(a.label)} · ${esc(short(a.address))} · ${S.acct[a.address] && !S.acct[a.address].err ? fmt(S.acct[a.address].balance) + ' ETH' : '…'}</option>`).join('')}</select></label>
          <label class="field"><span>Destination</span><input name="to" class="mono" placeholder="0x…" value="${esc(s.to)}" spellcheck="false" autocapitalize="off" required></label>
          <label class="field"><span>Amount (ETH)</span><input name="amount" inputmode="decimal" placeholder="0.00" value="${esc(s.amount)}" required></label>
          ${s.data && s.data !== '0x' ? `<label class="field"><span>Data (calldata)</span><input name="data" class="mono" value="${esc(s.data)}" readonly></label>` : ''}
          <p class="err" id="sErr" hidden></p>
          <button class="btn primary block" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Astra is analysing…' : 'Analyse with Astra'}</button>
          <p class="fine">Nothing is signed at this step. Astra decodes, simulates and checks the transaction first.</p>
        </form>
        <div>${r ? verdictHTML(r, 'Pre-signature analysis') + signBox(r) : `<div class="card ghostcard"><div class="radar sm" aria-hidden="true"><i></i><i></i><span class="sweep"></span>${CUBE}</div><p class="muted">Astra's verdict will appear here before anything is signed.</p></div>`}</div>
      </div>`;
  }
  function signBox(r) {
    if (r.level === 'danger') {
      return `<div class="card sign danger"><p><b>Astra recommends cancelling.</b> To sign regardless, type <span class="mono">${CONFIRM_WORDS}</span>.</p>
        <input id="override" class="mono" autocomplete="off" spellcheck="false">
        <div class="row"><button class="btn primary" data-act="cancel-send">Cancel the transaction</button><button class="btn danger" data-act="sign" id="signBtn" disabled>Sign despite the risk</button></div></div>`;
    }
    return `<div class="card sign"><div class="row"><button class="btn ghost" data-act="cancel-send">Cancel</button><button class="btn primary" data-act="sign">${r.level === 'warn' ? 'I have checked, sign' : 'Sign and send'}</button></div></div>`;
  }

  function tReceive() {
    const accs = accounts();
    return `<div class="head"><div><p class="kicker">Receive</p><h1>Your addresses</h1></div></div>
      <div class="grid two">${accs.map((a, i) => {
        let qr = '';
        try { const q = qrcode(0, 'M'); q.addData(a.address); q.make(); qr = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); } catch {}
        const qq = S.q[a.address];
        return `<article class="card recv"><div class="recv-top"><div><p class="lbl">${esc(a.label)}</p><p class="muted small">${i === 0 ? 'For day-to-day activity.' : 'Never signs: its public key stays hidden. Ideal for holding.'}</p></div>${gauge(qq && qq.score, 'sm')}</div>
          <div class="qr">${qr}</div>
          <button class="addr-full mono" data-copy="${esc(a.address)}">${esc(a.address)}<span>Copy</span></button></article>`;
      }).join('')}</div>
      <p class="fine">Network: ${esc(net().name)} (chain ID ${net().id}). Only send assets from this network here.${net().key === 'testnet' ? ' Need test ETH? The faucet link is in the <a href="https://docs.robinhood.com/chain/connecting" target="_blank" rel="noopener">Robinhood Chain docs</a>.' : ''}</p>`;
  }

  function tAnalyze() {
    const r = S.aResult;
    return `<div class="head"><div><p class="kicker">Analyse</p><h1>Check a transaction</h1></div></div>
      <div class="split">
        <form id="fAnalyze" class="card form" autocomplete="off">
          <label class="field"><span>Transaction hash</span><input name="hash" class="mono" placeholder="0x… (66 characters)" spellcheck="false"></label>
          <p class="or">or a transaction to sign</p>
          <label class="field"><span>Contract or recipient address</span><input name="to" class="mono" placeholder="0x…" spellcheck="false"></label>
          <label class="field"><span>Data (calldata, optional)</span><textarea name="data" class="mono" rows="3" placeholder="0x095ea7b3…" spellcheck="false"></textarea></label>
          <p class="err" id="aErr" hidden></p>
          <button class="btn primary block" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Analysing…' : 'Analyse'}</button>
          <p class="fine">Handy when a site asks you to sign: copy the address and data it shows and check them here first.</p>
        </form>
        <div>${r ? verdictHTML(r, 'Analysis') : '<div class="card ghostcard"><p class="muted">Paste a hash or a transaction to get Astra\'s verdict.</p></div>'}</div>
      </div>`;
  }

  function tCore() {
    const msgs = S.chat.length ? S.chat : [{ role: 'assistant', content: 'Hi, I am Astra Core. I can explain a verdict, an address, an approval or your quantum score. I will never ask for your recovery phrase.' }];
    const sugg = ['Why was the last transaction blocked?', 'What is address poisoning?', 'What does my quantum score mean?'];
    return `<div class="head"><div><p class="kicker">Assistant</p><h1>Astra Core</h1></div>${S.demo ? '<span class="pill warn">demo replies</span>' : (S.ai ? '<span class="pill"><span class="dot"></span>online</span>' : '<span class="pill">not configured</span>')}</div>
      <div class="chat card">
        <div class="msgs" id="msgs">${msgs.map((m) => `<div class="msg ${m.role}">${m.role === 'assistant' ? `<span class="av">${CUBE}</span>` : ''}<p>${esc(m.content)}</p></div>`).join('')}${S.chatBusy ? `<div class="msg assistant"><span class="av">${CUBE}</span><p class="typing"><i></i><i></i><i></i></p></div>` : ''}</div>
        ${S.chat.length ? '' : `<div class="sugg">${sugg.map((x) => `<button class="chip" data-ask="${esc(x)}">${esc(x)}</button>`).join('')}</div>`}
        <form id="fChat" class="chat-in"><input name="q" placeholder="${S.ai || S.demo ? 'Ask your question…' : 'Astra Core is not configured on this server'}" ${S.ai || S.demo ? '' : 'disabled'} autocomplete="off" maxlength="1500"><button class="btn primary" ${S.chatBusy || !(S.ai || S.demo) ? 'disabled' : ''}>Send</button></form>
      </div>`;
  }

  function tSettings() {
    if (S.demo) {
      return `<div class="head"><div><p class="kicker">Settings</p><h1>Demo mode</h1></div></div>
        <article class="card"><p>You are in the demo: fictional wallet, simulated attacks, nothing is sent.</p><div class="row"><a class="btn primary" href="/app">Create my real wallet</a><a class="btn ghost" href="/">Back to the site</a></div></article>`;
    }
    return `<div class="head"><div><p class="kicker">Settings</p><h1>Settings</h1></div></div>
      <div class="grid two">
        <article class="card"><p class="lbl">Network</p><p class="muted small">Your addresses are the same on both networks. Balances are separate.</p>
          <div class="seg-btns">${Object.values(NETS).map((n) => `<button class="btn ${S.V.net === n.key ? 'primary' : 'ghost'} sm" data-net="${n.key}">${esc(n.name)}</button>`).join('')}</div></article>
        <article class="card"><p class="lbl">Recovery phrase</p><p class="muted small">Only reveal it somewhere private. Password required.</p>
          <form id="fReveal" class="form inline"><input type="password" name="p" placeholder="Password" required autocomplete="current-password"><button class="btn ghost sm">Reveal</button></form>
          <div id="revealOut"></div></article>
        <article class="card"><p class="lbl">Known contacts</p><p class="muted small">Addresses you have already sent to. Astra uses them to spot lookalikes.</p>
          ${(S.V.known || []).length ? `<ul class="known">${S.V.known.map((k) => `<li class="mono">${esc(k)}</li>`).join('')}</ul>` : '<p class="empty">None yet.</p>'}</article>
        <article class="card"><p class="lbl">Danger zone</p><p class="muted small">Removes the wallet from this device. Without your 12 words it is lost.</p>
          <button class="btn danger sm" data-act="forget">Remove from this device</button></article>
      </div>`;
  }

  // ---------------- render ----------------
  function render() {
    chrome();
    const v = { welcome: vWelcome, create: vCreate, lock: vLock, wallet: vWallet, boot: () => '<div class="boot">Loading…</div>' }[S.screen]();
    app.innerHTML = v;
    const m = $('#msgs'); if (m) m.scrollTop = m.scrollHeight;
    const ov = $('#override'); if (ov) ov.addEventListener('input', () => { $('#signBtn').disabled = ov.value.trim().toUpperCase() !== CONFIRM_WORDS; });
    const w = $('#wrote'); if (w) w.addEventListener('change', () => { S.create.wrote = w.checked; render(); });
  }

  // ---------------- data loading ----------------
  async function loadAccounts() {
    const accs = accounts();
    if (S.demo) {
      accs.forEach((a) => { S.acct[a.address] = { balance: Demo.balances[a.address] }; });
      accs.forEach((a) => { S.q[a.address] = localQ(Demo.quantum[a.address]); });
      render(); return;
    }
    await Promise.all(accs.map(async (a) => {
      try { const j = await api('account', { query: { address: a.address } }); S.acct[a.address] = j; } catch (e) { S.acct[a.address] = { err: e.message }; }
      try { S.q[a.address] = (await api('quantum', { query: { address: a.address } })).result; } catch { S.q[a.address] = { err: true }; }
    }));
    render();
  }
  // Same formula as the server (lib/analyze.js quantumScore), for the demo's fictional accounts.
  function localQ({ nonce, balance }) {
    let score = 90; if (nonce > 0) { score -= 45; if (BigInt(balance) > 0n) score -= 10; }
    return { score, nonce, tips: nonce > 0 ? ['Keep most of your funds on your Vault address, which has never signed.'] : ['Receive freely on this address: as long as it never signs, its key stays hidden.'] };
  }

  async function explain(r) {
    S.explain = null; S.explainBusy = true; render();
    const fallback = () => {
      const top = r.findings.find((f) => f.level === 'danger') || r.findings.find((f) => f.level === 'warn') || r.findings[0];
      return { ai: false, text: top ? `${r.verdict} ${top.detail}` : r.verdict };
    };
    if (!S.ai) { S.explain = fallback(); S.explainBusy = false; render(); return; }
    try {
      const j = await api('chat', { body: { messages: [{ role: 'user', content: 'Explain this verdict in 2 or 3 simple sentences, then tell me what to do.' }], context: { analyse: { level: r.level, verdict: r.verdict, findings: r.findings.map(({ level, title, detail }) => ({ level, title, detail })), facts: r.facts, decoded: r.decoded }, demo: S.demo } } });
      S.explain = { ai: true, text: j.text };
    } catch { S.explain = fallback(); }
    S.explainBusy = false; render();
  }

  // ---------------- actions ----------------
  app.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-act],[data-copy],[data-scen],[data-ask],[data-net]');
    if (!t) return;
    if (t.dataset.tab) { S.tab = t.dataset.tab; if (S.tab !== 'send') { /* keep send state */ } render(); scrollTo({ top: 0 }); return; }
    if (t.dataset.copy) { try { await navigator.clipboard.writeText(t.dataset.copy); toast('Address copied'); } catch { toast('Could not copy'); } return; }
    if (t.dataset.scen) {
      const sc = Demo.scenarios.find((x) => x.id === t.dataset.scen);
      S.send = { from: 0, to: sc.to, amount: sc.amount, data: sc.data, scen: sc };
      S.result = null; S.explain = null; render(); return;
    }
    if (t.dataset.ask) { askCore(t.dataset.ask); return; }
    if (t.dataset.net) { S.V.net = t.dataset.net; persist(); S.acct = {}; S.q = {}; render(); loadAccounts(); toast(`Network: ${net().name}`); return; }
    const act = t.dataset.act;
    if (act === 'start-create') { S.create = { step: 0, net: 'testnet' }; S.screen = 'create'; render(); }
    if (act === 'back-welcome') { S.screen = 'welcome'; render(); }
    if (act === 'reveal') { S.create.reveal = true; render(); }
    if (act === 'to-verify') {
      const idx = [...Array(12).keys()].sort(() => Math.random() - 0.5).slice(0, 3).sort((a, b) => a - b);
      S.create.ask = idx; S.create.step = 2; render();
    }
    if (act === 'back-words') { S.create.step = 1; render(); }
    if (act === 'refresh') { toast('Refreshing…'); loadAccounts(); }
    if (act === 'cancel-send') { journal('safe', 'Transaction cancelled', 'You followed Astra\'s recommendation'); S.result = null; S.explain = null; render(); toast('Transaction cancelled. Nothing was signed.'); }
    if (act === 'send-new') { S.sent = null; S.result = null; S.explain = null; S.send = { from: 0, to: '', amount: '', data: '' }; render(); }
    if (act === 'sign') signAndSend();
    if (act === 'forget') {
      if (confirm('Remove this wallet from this device? Without your 12 recovery words it will be lost for good.')) { Vault.save(null); S.V = null; S.signers = null; S.screen = 'welcome'; render(); }
    }
  });

  app.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, fd = Object.fromEntries(new FormData(f));
    const showErr = (id, m) => { const el = $(id); el.textContent = m; el.hidden = !m; };

    if (f.id === 'fCreate') {
      if (fd.p1.length < 10) return showErr('#cErr', 'Password too short (10 characters minimum).');
      if (fd.p1 !== fd.p2) return showErr('#cErr', 'The two passwords do not match.');
      const w = ethers.Wallet.createRandom();
      S.create = { ...S.create, step: 1, net: fd.net, pwd: fd.p1, phrase: w.mnemonic.phrase, reveal: false, wrote: false };
      render();
    }

    if (f.id === 'fVerify') {
      const words = S.create.phrase.split(' ');
      const bad = S.create.ask.some((i) => String(fd[`w${i}`] || '').trim().toLowerCase() !== words[i]);
      if (bad) return showErr('#vErr', 'One of the words does not match. Check your paper.');
      f.querySelector('button.primary').disabled = true; f.querySelector('button.primary').textContent = 'Encrypting…';
      const signers = PATHS.map((p) => ethers.HDNodeWallet.fromPhrase(S.create.phrase, undefined, p));
      const encBox = await Vault.encrypt(S.create.pwd, S.create.phrase);
      S.V = { v: 1, net: S.create.net, created: Date.now(), enc: encBox, accounts: signers.map((s, i) => ({ label: i ? 'Vault' : 'Main', address: s.address, path: PATHS[i] })), known: [], journal: [], stats: { analysed: 0 } };
      if (!Vault.save(S.V)) { showErr('#vErr', 'Could not save on this device (storage blocked?).'); return; }
      S.signers = signers; S.create = null; S.screen = 'wallet'; S.tab = 'home';
      journal('safe', 'Wallet created', `${net().name} · shield active`);
      render(); loadAccounts(); toast('Wallet created. Astra is active.');
    }

    if (f.id === 'fUnlock') {
      const b = $('#uGo'); b.disabled = true; b.textContent = 'Decrypting…';
      try {
        const phrase = await Vault.decrypt(fd.p, S.V.enc);
        S.signers = PATHS.map((p) => ethers.HDNodeWallet.fromPhrase(phrase, undefined, p));
        S.screen = 'wallet'; render(); loadAccounts();
      } catch { b.disabled = false; b.textContent = 'Unlock'; showErr('#uErr', 'Wrong password.'); }
    }

    if (f.id === 'fSend') {
      const to = String(fd.to || '').trim(), amount = String(fd.amount || '').replace(',', '.').trim();
      if (!ethers.isAddress(to)) return showErr('#sErr', 'Invalid destination address.');
      let wei; try { wei = ethers.parseEther(amount || '0'); } catch { return showErr('#sErr', 'Invalid amount.'); }
      S.send = { ...S.send, from: +fd.from, to, amount };
      S.busy = true; S.result = null; S.explain = null; render();
      const from = accounts()[S.send.from].address;
      try {
        if (S.demo) {
          const sc = S.send.scen && S.send.scen.to.toLowerCase() === to.toLowerCase() ? S.send.scen : { toCode: '0x' };
          const bal = Demo.balances[from];
          const facts = { from, to, value: wei.toString(), data: S.send.data || '0x', toCode: sc.toCode, spenderCode: sc.spenderCode, toInfo: sc.toInfo, balance: bal, sim: { ok: wei <= BigInt(bal), error: wei > BigInt(bal) ? 'insufficient funds for gas * price + value' : null }, known: Demo.known };
          const r = (await api('evaluate', { body: { facts } })).result;
          r.facts = { to, value: amount || '0', network: 'Demo' };
          S.result = r;
        } else {
          S.result = (await api('analyze', { body: { from, to, value: wei.toString(), data: S.send.data || '0x', known: known() } })).result;
        }
        record(S.result, to);
      } catch (err) { S.busy = false; render(); return showErr('#sErr', err.message); }
      S.busy = false; render(); explain(S.result);
    }

    if (f.id === 'fAnalyze') {
      const hash = String(fd.hash || '').trim(), to = String(fd.to || '').trim(), data = String(fd.data || '').trim() || '0x';
      if (!hash && !to) return showErr('#aErr', 'Paste a hash or an address.');
      if (hash && !/^0x[0-9a-fA-F]{64}$/.test(hash)) return showErr('#aErr', 'Invalid hash.');
      if (!hash && !ethers.isAddress(to)) return showErr('#aErr', 'Invalid address.');
      if (data !== '0x' && !/^0x[0-9a-fA-F]*$/.test(data)) return showErr('#aErr', 'Invalid data (hex 0x…).');
      S.busy = true; S.aResult = null; S.explain = null; render();
      try {
        const from = accounts()[0].address;
        if (S.demo) {
          const facts = { from, to: to || Demo.scenarios[2].to, value: '0', data, toCode: '0x6080', toInfo: { is_verified: false }, known: Demo.known };
          S.aResult = (await api('evaluate', { body: { facts } })).result; S.aResult.facts = { to: facts.to, value: '0' };
        } else {
          S.aResult = (await api('analyze', { body: hash ? { hash, known: known() } : { from, to, value: '0', data, known: known() } })).result;
        }
        record(S.aResult, to);
      } catch (err) { S.busy = false; render(); return showErr('#aErr', err.message); }
      S.busy = false; render();
      explain(S.aResult);
    }

    if (f.id === 'fChat') { const q = String(fd.q || '').trim(); if (q) askCore(q); }

    if (f.id === 'fReveal') {
      try {
        const phrase = await Vault.decrypt(fd.p, S.V.enc);
        $('#revealOut').innerHTML = `<div class="words small">${phrase.split(' ').map((w, i) => `<span><i>${i + 1}</i>${esc(w)}</span>`).join('')}</div><p class="fine">Hidden automatically in 30 seconds.</p>`;
        f.reset(); setTimeout(() => { const o = $('#revealOut'); if (o) o.innerHTML = ''; }, 30000);
      } catch { toast('Wrong password'); }
    }
  });

  function record(r, to) {
    const title = r.level === 'danger' ? 'Analysis: transaction blocked' : r.level === 'warn' ? 'Analysis: caution' : 'Analysis: all clear';
    const top = r.findings.find((f) => f.level !== 'info');
    const sub = `${top ? top.title : 'No risk'} · ${to ? short(to) : ''}`;
    if (S.demo) {
      S.stats.analysed++; if (r.level === 'danger') S.stats.blocked++;
      S.feed.unshift({ t: Date.now(), level: r.level, title, sub }); return;
    }
    journal(r.level, title, sub);
  }

  async function signAndSend() {
    const r = S.result; if (!r) return;
    if (S.demo) {
      S.sent = { hash: Demo.fakeHash() };
      S.feed.unshift({ t: Date.now(), level: r.level, title: r.level === 'danger' ? 'Signed despite the alert (demo)' : 'Transaction signed (demo)', sub: `${S.send.amount} ETH → ${short(S.send.to)}` });
      render(); return;
    }
    if (!S.signers) { S.screen = 'lock'; render(); return; }
    const btns = app.querySelectorAll('.sign button'); btns.forEach((b) => { b.disabled = true; });
    try {
      const signer = S.signers[S.send.from].connect(provider());
      const tx = await signer.sendTransaction({ to: S.send.to, value: ethers.parseEther(S.send.amount || '0'), data: S.send.data && S.send.data !== '0x' ? S.send.data : undefined });
      const to = S.send.to.toLowerCase();
      if (!(S.V.known || []).includes(to)) S.V.known = [...(S.V.known || []), to].slice(-200);
      journal(r.level === 'danger' ? 'warn' : 'safe', r.level === 'danger' ? 'Signed despite the alert' : 'Transaction signed', `${S.send.amount} ETH → ${short(S.send.to)}`);
      S.sent = { hash: tx.hash }; render();
      tx.wait().then(() => { toast('Transaction confirmed'); loadAccounts(); }, () => {});
    } catch (err) {
      btns.forEach((b) => { b.disabled = false; });
      toast((err && (err.shortMessage || err.message) || 'Sending failed').slice(0, 140));
    }
  }

  async function askCore(q) {
    S.chat.push({ role: 'user', content: q }); S.chatBusy = true; render();
    try {
      if (S.demo && !S.ai) { await new Promise((r) => setTimeout(r, 700)); S.chat.push({ role: 'assistant', content: Demo.reply(q) }); }
      else {
        const accs = accounts();
        const context = { network: net().name, demo: S.demo, accounts: accs.map((a) => ({ name: a.label, address: a.address, balance_eth: S.acct[a.address] ? fmt(S.acct[a.address].balance, 6) : null, quantum_score: S.q[a.address] && S.q[a.address].score, signatures: S.q[a.address] && S.q[a.address].nonce })), last_analysis: S.result ? { level: S.result.level, verdict: S.result.verdict, findings: S.result.findings.map((f) => f.title) } : null, log: (S.demo ? S.feed : (S.V.journal || [])).slice(0, 5).map((e) => e.title) };
        const j = await api('chat', { body: { messages: S.chat, context } });
        S.chat.push({ role: 'assistant', content: j.text });
      }
    } catch (err) { S.chat.push({ role: 'assistant', content: S.demo ? Demo.reply(q) : err.message }); }
    S.chatBusy = false; render();
    const inp = app.querySelector('#fChat input'); if (inp) inp.focus();
  }

  // ---------------- demo live feed ----------------
  function startDemoFeed() {
    S.feed = Demo.journal.slice(); S.stats = { ...Demo.stats };
    let i = 0;
    const tick = () => {
      const th = Demo.threats[i++ % Demo.threats.length];
      S.feed.unshift({ t: Date.now(), level: th.level, title: th.title, sub: th.sub() });
      S.feed = S.feed.slice(0, 30);
      S.stats.analysed++; if (th.level === 'danger') { S.stats.blocked++; S.stats.saved += th.saved; }
      if (S.screen === 'wallet' && S.tab === 'home' && !document.activeElement.closest('form')) render();
      setTimeout(tick, 4200 + Math.random() * 3000);
    };
    setTimeout(tick, 2500);
  }

  // ---------------- boot ----------------
  (async () => {
    try { const st = await api('status'); S.ai = !!st.ai; } catch {}
    if (S.demo) { S.screen = 'wallet'; startDemoFeed(); render(); loadAccounts(); return; }
    S.V = Vault.load();
    S.screen = S.V && S.V.enc ? 'lock' : 'welcome';
    render();
  })();
})();
