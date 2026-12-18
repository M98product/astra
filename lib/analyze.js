// Astrawall firewall for Solana: decodes a transaction, simulates it, and applies deterministic rules.
// The rules decide the verdict. Astra Core (the AI) only explains it in plain language.
import { rpc, isAddr, fmtSol } from './chain.js';
import { parseTx, decodeIx, KNOWN_PROGRAMS, U64_MAX } from './solana-tx.js';

const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '?');

// Two different addresses sharing their first and last 4 characters: classic address poisoning.
export function lookalike(a, b) {
  if (!isAddr(a) || !isAddr(b) || a === b) return false;
  return a.slice(0, 4) === b.slice(0, 4) && a.slice(-4) === b.slice(-4);
}

/**
 * Pure rule engine. Facts:
 *  user, payer, ix[] (decoded instructions), unknownPrograms[], lookups, balance (lamports),
 *  sim {ok, err, post} (post = user lamports after simulation), known[] (addresses already paid).
 */
export function evaluate(f) {
  const out = [];
  const add = (level, code, title, detail) => out.push({ level, code, title, detail });
  const user = f.user || null;
  const ix = Array.isArray(f.ix) ? f.ix : [];
  const known = (f.known || []).filter(isAddr);
  let solOut = 0n;

  if (f.payer && user && f.payer !== user) add('info', 'PAYER', 'Someone else pays the fees', `The fee payer is ${short(f.payer)}, not your wallet.`);
  if (ix[0] && ix[0].type === 'advanceNonce') add('warn', 'NONCE', 'Durable nonce', 'Once signed, this transaction never expires: whoever holds it can send it days or weeks later. Scammers use this to collect signatures now and drain later.');

  for (const x of ix) {
    if (x.program === 'system' && x.type === 'assign' && (!user || x.account === user)) {
      add('danger', 'ASSIGN', 'Hands your account to a program', `Your account would be reassigned to the program ${short(x.owner)}. It could then move your SOL without asking you. Classic Solana drainer.`);
    }
    if (x.program === 'system' && x.type === 'transfer' && (!user || x.from === user)) {
      const v = BigInt(x.lamports || 0); solOut += v;
      const twin = known.find((k) => lookalike(k, x.to));
      if (twin) add('danger', 'POISON', 'Likely poisoned address', `The destination ${short(x.to)} looks like ${short(twin)}, an address you have paid before, but it is not the same one. This is the address-poisoning trick.`);
      else if (v > 0n && known.length && !known.includes(x.to)) add('info', 'NEW_DEST', 'New destination', 'You have never sent SOL to this address from Astrawall. Check it character by character.');
      if (x.to === user) add('info', 'SELF', 'Sending to yourself', 'The destination is your own address.');
    }
    if ((x.program === 'token' || x.program === 'token22') && x.type === 'setAuthority') {
      if (x.kind === 'accountOwner') add('danger', 'OWNER_CHANGE', 'Gives away a token account', `Ownership of one of your token accounts would pass to ${short(x.newAuthority)}. Everything in it would be theirs. The most common Solana drainer instruction.`);
      else if (x.kind === 'closeAccount') add('warn', 'CLOSE_AUTH', 'Changes who can close a token account', `${short(x.newAuthority)} could close the account and collect its rent.`);
      else add('warn', 'AUTHORITY', 'Authority change', `An authority (${x.kind}) of a token account or mint is being changed.`);
    }
    if ((x.program === 'token' || x.program === 'token22') && x.type === 'approve') {
      const amt = BigInt(x.amount || 0);
      if (amt === 0n) add('info', 'APPROVE_ZERO', 'Zero delegation', 'The delegate gets no spending power.');
      else if (amt >= U64_MAX / 2n) add('danger', 'UNLIMITED', 'Unlimited delegate', `${short(x.delegate)} could move every token in this account, now or later, without another signature.`);
      else add('warn', 'DELEGATE', 'Spending delegate', `${short(x.delegate)} would be allowed to move up to ${x.decimals != null ? (Number(amt) / 10 ** x.decimals).toLocaleString('en-US') : amt.toString()} tokens from this account.`);
    }
    if ((x.program === 'token' || x.program === 'token22') && x.type === 'revoke') add('info', 'REVOKE', 'Revokes a delegate', 'You are removing a spending delegate. Good practice.');
    if ((x.program === 'token' || x.program === 'token22') && x.type === 'closeAccount' && user && x.dest !== user) add('warn', 'CLOSE_ELSEWHERE', 'Account rent goes to someone else', `A token account is closed and its SOL rent is sent to ${short(x.dest)}, not to you.`);
    if ((x.program === 'token' || x.program === 'token22') && x.type === 'transfer') add('info', 'TOKEN_TRANSFER', 'Token transfer', `Tokens leave ${short(x.source)} for ${short(x.dest)}.`);
  }

  const unknown = [...new Set(f.unknownPrograms || [])];
  if (unknown.length) add('warn', 'UNKNOWN_PROGRAM', unknown.length > 1 ? `${unknown.length} unrecognised programs` : 'Unrecognised program', `Astrawall cannot read what ${unknown.map(short).join(', ')} will do. Only sign if you trust the site requesting it.`);
  if (f.lookups) add('info', 'LOOKUPS', 'Address lookup tables', 'Some accounts are loaded from lookup tables and could not be checked one by one.');

  if (f.balance != null && solOut > 0n) {
    const bal = BigInt(f.balance);
    if (solOut > bal) add('danger', 'NO_FUNDS', 'Insufficient balance', `You are sending ${fmtSol(solOut)} SOL with a balance of ${fmtSol(bal)} SOL.`);
    else if (bal > 0n && solOut * 100n >= bal * 50n) add('warn', 'BIG_SHARE', 'Large amount', `This transaction moves ${(Number((solOut * 1000n) / bal) / 10).toFixed(1)}% of your SOL.`);
  }

  if (f.simUnavailable) add('warn', 'NO_SIM', 'Simulation unavailable', 'Astrawall could not reach Solana to simulate this transaction. The verdict is based on decoding alone.');
  if (f.sim && f.sim.ok === false) add('danger', 'SIM_FAIL', 'Simulation fails', `Solana rejects this transaction${f.sim.err ? `: "${String(f.sim.err).slice(0, 140)}"` : ''}. You would pay fees for nothing.`);
  else if (f.sim && f.sim.ok) {
    if (f.sim.post != null && f.balance != null) {
      const drop = BigInt(f.balance) - BigInt(f.sim.post);
      if (drop > solOut + 20_000_000n) add('danger', 'HIDDEN_OUTFLOW', 'Hidden SOL outflow', `The simulation shows your balance dropping by ${fmtSol(drop)} SOL, more than the ${fmtSol(solOut)} SOL this transaction claims to send.`);
      else add('info', 'SIM_OK', 'Simulation passed', `Solana accepts this transaction. Your balance would change by ${drop > 0n ? '−' : '+'}${fmtSol(drop > 0n ? drop : -drop)} SOL, fees included.`);
    } else add('info', 'SIM_OK', 'Simulation passed', 'Solana accepts this transaction as is.');
  }

  const dangers = out.filter((x) => x.level === 'danger').length;
  const warns = out.filter((x) => x.level === 'warn').length;
  const score = Math.max(0, Math.min(100, 100 - dangers * 45 - warns * 15));
  const level = dangers ? 'danger' : warns ? 'warn' : 'safe';
  const verdict = level === 'danger' ? 'Astrawall recommends blocking this transaction.'
    : level === 'warn' ? 'Caution: review the flagged points before signing.'
    : 'No risk signal detected.';
  const rank = { danger: 0, warn: 1, info: 2 };
  out.sort((x, y) => rank[x.level] - rank[y.level]);
  return { level, score, verdict, findings: out, solOut: solOut.toString() };
}

export function decodeAll(b64) {
  const tx = parseTx(b64);
  const ix = tx.instructions.map(decodeIx);
  const unknownPrograms = tx.instructions.filter((x) => x.programId && !KNOWN_PROGRAMS.has(x.programId)).map((x) => x.programId);
  return { tx, ix, unknownPrograms };
}

const safe = (p) => p.then((v) => v, () => null);

/** Analyses an unsigned (or signed, not yet sent) base64 transaction for `user`. */
export async function analyzeTx(n, env, b64, user, known = []) {
  const { tx, ix, unknownPrograms } = decodeAll(b64);
  const who = isAddr(user) ? user : tx.payer;
  const [bal, sim] = await Promise.all([
    safe(rpc(n, env, 'getBalance', [who, { commitment: 'confirmed' }])),
    rpc(n, env, 'simulateTransaction', [b64, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: [who] } }])
      .then((r) => { const v = r && r.value; if (!v) return null; const acc = v.accounts && v.accounts[0]; return { ok: !v.err, err: v.err ? JSON.stringify(v.err) : null, post: acc ? String(acc.lamports) : null }; }, () => null),
  ]);
  const balance = bal && bal.value != null ? String(bal.value) : null;
  const r = evaluate({ user: who, payer: tx.payer, ix, unknownPrograms, lookups: tx.lookups > 0, balance, sim, simUnavailable: !sim, known });
  const transfer = ix.find((x) => x.program === 'system' && x.type === 'transfer');
  return { ...r, decoded: ix.map((x) => `${x.program}.${x.type}`), facts: { network: n.name, user: who, to: transfer ? transfer.to : null, value: fmtSol(r.solOut), instructions: ix.length } };
}

/** Analyses a transaction that is already on-chain, by signature. */
export async function analyzeSig(n, env, sig, known = []) {
  const t = await rpc(n, env, 'getTransaction', [sig, { encoding: 'base64', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]);
  if (!t) return null;
  const b64 = Array.isArray(t.transaction) ? t.transaction[0] : t.transaction;
  const { tx, ix, unknownPrograms } = decodeAll(b64);
  const r = evaluate({ user: tx.payer, payer: tx.payer, ix, unknownPrograms, lookups: tx.lookups > 0, known });
  const transfer = ix.find((x) => x.program === 'system' && x.type === 'transfer');
  return { ...r, decoded: ix.map((x) => `${x.program}.${x.type}`), facts: { network: n.name, user: tx.payer, to: transfer ? transfer.to : null, value: fmtSol(r.solOut), status: t.meta && t.meta.err ? 'failed' : 'confirmed', signature: sig, instructions: ix.length } };
}
