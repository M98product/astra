// Decodes a serialized Solana transaction (legacy or v0) and the instructions Astrawall cares about.
import { b58encode } from './chain.js';

export const PROGRAMS = {
  SYSTEM: '11111111111111111111111111111111',
  TOKEN: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  TOKEN22: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  ATA: 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  COMPUTE: 'ComputeBudget111111111111111111111111111111',
  MEMO: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  MEMO1: 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
};
export const KNOWN_PROGRAMS = new Set(Object.values(PROGRAMS));
export const U64_MAX = (1n << 64n) - 1n;

function reader(buf) {
  let o = 0;
  const need = (n) => { if (o + n > buf.length) throw new Error('truncated'); };
  return {
    get off() { return o; },
    u8() { need(1); return buf[o++]; },
    bytes(n) { need(n); const b = buf.subarray(o, o + n); o += n; return b; },
    cu16() { let v = 0, s = 0; for (;;) { const b = this.u8(); v |= (b & 0x7f) << s; if (!(b & 0x80)) return v; s += 7; if (s > 14) throw new Error('bad length'); } },
  };
}

/** Parses a base64 wire transaction. Throws on malformed input. */
export function parseTx(b64) {
  const buf = Buffer.from(String(b64 || ''), 'base64');
  if (buf.length < 64) throw new Error('too short');
  const r = reader(buf);
  const nsig = r.cu16(); if (nsig > 32) throw new Error('bad signature count');
  for (let i = 0; i < nsig; i++) r.bytes(64);
  let version = 'legacy';
  if (buf[r.off] & 0x80) { version = r.u8() & 0x7f; }
  const header = { required: r.u8(), roSigned: r.u8(), roUnsigned: r.u8() };
  const nk = r.cu16(); if (nk > 256) throw new Error('bad key count');
  const keys = []; for (let i = 0; i < nk; i++) keys.push(b58encode(r.bytes(32)));
  r.bytes(32); // recent blockhash
  const nix = r.cu16(); if (nix > 64) throw new Error('bad instruction count');
  const raw = [];
  for (let i = 0; i < nix; i++) {
    const p = r.u8(), na = r.cu16(), acc = []; for (let j = 0; j < na; j++) acc.push(r.u8());
    const dl = r.cu16(); raw.push({ p, acc, data: Buffer.from(r.bytes(dl)) });
  }
  let lookups = 0;
  if (version !== 'legacy') {
    const nl = r.cu16();
    for (let i = 0; i < nl; i++) { r.bytes(32); const w = r.cu16(); r.bytes(w); const ro = r.cu16(); r.bytes(ro); lookups += 1; }
  }
  const key = (i) => (i < keys.length ? keys[i] : null); // null = loaded from a lookup table
  return {
    version, lookups, keys,
    signers: keys.slice(0, header.required),
    payer: keys[0],
    instructions: raw.map((x) => ({ programId: key(x.p), accounts: x.acc.map(key), data: x.data })),
  };
}

const u64 = (d, o) => d.readBigUInt64LE(o);

/** Turns a raw instruction into { program, type, ...fields } for the rule engine. */
export function decodeIx(ix) {
  const { programId: p, accounts: a, data: d } = ix;
  try {
    if (p === PROGRAMS.SYSTEM && d.length >= 4) {
      const t = d.readUInt32LE(0);
      if (t === 2) return { program: 'system', type: 'transfer', from: a[0], to: a[1], lamports: u64(d, 4).toString() };
      if (t === 1) return { program: 'system', type: 'assign', account: a[0], owner: b58encode(d.subarray(4, 36)) };
      if (t === 10) return { program: 'system', type: 'assign', account: a[0], owner: b58encode(d.subarray(d.length - 32)) };
      if (t === 4) return { program: 'system', type: 'advanceNonce', nonce: a[0] };
      if (t === 0) return { program: 'system', type: 'createAccount', from: a[0], account: a[1] };
      if (t === 11) return { program: 'system', type: 'transfer', from: a[0], to: a[2], lamports: u64(d, 4).toString() };
      return { program: 'system', type: 'other' };
    }
    if ((p === PROGRAMS.TOKEN || p === PROGRAMS.TOKEN22) && d.length >= 1) {
      const t = d[0], pr = p === PROGRAMS.TOKEN22 ? 'token22' : 'token';
      if (t === 3) return { program: pr, type: 'transfer', source: a[0], dest: a[1], owner: a[2], amount: u64(d, 1).toString() };
      if (t === 12) return { program: pr, type: 'transfer', source: a[0], mint: a[1], dest: a[2], owner: a[3], amount: u64(d, 1).toString(), decimals: d[9] };
      if (t === 4) return { program: pr, type: 'approve', source: a[0], delegate: a[1], owner: a[2], amount: u64(d, 1).toString() };
      if (t === 13) return { program: pr, type: 'approve', source: a[0], mint: a[1], delegate: a[2], owner: a[3], amount: u64(d, 1).toString(), decimals: d[9] };
      if (t === 5) return { program: pr, type: 'revoke', source: a[0], owner: a[1] };
      if (t === 6) {
        const kind = ['mintTokens', 'freezeAccount', 'accountOwner', 'closeAccount'][d[1]] || 'other';
        const newAuth = d[2] === 1 ? b58encode(d.subarray(3, 35)) : null;
        return { program: pr, type: 'setAuthority', account: a[0], current: a[1], kind, newAuthority: newAuth };
      }
      if (t === 9) return { program: pr, type: 'closeAccount', account: a[0], dest: a[1], owner: a[2] };
      return { program: pr, type: 'other' };
    }
    if (p === PROGRAMS.COMPUTE) return { program: 'compute', type: 'budget' };
    if (p === PROGRAMS.ATA) return { program: 'ata', type: 'create' };
    if (p === PROGRAMS.MEMO || p === PROGRAMS.MEMO1) return { program: 'memo', type: 'memo', text: d.toString('utf8').slice(0, 200) };
  } catch { /* fall through */ }
  return { program: 'unknown', type: 'unknown', programId: p };
}
