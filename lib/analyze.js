// Astra firewall: decodes a transaction, gathers on-chain facts, and applies deterministic rules.
// The rules decide the verdict. Astra Core (the AI) only explains it in plain language.
import { rpc, scan, isAddr, big } from './chain.js';

export const MAX_UINT = (1n << 256n) - 1n;
const ETH = 10n ** 18n;

const SEL = {
  a9059cbb: { fn: 'transfer', args: ['address', 'uint256'], names: ['to', 'amount'] },
  '095ea7b3': { fn: 'approve', args: ['address', 'uint256'], names: ['spender', 'amount'] },
  '23b872dd': { fn: 'transferFrom', args: ['address', 'address', 'uint256'], names: ['from', 'to', 'amount'] },
  a22cb465: { fn: 'setApprovalForAll', args: ['address', 'bool'], names: ['operator', 'approved'] },
  '39509351': { fn: 'increaseAllowance', args: ['address', 'uint256'], names: ['spender', 'added'] },
  d505accf: { fn: 'permit', args: ['address', 'address', 'uint256', 'uint256'], names: ['owner', 'spender', 'value', 'deadline'] },
  '42842e0e': { fn: 'safeTransferFrom', args: ['address', 'address', 'uint256'], names: ['from', 'to', 'tokenId'] },
  '87517c45': { fn: 'permit2.approve', args: ['address', 'address', 'uint256', 'uint256'], names: ['token', 'spender', 'amount', 'expiration'] },
  ac9650d8: { fn: 'multicall', args: [], names: [] },
  '5ae401dc': { fn: 'multicall', args: [], names: [] },
  '3593564c': { fn: 'execute', args: [], names: [] },
  d0e30db0: { fn: 'deposit', args: [], names: [] },
};

export function decode(data) {
  if (typeof data !== 'string' || !/^0x[0-9a-fA-F]*$/.test(data) || data.length < 10) return null;
  const sel = data.slice(2, 10).toLowerCase();
  const d = SEL[sel];
  if (!d) return { selector: '0x' + sel, fn: null, args: {} };
  const args = {};
  d.args.forEach((t, i) => {
    const w = data.slice(10 + 64 * i, 10 + 64 * (i + 1));
    if (w.length < 64) return;
    if (t === 'address') args[d.names[i]] = '0x' + w.slice(24).toLowerCase();
    else if (t === 'bool') args[d.names[i]] = BigInt('0x' + w) !== 0n;
    else args[d.names[i]] = BigInt('0x' + w).toString();
  });
  return { selector: '0x' + sel, fn: d.fn, args };
}

const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '?');
export const fmtEth = (wei) => {
  const w = BigInt(wei || 0);
  const whole = w / ETH, frac = (w % ETH).toString().padStart(18, '0').slice(0, 6).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
};

// Two different addresses that share their first and last 4 hex characters: classic address poisoning.
export function lookalike(a, b) {
  if (!isAddr(a) || !isAddr(b)) return false;
  a = a.toLowerCase(); b = b.toLowerCase();
  return a !== b && a.slice(2, 6) === b.slice(2, 6) && a.slice(-4) === b.slice(-4);
}

const flagged = (info) => !!info && (info.is_scam === true || info.reputation === 'scam');

/**
 * Pure rule engine. `f` = facts gathered from the chain (any field may be null when unknown).
 * Returns { level: 'safe'|'warn'|'danger', score, verdict, findings[], decoded }.
 */
export function evaluate(f) {
  const out = [];
  const add = (level, code, title, detail) => out.push({ level, code, title, detail });
  const from = (f.from || '').toLowerCase();
  const to = (f.to || '').toLowerCase();
  const value = BigInt(f.value || 0);
  const dec = decode(f.data);
  const toIsContract = f.toCode != null ? f.toCode !== '0x' && f.toCode !== '0x0' : null;

  if (!to) add('warn', 'DEPLOY', 'Déploiement de contrat', 'Cette transaction crée un nouveau contrat. Vérifiez que vous savez ce que contient le code.');
  if (to && to === from) add('info', 'SELF', 'Envoi vers vous-même', 'La destination est votre propre adresse.');

  // Address poisoning: the destination imitates an address you already used.
  const known = (f.known || []).filter(isAddr).map((k) => k.toLowerCase());
  const twin = known.find((k) => lookalike(k, to));
  if (twin) add('danger', 'POISON', 'Adresse empoisonnée probable', `La destination ${short(to)} ressemble à ${short(twin)}, une adresse que vous avez déjà utilisée, mais ce n'est pas la même. C'est la technique de l'empoisonnement d'adresse.`);
  else if (to && value > 0n && known.length && !known.includes(to)) add('info', 'NEW_DEST', 'Nouvelle destination', "Vous n'avez jamais envoyé de fonds à cette adresse depuis Astra. Vérifiez-la caractère par caractère.");

  if (f.toInfo && flagged(f.toInfo)) add('danger', 'FLAGGED', "Adresse signalée par l'explorateur", "L'explorateur de Robinhood Chain marque cette adresse comme frauduleuse.");

  // Function-level rules
  if (dec && dec.fn) {
    const a = dec.args;
    const spenderIsEoa = f.spenderCode != null ? (f.spenderCode === '0x' || f.spenderCode === '0x0') : null;
    if (dec.fn === 'approve' || dec.fn === 'increaseAllowance' || dec.fn === 'permit' || dec.fn === 'permit2.approve') {
      const amt = BigInt(a.amount ?? a.added ?? a.value ?? 0);
      const sp = a.spender;
      if (dec.fn === 'approve' && amt === 0n) add('info', 'REVOKE', 'Révocation', `Vous retirez l'autorisation de ${short(sp)}. C'est une bonne pratique.`);
      else {
        const unlimited = amt >= (1n << 128n);
        if (spenderIsEoa) add('danger', 'APPROVE_EOA', 'Autorisation donnée à un wallet', `${short(sp)} n'est pas un contrat : c'est un wallet. Un protocole légitime ne demande presque jamais ça. Signature typique d'un drainer.`);
        if (f.spenderInfo && flagged(f.spenderInfo)) add('danger', 'APPROVE_FLAGGED', 'Bénéficiaire signalé', `${short(sp)} est signalé comme frauduleux par l'explorateur.`);
        if (unlimited) add(spenderIsEoa || (f.spenderInfo && f.spenderInfo.is_verified === false) ? 'danger' : 'warn', 'UNLIMITED', 'Autorisation illimitée', `${short(sp)} pourrait dépenser la totalité de ce token, maintenant et plus tard, sans nouvelle signature.`);
        else add('info', 'APPROVE', 'Autorisation limitée', `${short(sp)} pourra dépenser un montant défini de ce token.`);
        if (dec.fn === 'permit' || dec.fn === 'permit2.approve') add('warn', 'PERMIT', 'Signature de type Permit', "Ce type d'autorisation est souvent utilisé par les drainers car il passe inaperçu. Vérifiez le site qui le demande.");
        if (f.spenderInfo && f.spenderInfo.is_verified === false && spenderIsEoa === false) add('warn', 'UNVERIFIED_SPENDER', 'Contrat bénéficiaire non vérifié', "Son code source n'est pas publié sur l'explorateur.");
      }
    }
    if (dec.fn === 'setApprovalForAll') {
      if (a.approved) add('danger', 'APPROVE_ALL', 'Accès à toute la collection', `${short(a.operator)} pourrait transférer tous vos NFT de ce contrat. C'est la première arme des drainers de NFT.`);
      else add('info', 'REVOKE_ALL', 'Révocation', `Vous retirez l'accès de ${short(a.operator)} à cette collection.`);
    }
    if ((dec.fn === 'transferFrom' || dec.fn === 'safeTransferFrom') && a.from && a.from !== from) add('warn', 'PULL', 'Transfert depuis une autre adresse', `Le transfert part de ${short(a.from)}, pas de votre wallet.`);
    if (dec.fn === 'transfer') add('info', 'TOKEN_TRANSFER', 'Transfert de token', `Envoi de tokens vers ${short(a.to)}.`);
    if (dec.fn === 'transfer' && known.some((k) => lookalike(k, a.to))) add('danger', 'POISON_TOKEN', 'Destinataire du token suspect', `${short(a.to)} imite une adresse que vous avez déjà utilisée.`);
    if (dec.fn === 'multicall' || dec.fn === 'execute') add('info', 'BATCH', 'Appel groupé', "Plusieurs opérations sont regroupées. Astra ne peut pas toutes les détailler.");
  } else if (dec && !dec.fn) {
    if (toIsContract === false) add('warn', 'DATA_TO_EOA', 'Données envoyées à un wallet', "La transaction contient des données mais la destination n'est pas un contrat. Inhabituel.");
    else add('warn', 'UNKNOWN_CALL', 'Fonction non identifiée', `Astra ne reconnaît pas la fonction ${dec.selector}. Ne signez que si vous faites confiance au site qui la demande.`);
  }

  if (toIsContract && f.toInfo && f.toInfo.is_verified === false && !out.some((x) => x.code === 'UNVERIFIED_SPENDER')) add('warn', 'UNVERIFIED', 'Contrat non vérifié', "Le code source du contrat n'est pas publié sur l'explorateur.");

  // Value vs balance
  if (f.balance != null && value > 0n) {
    const bal = BigInt(f.balance);
    if (value > bal) add('danger', 'NO_FUNDS', 'Solde insuffisant', `Vous envoyez ${fmtEth(value)} ETH pour un solde de ${fmtEth(bal)} ETH.`);
    else if (bal > 0n && value * 100n >= bal * 50n) add('warn', 'BIG_SHARE', 'Montant élevé', `Cette transaction déplace ${(Number((value * 1000n) / bal) / 10).toFixed(1)} % de votre solde en ETH.`);
  }

  if (f.sim && f.sim.ok === false) add('danger', 'SIM_FAIL', 'La simulation échoue', `Le réseau rejette cette transaction${f.sim.error ? ` : « ${String(f.sim.error).slice(0, 140)} »` : ''}. Vous paieriez des frais pour rien.`);
  else if (f.sim && f.sim.ok) add('info', 'SIM_OK', 'Simulation réussie', 'Le réseau accepte cette transaction en l\'état.');

  const dangers = out.filter((x) => x.level === 'danger').length;
  const warns = out.filter((x) => x.level === 'warn').length;
  const score = Math.max(0, Math.min(100, 100 - dangers * 45 - warns * 15));
  const level = dangers ? 'danger' : warns ? 'warn' : 'safe';
  const verdict = level === 'danger' ? 'Astra recommande de bloquer cette transaction.'
    : level === 'warn' ? 'Prudence : vérifiez les points signalés avant de signer.'
    : 'Aucun signal de risque détecté.';
  const rank = { danger: 0, warn: 1, info: 2 };
  out.sort((x, y) => rank[x.level] - rank[y.level]);
  return { level, score, verdict, findings: out, decoded: dec };
}

const safe = (p) => p.then((v) => v, () => null);

/** Gathers facts for an unsigned transaction {from,to,value,data} and evaluates it. */
export async function analyzeTx(n, env, tx, known = [], mined = false) {
  const from = isAddr(tx.from) ? tx.from : null;
  const to = isAddr(tx.to) ? tx.to : null;
  const value = '0x' + BigInt(tx.value || 0).toString(16);
  const data = typeof tx.data === 'string' && /^0x[0-9a-fA-F]*$/.test(tx.data) ? tx.data : '0x';
  const dec = decode(data);
  const spender = dec && (dec.args.spender || dec.args.operator);

  const call = { from: from || undefined, to: to || undefined, value, data };
  const [toCode, balance, toInfo, spenderCode, spenderInfo, sim] = await Promise.all([
    to ? safe(rpc(n, env, 'eth_getCode', [to, 'latest'])) : null,
    from && !mined ? safe(rpc(n, env, 'eth_getBalance', [from, 'latest'])) : null,
    to ? scan(n, `/addresses/${to}`) : null,
    spender ? safe(rpc(n, env, 'eth_getCode', [spender, 'latest'])) : null,
    spender ? scan(n, `/addresses/${spender}`) : null,
    from && !mined ? rpc(n, env, 'eth_estimateGas', [call]).then((g) => ({ ok: true, gas: big(g).toString() }), (e) => (e && e.code != null ? { ok: false, error: e.message } : null)) : null,
  ]);
  const r = evaluate({ from, to, value, data, toCode, balance: balance != null ? big(balance).toString() : null, toInfo, spenderCode, spenderInfo, sim, known });
  return { ...r, facts: { network: n.name, chainId: n.id, from, to, value: fmtEth(big(value)), toIsContract: toCode ? toCode !== '0x' : null, gas: sim && sim.gas } };
}

/** Quantum-readiness of an address. Every ECDSA account is breakable by a large quantum computer
 *  once its public key is known; the key becomes public the first time the account signs. */
export async function quantum(n, env, address) {
  const [nonce, bal, code] = await Promise.all([
    rpc(n, env, 'eth_getTransactionCount', [address, 'latest']),
    rpc(n, env, 'eth_getBalance', [address, 'latest']),
    safe(rpc(n, env, 'eth_getCode', [address, 'latest'])),
  ]);
  return quantumScore({ nonce: Number(big(nonce)), balance: big(bal).toString(), isContract: !!code && code !== '0x' });
}

export function quantumScore({ nonce, balance, isContract }) {
  const factors = [];
  let score = 90; // ECDSA is never "quantum-proof": the ceiling stays below 100.
  factors.push({ ok: false, title: 'Signature ECDSA', detail: "Comme tous les wallets EVM, ce compte signe en ECDSA, un algorithme qu'un ordinateur quantique suffisamment puissant pourrait casser." });
  if (isContract) factors.push({ ok: true, title: 'Compte intelligent', detail: 'Ce compte est un contrat : sa sécurité dépend de sa logique de validation.' });
  if (nonce > 0) {
    score -= 45;
    factors.push({ ok: false, title: 'Clé publique exposée', detail: `Ce compte a signé ${nonce} transaction${nonce > 1 ? 's' : ''} : sa clé publique est inscrite on-chain.` });
    if (BigInt(balance) > 0n) { score -= 10; factors.push({ ok: false, title: 'Fonds sur une clé exposée', detail: 'Des fonds dorment sur une adresse dont la clé publique est connue.' }); }
  } else {
    factors.push({ ok: true, title: 'Clé publique cachée', detail: "Ce compte n'a jamais signé : seule l'empreinte (hash) de sa clé est publique, ce qui reste résistant." });
  }
  const tips = nonce > 0
    ? ["Gardez l'essentiel de vos fonds sur votre adresse Coffre, qui n'a jamais signé.", "N'utilisez l'adresse principale que pour vos opérations courantes."]
    : ["Recevez librement sur cette adresse : tant qu'elle ne signe pas, sa clé reste cachée.", 'Pour dépenser, préférez une autre adresse et laissez celle-ci en réserve.'];
  return { score, level: score >= 70 ? 'ok' : score >= 45 ? 'warn' : 'danger', nonce, factors, tips };
}

export async function analyzeHash(n, env, hash, known = []) {
  const tx = await rpc(n, env, 'eth_getTransactionByHash', [hash]);
  if (!tx) return null;
  const receipt = await safe(rpc(n, env, 'eth_getTransactionReceipt', [hash]));
  // Already mined: no balance check and no re-simulation.
  const r = await analyzeTx(n, env, { from: tx.from, to: tx.to, value: tx.value, data: tx.input }, known, true);
  r.facts.status = receipt ? (receipt.status === '0x1' ? 'confirmée' : 'échouée') : 'en attente';
  r.facts.hash = hash;
  return r;
}
