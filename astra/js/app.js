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
  const CONFIRM_WORDS = 'JE SIGNE QUAND MÊME';
  const fmt = (wei, d = 4) => { try { const n = Number(ethers.formatEther(BigInt(wei || 0))); return n.toLocaleString('fr-FR', { maximumFractionDigits: d }); } catch { return '0'; } };
  const ago = (t) => { const s = Math.max(1, Math.round((Date.now() - t) / 1000)); return s < 60 ? `il y a ${s} s` : s < 3600 ? `il y a ${Math.round(s / 60)} min` : s < 86400 ? `il y a ${Math.round(s / 3600)} h` : `il y a ${Math.round(s / 86400)} j`; };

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
    const j = await r.json().catch(() => ({ ok: false, error: { message: `Erreur ${r.status}` } }));
    if (!j.ok) { const e = new Error((j.error && j.error.message) || 'Erreur'); e.code = j.error && j.error.code; throw e; }
    return j;
  };
  const provider = () => new ethers.JsonRpcProvider(`${location.origin}/api/rpc?net=${net().key}`, ethers.Network.from(net().id), { staticNetwork: true, batchMaxCount: 1 });

  const journal = (level, title, sub) => {
    const e = { t: Date.now(), level, title, sub };
    if (S.demo) { S.feed.unshift(e); S.feed = S.feed.slice(0, 30); return; }
    S.V.journal = [e, ...(S.V.journal || [])].slice(0, 60);
    const st = S.V.stats || (S.V.stats = { analysed: 0, blocked: 0 });
    if (title.startsWith('Analyse')) st.analysed++;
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
  const CUBE = '<svg viewBox="100 100 312 312" aria-hidden="true"><g fill="currentColor" stroke="currentColor" stroke-width="26" stroke-linejoin="round"><path d="M256 126 366 184 256 238 146 184Z"/><path d="M128 222 234 280V394L128 334Z"/><path d="M384 222 278 280V394L384 334Z"/></g></svg>';

  function vWelcome() {
    return `<section class="center">
      <div class="hero-mark">${CUBE}</div>
      <h1>Bienvenue sur Astra Sentinel</h1>
      <p class="muted lead">Un wallet Robinhood Chain gardé par une IA : chaque transaction est analysée avant que vous ne la signiez.</p>
      <div class="choice">
        <button class="choice-card" data-act="start-create">
          <span class="k">Recommandé</span><b>Créer mon wallet</b>
          <span class="muted">Une adresse neuve sur Robinhood Chain, générée sur cet appareil. 1 minute.</span><span class="go">→</span>
        </button>
        <a class="choice-card" href="/app?demo=1">
          <span class="k">Sans risque</span><b>Essayer la démo</b>
          <span class="muted">Un wallet fictif et des attaques simulées en temps réel.</span><span class="go">→</span>
        </a>
      </div>
      <p class="fine">Astra ne vous demandera jamais votre phrase de récupération. L'import de wallet existant n'est volontairement pas proposé : un wallet neuf part propre.</p>
    </section>`;
  }

  function vCreate() {
    const c = S.create;
    const steps = ['Mot de passe', 'Phrase', 'Vérification'];
    const head = `<ol class="stepper">${steps.map((s, i) => `<li class="${i < c.step ? 'done' : i === c.step ? 'on' : ''}"><span>${i + 1}</span>${s}</li>`).join('')}</ol>`;
    if (c.step === 0) {
      return `<section class="panel narrow">${head}
        <h2>Créer votre wallet</h2>
        <p class="muted">Le mot de passe chiffre votre wallet sur cet appareil. Il ne remplace pas la phrase de récupération.</p>
        <form id="fCreate" class="form" autocomplete="off">
          <fieldset class="seg"><legend>Réseau</legend>
            <label><input type="radio" name="net" value="testnet" ${c.net === 'testnet' ? 'checked' : ''}><span><b>Testnet</b><small>Chain ID 46630 · ETH de test gratuit</small></span></label>
            <label><input type="radio" name="net" value="mainnet" ${c.net === 'mainnet' ? 'checked' : ''}><span><b>Mainnet</b><small>Chain ID 4663 · fonds réels</small></span></label>
          </fieldset>
          <label class="field"><span>Mot de passe (10 caractères minimum)</span><input type="password" name="p1" minlength="10" required autocomplete="new-password"></label>
          <label class="field"><span>Confirmer le mot de passe</span><input type="password" name="p2" minlength="10" required autocomplete="new-password"></label>
          <p class="err" id="cErr" hidden></p>
          <div class="row"><button type="button" class="btn ghost" data-act="back-welcome">Retour</button><button class="btn primary" id="cGo">Générer mon wallet <span class="arr">→</span></button></div>
        </form></section>`;
    }
    if (c.step === 1) {
      const words = c.phrase.split(' ');
      return `<section class="panel narrow">${head}
        <h2>Votre phrase de récupération</h2>
        <p class="muted">Ces 12 mots sont la seule façon de récupérer votre wallet. Écrivez-les sur papier, dans l'ordre. Ne les photographiez pas, ne les envoyez à personne.</p>
        <div class="words ${c.reveal ? '' : 'blur'}">${words.map((w, i) => `<span><i>${i + 1}</i>${esc(w)}</span>`).join('')}
          ${c.reveal ? '' : '<button class="btn ghost reveal" data-act="reveal">Afficher les mots</button>'}</div>
        <label class="check"><input type="checkbox" id="wrote" ${c.wrote ? 'checked' : ''}><span>J'ai noté mes 12 mots sur papier, dans l'ordre.</span></label>
        <div class="row"><button class="btn primary" data-act="to-verify" ${c.reveal && c.wrote ? '' : 'disabled'}>Continuer <span class="arr">→</span></button></div>
      </section>`;
    }
    return `<section class="panel narrow">${head}
      <h2>Vérification</h2>
      <p class="muted">Entrez les mots demandés pour confirmer votre sauvegarde.</p>
      <form id="fVerify" class="form" autocomplete="off">
        ${c.ask.map((i) => `<label class="field"><span>Mot n° ${i + 1}</span><input name="w${i}" required spellcheck="false" autocapitalize="off"></label>`).join('')}
        <p class="err" id="vErr" hidden></p>
        <div class="row"><button type="button" class="btn ghost" data-act="back-words">Revoir les mots</button><button class="btn primary">Activer Astra <span class="arr">→</span></button></div>
      </form></section>`;
  }

  function vLock() {
    return `<section class="panel narrow center-text">
      <div class="hero-mark sm">${CUBE}</div>
      <h2>Déverrouiller</h2>
      <p class="muted mono">${esc(short(S.V.accounts[0].address))} · ${esc(net().name)}</p>
      <form id="fUnlock" class="form" autocomplete="off">
        <label class="field"><span>Mot de passe</span><input type="password" name="p" required autocomplete="current-password" autofocus></label>
        <p class="err" id="uErr" hidden></p>
        <button class="btn primary block" id="uGo">Déverrouiller</button>
      </form>
      <button class="linkbtn" data-act="forget">Ce n'est pas mon wallet / supprimer de cet appareil</button>
    </section>`;
  }

  // ---------------- wallet ----------------
  const TABS = [
    ['home', 'Vue d\'ensemble', '<path d="M3 11 12 4l9 7v9H3z"/>'],
    ['send', 'Envoyer', '<path d="M4 12h15M13 6l6 6-6 6"/>'],
    ['receive', 'Recevoir', '<path d="M20 12H5M11 6l-6 6 6 6"/>'],
    ['analyze', 'Analyser', '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>'],
    ['core', 'Astra Core', '<path d="M4 5h16v11H9l-5 4V5Z"/>'],
    ['settings', 'Réglages', '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'],
  ];

  function vWallet() {
    const body = { home: tHome, send: tSend, receive: tReceive, analyze: tAnalyze, core: tCore, settings: tSettings }[S.tab]();
    return `<div class="shell">
      <nav class="side" aria-label="Sections">${TABS.map(([k, l, ic]) => `<button class="${S.tab === k ? 'on' : ''}" data-tab="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ic}</svg><span>${l}</span></button>`).join('')}
        <div class="side-foot"><span class="shield-on"><i></i>Bouclier actif</span></div>
      </nav>
      <section class="content">${body}</section>
    </div>`;
  }

  const levelTxt = { danger: 'Bloquée', warn: 'Prudence', safe: 'Sûre', info: 'Info' };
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
    const bal = (a) => { const x = S.acct[a.address]; return !x ? '…' : x.err ? 'indisponible' : fmt(x.balance) + ' ETH'; };
    const qTxt = (q) => !q ? 'Calcul…' : q.err ? 'Indisponible' : q.nonce > 0 ? `Clé exposée · ${q.nonce} signature${q.nonce > 1 ? 's' : ''}` : 'Clé publique cachée';
    const q0 = S.q[accs[0].address], q1 = S.q[accs[1].address];
    const txs = !S.demo && S.acct[accs[0].address] && S.acct[accs[0].address].txs;
    return `
      <div class="head"><div><p class="kicker">${esc(net().name)}</p><h1>Vue d'ensemble</h1></div>
        <div class="head-r"><button class="btn ghost sm" data-act="refresh">Actualiser</button><button class="btn primary sm" data-tab="send">Envoyer <span class="arr">→</span></button></div></div>
      <div class="grid">
        <article class="card span2 balance">
          <p class="lbl">Solde total</p>
          <p class="big">${netErr ? '—' : fmt(total, 5)} <span>ETH</span></p>${netErr ? `<p class="err small" style="margin:-12px 0 16px">${esc(net().name)} ne répond pas pour le moment. Réessayez avec « Actualiser ».</p>` : ''}
          <div class="accts">${accs.map((a) => `<div class="acct"><div><b>${esc(a.label)}</b><button class="mono addr" data-copy="${esc(a.address)}" title="Copier">${esc(short(a.address))}</button></div><span class="mono">${bal(a)}</span></div>`).join('')}</div>
        </article>
        <article class="card shield">
          <p class="lbl">Bouclier Astra</p>
          <div class="radar" aria-hidden="true"><i></i><i></i><i></i><span class="sweep"></span>${CUBE}</div>
          <div class="kpis"><div><b>${stats.analysed}</b><span>analysées</span></div><div><b>${stats.blocked}</b><span>bloquées</span></div>${S.demo ? `<div><b>${stats.saved.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b><span>ETH protégés</span></div>` : ''}</div>
        </article>
        <article class="card span2 qcard">
          <div class="qhead"><p class="lbl">Préparation quantique</p><button class="linkbtn" data-tab="receive">Adresse Coffre →</button></div>
          <div class="qrow">
            <div class="qacc">${gauge(q0 && q0.score)}<div><b>Principal</b><p class="muted small">${qTxt(q0)}</p></div></div>
            <div class="qacc">${gauge(q1 && q1.score)}<div><b>Coffre</b><p class="muted small">${qTxt(q1)}</p></div></div>
          </div>
          ${q0 && q0.tips ? `<p class="tip">${esc(q0.tips[0])}</p>` : ''}
        </article>
        <article class="card">
          <p class="lbl">Astra Core</p>
          <p class="core-say">${S.ai || S.demo ? 'En ligne. Posez une question sur une transaction, une adresse ou votre score.' : 'Pas encore configuré sur ce serveur. Le pare-feu fonctionne quand même : seul le chat est indisponible.'}</p>
          <button class="btn ghost sm" data-tab="core">Parler à Astra Core</button>
        </article>
        <article class="card span3">
          <div class="qhead"><p class="lbl">${S.demo ? 'Flux de menaces · en direct' : 'Journal Astra'}</p>${S.demo ? '<span class="live">simulation</span>' : ''}</div>
          ${feed.length ? `<ul class="evs">${feed.slice(0, 8).map(evRow).join('')}</ul>` : '<p class="empty">Aucune analyse pour l\'instant. Chaque transaction que vous préparez apparaîtra ici avec son verdict.</p>'}
        </article>
        ${!S.demo ? `<article class="card span3"><p class="lbl">Activité on-chain · Principal</p>${
          txs ? (txs.length ? `<ul class="txs">${txs.map((t) => `<li><a href="${net().explorer}/tx/${esc(t.hash)}" target="_blank" rel="noopener" class="mono">${esc(short(t.hash))}</a><span>${esc(t.method || (t.from && t.from.toLowerCase() === accs[0].address.toLowerCase() ? 'envoi' : 'réception'))}</span><span class="mono">${fmt(t.value)} ETH</span><span class="${t.ok ? 'ok' : 'ko'}">${t.ok ? 'ok' : 'échec'}</span></li>`).join('')}</ul>` : '<p class="empty">Aucune transaction pour l\'instant.</p>')
          : `<p class="empty">Historique indisponible pour le moment. <a href="${net().explorer}/address/${esc(accs[0].address)}" target="_blank" rel="noopener">Voir sur l'explorateur →</a></p>`}</article>` : ''}
      </div>`;
  }

  function findingsHTML(r) {
    return `<ul class="finds">${r.findings.map((f) => `<li class="${f.level}"><span class="lv">${f.level === 'danger' ? 'Risque' : f.level === 'warn' ? 'Prudence' : 'Info'}</span><div><b>${esc(f.title)}</b><p>${esc(f.detail)}</p></div></li>`).join('')}</ul>`;
  }
  function verdictHTML(r, ctx) {
    const lvl = r.level;
    return `<article class="verdict ${lvl}">
      <div class="v-top">${gauge(r.score, 'sm')}<div><p class="kicker">${ctx}</p><h3>${lvl === 'danger' ? 'Transaction bloquée' : lvl === 'warn' ? 'Prudence' : 'Feu vert'}</h3><p>${esc(r.verdict)}</p></div></div>
      ${S.explain ? `<div class="explain"><span class="who">${S.explain.ai ? 'Astra Core' : 'Résumé automatique'}</span><p>${esc(S.explain.text)}</p></div>` : (S.explainBusy ? '<div class="explain"><span class="who">Astra Core</span><p class="typing"><i></i><i></i><i></i></p></div>' : '')}
      ${findingsHTML(r)}
      ${r.facts ? `<dl class="facts">${r.facts.to ? `<div><dt>Destination</dt><dd class="mono">${esc(r.facts.to)}</dd></div>` : ''}<div><dt>Montant</dt><dd class="mono">${esc(r.facts.value)} ETH</dd></div>${r.facts.gas ? `<div><dt>Gas estimé</dt><dd class="mono">${esc(r.facts.gas)}</dd></div>` : ''}${r.facts.status ? `<div><dt>Statut</dt><dd>${esc(r.facts.status)}</dd></div>` : ''}${r.decoded && r.decoded.fn ? `<div><dt>Fonction</dt><dd class="mono">${esc(r.decoded.fn)}</dd></div>` : ''}</dl>` : ''}
    </article>`;
  }

  function tSend() {
    const accs = accounts(), s = S.send, r = S.result;
    if (S.sent) {
      return `<div class="head"><div><p class="kicker">Envoyer</p><h1>${S.demo ? 'Signée (démo)' : 'Transaction envoyée'}</h1></div></div>
        <article class="card done-card"><div class="ok-mark">✓</div>
        <p>${S.demo ? 'En démo, rien n\'est diffusé sur la blockchain. Dans votre vrai wallet, la transaction serait signée sur cet appareil puis envoyée.' : 'Signée sur cet appareil et diffusée sur ' + esc(net().name) + '.'}</p>
        <p class="mono small muted">${esc(S.sent.hash)}</p>
        <div class="row">${S.demo ? '' : `<a class="btn ghost" href="${net().explorer}/tx/${esc(S.sent.hash)}" target="_blank" rel="noopener">Voir sur l'explorateur</a>`}<button class="btn primary" data-act="send-new">Nouvelle transaction</button></div></article>`;
    }
    return `<div class="head"><div><p class="kicker">Envoyer</p><h1>Envoyer des ETH</h1></div></div>
      ${S.demo ? `<div class="scen"><span class="muted small">Scénarios de démo :</span>${Demo.scenarios.map((x) => `<button class="chip" data-scen="${x.id}">${esc(x.label)}</button>`).join('')}</div>` : ''}
      <div class="split">
        <form id="fSend" class="card form" autocomplete="off">
          <label class="field"><span>Depuis</span><select name="from">${accs.map((a, i) => `<option value="${i}" ${+s.from === i ? 'selected' : ''}>${esc(a.label)} · ${esc(short(a.address))} · ${S.acct[a.address] && !S.acct[a.address].err ? fmt(S.acct[a.address].balance) + ' ETH' : '…'}</option>`).join('')}</select></label>
          <label class="field"><span>Destination</span><input name="to" class="mono" placeholder="0x…" value="${esc(s.to)}" spellcheck="false" autocapitalize="off" required></label>
          <label class="field"><span>Montant (ETH)</span><input name="amount" inputmode="decimal" placeholder="0.00" value="${esc(s.amount)}" required></label>
          ${s.data && s.data !== '0x' ? `<label class="field"><span>Données (calldata)</span><input name="data" class="mono" value="${esc(s.data)}" readonly></label>` : ''}
          <p class="err" id="sErr" hidden></p>
          <button class="btn primary block" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Astra analyse…' : 'Analyser avec Astra'}</button>
          <p class="fine">Rien n'est signé à cette étape. Astra décode, simule et vérifie la transaction d'abord.</p>
        </form>
        <div>${r ? verdictHTML(r, 'Analyse avant signature') + signBox(r) : `<div class="card ghostcard"><div class="radar sm" aria-hidden="true"><i></i><i></i><span class="sweep"></span>${CUBE}</div><p class="muted">Le verdict d'Astra s'affichera ici avant toute signature.</p></div>`}</div>
      </div>`;
  }
  function signBox(r) {
    if (r.level === 'danger') {
      return `<div class="card sign danger"><p><b>Astra recommande d'annuler.</b> Pour signer malgré tout, tapez <span class="mono">${CONFIRM_WORDS}</span>.</p>
        <input id="override" class="mono" autocomplete="off" spellcheck="false">
        <div class="row"><button class="btn primary" data-act="cancel-send">Annuler la transaction</button><button class="btn danger" data-act="sign" id="signBtn" disabled>Signer malgré le risque</button></div></div>`;
    }
    return `<div class="card sign"><div class="row"><button class="btn ghost" data-act="cancel-send">Annuler</button><button class="btn primary" data-act="sign">${r.level === 'warn' ? 'J\'ai vérifié, signer' : 'Signer et envoyer'}</button></div></div>`;
  }

  function tReceive() {
    const accs = accounts();
    return `<div class="head"><div><p class="kicker">Recevoir</p><h1>Vos adresses</h1></div></div>
      <div class="grid two">${accs.map((a, i) => {
        let qr = '';
        try { const q = qrcode(0, 'M'); q.addData(a.address); q.make(); qr = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); } catch {}
        const qq = S.q[a.address];
        return `<article class="card recv"><div class="recv-top"><div><p class="lbl">${esc(a.label)}</p><p class="muted small">${i === 0 ? 'Pour vos opérations courantes.' : 'Ne signe jamais : sa clé publique reste cachée. Idéale pour garder l\'essentiel.'}</p></div>${gauge(qq && qq.score, 'sm')}</div>
          <div class="qr">${qr}</div>
          <button class="addr-full mono" data-copy="${esc(a.address)}">${esc(a.address)}<span>Copier</span></button></article>`;
      }).join('')}</div>
      <p class="fine">Réseau : ${esc(net().name)} (chain ID ${net().id}). N'envoyez ici que des actifs de ce réseau.${net().key === 'testnet' ? ' Besoin d\'ETH de test ? Le lien vers le faucet est dans la <a href="https://docs.robinhood.com/chain/connecting" target="_blank" rel="noopener">documentation Robinhood Chain</a>.' : ''}</p>`;
  }

  function tAnalyze() {
    const r = S.aResult;
    return `<div class="head"><div><p class="kicker">Analyser</p><h1>Vérifier une transaction</h1></div></div>
      <div class="split">
        <form id="fAnalyze" class="card form" autocomplete="off">
          <label class="field"><span>Hash d'une transaction</span><input name="hash" class="mono" placeholder="0x… (66 caractères)" spellcheck="false"></label>
          <p class="or">ou une transaction à signer</p>
          <label class="field"><span>Adresse du contrat ou destinataire</span><input name="to" class="mono" placeholder="0x…" spellcheck="false"></label>
          <label class="field"><span>Données (calldata, facultatif)</span><textarea name="data" class="mono" rows="3" placeholder="0x095ea7b3…" spellcheck="false"></textarea></label>
          <p class="err" id="aErr" hidden></p>
          <button class="btn primary block" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Analyse…' : 'Analyser'}</button>
          <p class="fine">Utile quand un site vous demande de signer : copiez l'adresse et les données affichées et vérifiez-les ici d'abord.</p>
        </form>
        <div>${r ? verdictHTML(r, 'Analyse') : '<div class="card ghostcard"><p class="muted">Collez un hash ou une transaction pour obtenir le verdict d\'Astra.</p></div>'}</div>
      </div>`;
  }

  function tCore() {
    const msgs = S.chat.length ? S.chat : [{ role: 'assistant', content: 'Bonjour, je suis Astra Core. Je peux vous expliquer un verdict, une adresse, une autorisation ou votre score quantique. Je ne vous demanderai jamais votre phrase de récupération.' }];
    const sugg = ['Pourquoi la dernière transaction a été bloquée ?', 'C\'est quoi l\'empoisonnement d\'adresse ?', 'Que veut dire mon score quantique ?'];
    return `<div class="head"><div><p class="kicker">Assistant</p><h1>Astra Core</h1></div>${S.demo ? '<span class="pill warn">réponses de démonstration</span>' : (S.ai ? '<span class="pill"><span class="dot"></span>en ligne</span>' : '<span class="pill">non configuré</span>')}</div>
      <div class="chat card">
        <div class="msgs" id="msgs">${msgs.map((m) => `<div class="msg ${m.role}">${m.role === 'assistant' ? `<span class="av">${CUBE}</span>` : ''}<p>${esc(m.content)}</p></div>`).join('')}${S.chatBusy ? `<div class="msg assistant"><span class="av">${CUBE}</span><p class="typing"><i></i><i></i><i></i></p></div>` : ''}</div>
        ${S.chat.length ? '' : `<div class="sugg">${sugg.map((x) => `<button class="chip" data-ask="${esc(x)}">${esc(x)}</button>`).join('')}</div>`}
        <form id="fChat" class="chat-in"><input name="q" placeholder="${S.ai || S.demo ? 'Posez votre question…' : 'Astra Core n\'est pas configuré sur ce serveur'}" ${S.ai || S.demo ? '' : 'disabled'} autocomplete="off" maxlength="1500"><button class="btn primary" ${S.chatBusy || !(S.ai || S.demo) ? 'disabled' : ''}>Envoyer</button></form>
      </div>`;
  }

  function tSettings() {
    if (S.demo) {
      return `<div class="head"><div><p class="kicker">Réglages</p><h1>Mode démo</h1></div></div>
        <article class="card"><p>Vous êtes dans la démo : wallet fictif, attaques simulées, rien n'est envoyé.</p><div class="row"><a class="btn primary" href="/app">Créer mon vrai wallet</a><a class="btn ghost" href="/">Retour au site</a></div></article>`;
    }
    return `<div class="head"><div><p class="kicker">Réglages</p><h1>Réglages</h1></div></div>
      <div class="grid two">
        <article class="card"><p class="lbl">Réseau</p><p class="muted small">Vos adresses sont les mêmes sur les deux réseaux. Les soldes, eux, sont séparés.</p>
          <div class="seg-btns">${Object.values(NETS).map((n) => `<button class="btn ${S.V.net === n.key ? 'primary' : 'ghost'} sm" data-net="${n.key}">${esc(n.name)}</button>`).join('')}</div></article>
        <article class="card"><p class="lbl">Phrase de récupération</p><p class="muted small">Affichez-la uniquement dans un endroit privé. Mot de passe requis.</p>
          <form id="fReveal" class="form inline"><input type="password" name="p" placeholder="Mot de passe" required autocomplete="current-password"><button class="btn ghost sm">Afficher</button></form>
          <div id="revealOut"></div></article>
        <article class="card"><p class="lbl">Contacts connus</p><p class="muted small">Adresses vers lesquelles vous avez déjà envoyé : Astra s'en sert pour détecter les sosies.</p>
          ${(S.V.known || []).length ? `<ul class="known">${S.V.known.map((k) => `<li class="mono">${esc(k)}</li>`).join('')}</ul>` : '<p class="empty">Aucun pour l\'instant.</p>'}</article>
        <article class="card"><p class="lbl">Zone sensible</p><p class="muted small">Supprime le wallet de cet appareil. Sans vos 12 mots, il sera perdu.</p>
          <button class="btn danger sm" data-act="forget">Supprimer de cet appareil</button></article>
      </div>`;
  }

  // ---------------- render ----------------
  function render() {
    chrome();
    const v = { welcome: vWelcome, create: vCreate, lock: vLock, wallet: vWallet, boot: () => '<div class="boot">Chargement…</div>' }[S.screen]();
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
    return { score, nonce, tips: nonce > 0 ? ["Gardez l'essentiel de vos fonds sur votre adresse Coffre, qui n'a jamais signé."] : ['Recevez librement sur cette adresse : tant qu\'elle ne signe pas, sa clé reste cachée.'] };
  }

  async function explain(r) {
    S.explain = null; S.explainBusy = true; render();
    const fallback = () => {
      const top = r.findings.find((f) => f.level === 'danger') || r.findings.find((f) => f.level === 'warn') || r.findings[0];
      return { ai: false, text: top ? `${r.verdict} ${top.detail}` : r.verdict };
    };
    if (!S.ai) { S.explain = fallback(); S.explainBusy = false; render(); return; }
    try {
      const j = await api('chat', { body: { messages: [{ role: 'user', content: 'Explique ce verdict en 2 ou 3 phrases simples, puis dis-moi quoi faire.' }], context: { analyse: { level: r.level, verdict: r.verdict, findings: r.findings.map(({ level, title, detail }) => ({ level, title, detail })), facts: r.facts, decoded: r.decoded }, demo: S.demo } } });
      S.explain = { ai: true, text: j.text };
    } catch { S.explain = fallback(); }
    S.explainBusy = false; render();
  }

  // ---------------- actions ----------------
  app.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab],[data-act],[data-copy],[data-scen],[data-ask],[data-net]');
    if (!t) return;
    if (t.dataset.tab) { S.tab = t.dataset.tab; if (S.tab !== 'send') { /* keep send state */ } render(); scrollTo({ top: 0 }); return; }
    if (t.dataset.copy) { try { await navigator.clipboard.writeText(t.dataset.copy); toast('Adresse copiée'); } catch { toast('Copie impossible'); } return; }
    if (t.dataset.scen) {
      const sc = Demo.scenarios.find((x) => x.id === t.dataset.scen);
      S.send = { from: 0, to: sc.to, amount: sc.amount, data: sc.data, scen: sc };
      S.result = null; S.explain = null; render(); return;
    }
    if (t.dataset.ask) { askCore(t.dataset.ask); return; }
    if (t.dataset.net) { S.V.net = t.dataset.net; persist(); S.acct = {}; S.q = {}; render(); loadAccounts(); toast(`Réseau : ${net().name}`); return; }
    const act = t.dataset.act;
    if (act === 'start-create') { S.create = { step: 0, net: 'testnet' }; S.screen = 'create'; render(); }
    if (act === 'back-welcome') { S.screen = 'welcome'; render(); }
    if (act === 'reveal') { S.create.reveal = true; render(); }
    if (act === 'to-verify') {
      const idx = [...Array(12).keys()].sort(() => Math.random() - 0.5).slice(0, 3).sort((a, b) => a - b);
      S.create.ask = idx; S.create.step = 2; render();
    }
    if (act === 'back-words') { S.create.step = 1; render(); }
    if (act === 'refresh') { toast('Actualisation…'); loadAccounts(); }
    if (act === 'cancel-send') { journal('safe', 'Transaction annulée', 'Vous avez suivi la recommandation d\'Astra'); S.result = null; S.explain = null; render(); toast('Transaction annulée. Rien n\'a été signé.'); }
    if (act === 'send-new') { S.sent = null; S.result = null; S.explain = null; S.send = { from: 0, to: '', amount: '', data: '' }; render(); }
    if (act === 'sign') signAndSend();
    if (act === 'forget') {
      if (confirm('Supprimer ce wallet de cet appareil ? Sans vos 12 mots de récupération, il sera définitivement perdu.')) { Vault.save(null); S.V = null; S.signers = null; S.screen = 'welcome'; render(); }
    }
  });

  app.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, fd = Object.fromEntries(new FormData(f));
    const showErr = (id, m) => { const el = $(id); el.textContent = m; el.hidden = !m; };

    if (f.id === 'fCreate') {
      if (fd.p1.length < 10) return showErr('#cErr', 'Mot de passe trop court (10 caractères minimum).');
      if (fd.p1 !== fd.p2) return showErr('#cErr', 'Les deux mots de passe sont différents.');
      const w = ethers.Wallet.createRandom();
      S.create = { ...S.create, step: 1, net: fd.net, pwd: fd.p1, phrase: w.mnemonic.phrase, reveal: false, wrote: false };
      render();
    }

    if (f.id === 'fVerify') {
      const words = S.create.phrase.split(' ');
      const bad = S.create.ask.some((i) => String(fd[`w${i}`] || '').trim().toLowerCase() !== words[i]);
      if (bad) return showErr('#vErr', 'Un des mots ne correspond pas. Vérifiez votre feuille.');
      f.querySelector('button.primary').disabled = true; f.querySelector('button.primary').textContent = 'Chiffrement…';
      const signers = PATHS.map((p) => ethers.HDNodeWallet.fromPhrase(S.create.phrase, undefined, p));
      const encBox = await Vault.encrypt(S.create.pwd, S.create.phrase);
      S.V = { v: 1, net: S.create.net, created: Date.now(), enc: encBox, accounts: signers.map((s, i) => ({ label: i ? 'Coffre' : 'Principal', address: s.address, path: PATHS[i] })), known: [], journal: [], stats: { analysed: 0 } };
      if (!Vault.save(S.V)) { showErr('#vErr', 'Impossible d\'enregistrer sur cet appareil (stockage bloqué ?).'); return; }
      S.signers = signers; S.create = null; S.screen = 'wallet'; S.tab = 'home';
      journal('safe', 'Wallet créé', `${net().name} · bouclier activé`);
      render(); loadAccounts(); toast('Wallet créé. Astra est actif.');
    }

    if (f.id === 'fUnlock') {
      const b = $('#uGo'); b.disabled = true; b.textContent = 'Déchiffrement…';
      try {
        const phrase = await Vault.decrypt(fd.p, S.V.enc);
        S.signers = PATHS.map((p) => ethers.HDNodeWallet.fromPhrase(phrase, undefined, p));
        S.screen = 'wallet'; render(); loadAccounts();
      } catch { b.disabled = false; b.textContent = 'Déverrouiller'; showErr('#uErr', 'Mot de passe incorrect.'); }
    }

    if (f.id === 'fSend') {
      const to = String(fd.to || '').trim(), amount = String(fd.amount || '').replace(',', '.').trim();
      if (!ethers.isAddress(to)) return showErr('#sErr', 'Adresse de destination invalide.');
      let wei; try { wei = ethers.parseEther(amount || '0'); } catch { return showErr('#sErr', 'Montant invalide.'); }
      S.send = { ...S.send, from: +fd.from, to, amount };
      S.busy = true; S.result = null; S.explain = null; render();
      const from = accounts()[S.send.from].address;
      try {
        if (S.demo) {
          const sc = S.send.scen && S.send.scen.to.toLowerCase() === to.toLowerCase() ? S.send.scen : { toCode: '0x' };
          const bal = Demo.balances[from];
          const facts = { from, to, value: wei.toString(), data: S.send.data || '0x', toCode: sc.toCode, spenderCode: sc.spenderCode, toInfo: sc.toInfo, balance: bal, sim: { ok: wei <= BigInt(bal), error: wei > BigInt(bal) ? 'insufficient funds for gas * price + value' : null }, known: Demo.known };
          const r = (await api('evaluate', { body: { facts } })).result;
          r.facts = { to, value: amount || '0', network: 'Démo' };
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
      if (!hash && !to) return showErr('#aErr', 'Collez un hash ou une adresse.');
      if (hash && !/^0x[0-9a-fA-F]{64}$/.test(hash)) return showErr('#aErr', 'Hash invalide.');
      if (!hash && !ethers.isAddress(to)) return showErr('#aErr', 'Adresse invalide.');
      if (data !== '0x' && !/^0x[0-9a-fA-F]*$/.test(data)) return showErr('#aErr', 'Données invalides (hexadécimal 0x…).');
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
        $('#revealOut').innerHTML = `<div class="words small">${phrase.split(' ').map((w, i) => `<span><i>${i + 1}</i>${esc(w)}</span>`).join('')}</div><p class="fine">Masquée automatiquement dans 30 secondes.</p>`;
        f.reset(); setTimeout(() => { const o = $('#revealOut'); if (o) o.innerHTML = ''; }, 30000);
      } catch { toast('Mot de passe incorrect'); }
    }
  });

  function record(r, to) {
    const title = r.level === 'danger' ? 'Analyse : transaction bloquée' : r.level === 'warn' ? 'Analyse : prudence' : 'Analyse : feu vert';
    const top = r.findings.find((f) => f.level !== 'info');
    const sub = `${top ? top.title : 'Aucun risque'} · ${to ? short(to) : ''}`;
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
      S.feed.unshift({ t: Date.now(), level: r.level, title: r.level === 'danger' ? 'Signée malgré l\'alerte (démo)' : 'Transaction signée (démo)', sub: `${S.send.amount} ETH → ${short(S.send.to)}` });
      render(); return;
    }
    if (!S.signers) { S.screen = 'lock'; render(); return; }
    const btns = app.querySelectorAll('.sign button'); btns.forEach((b) => { b.disabled = true; });
    try {
      const signer = S.signers[S.send.from].connect(provider());
      const tx = await signer.sendTransaction({ to: S.send.to, value: ethers.parseEther(S.send.amount || '0'), data: S.send.data && S.send.data !== '0x' ? S.send.data : undefined });
      const to = S.send.to.toLowerCase();
      if (!(S.V.known || []).includes(to)) S.V.known = [...(S.V.known || []), to].slice(-200);
      journal(r.level === 'danger' ? 'warn' : 'safe', r.level === 'danger' ? 'Signée malgré l\'alerte' : 'Transaction signée', `${S.send.amount} ETH → ${short(S.send.to)}`);
      S.sent = { hash: tx.hash }; render();
      tx.wait().then(() => { toast('Transaction confirmée'); loadAccounts(); }, () => {});
    } catch (err) {
      btns.forEach((b) => { b.disabled = false; });
      toast((err && (err.shortMessage || err.message) || 'Échec de l\'envoi').slice(0, 140));
    }
  }

  async function askCore(q) {
    S.chat.push({ role: 'user', content: q }); S.chatBusy = true; render();
    try {
      if (S.demo && !S.ai) { await new Promise((r) => setTimeout(r, 700)); S.chat.push({ role: 'assistant', content: Demo.reply(q) }); }
      else {
        const accs = accounts();
        const context = { reseau: net().name, demo: S.demo, comptes: accs.map((a) => ({ nom: a.label, adresse: a.address, solde_eth: S.acct[a.address] ? fmt(S.acct[a.address].balance, 6) : null, score_quantique: S.q[a.address] && S.q[a.address].score, signatures: S.q[a.address] && S.q[a.address].nonce })), derniere_analyse: S.result ? { level: S.result.level, verdict: S.result.verdict, constats: S.result.findings.map((f) => f.title) } : null, journal: (S.demo ? S.feed : (S.V.journal || [])).slice(0, 5).map((e) => e.title) };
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
