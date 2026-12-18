// Solana: network config, JSON-RPC, base58. Standard library only.

export const NETS = {
  mainnet: {
    key: 'mainnet', name: 'Solana', cluster: 'mainnet-beta',
    rpcEnv: 'SOLANA_RPC_MAINNET', rpc: 'https://api.mainnet-beta.solana.com',
    explorer: 'https://solscan.io', q: '',
  },
  devnet: {
    key: 'devnet', name: 'Solana Devnet', cluster: 'devnet',
    rpcEnv: 'SOLANA_RPC_DEVNET', rpc: 'https://api.devnet.solana.com',
    explorer: 'https://solscan.io', q: '?cluster=devnet',
  },
};

export const net = (k) => NETS[k] || NETS.mainnet;
export const rpcUrl = (n, env) => (env && env[n.rpcEnv]) || n.rpc;

// Methods the browser may call through /api/rpc: reads, simulation, and sending an already-signed tx.
export const RPC_ALLOWED = new Set([
  'getHealth', 'getVersion', 'getSlot', 'getBlockHeight', 'getBalance', 'getAccountInfo',
  'getMultipleAccounts', 'getLatestBlockhash', 'isBlockhashValid', 'getFeeForMessage',
  'getMinimumBalanceForRentExemption', 'getSignatureStatuses', 'getSignaturesForAddress',
  'getTransaction', 'getTokenAccountsByOwner', 'getTokenAccountBalance', 'getRecentPrioritizationFees',
  'simulateTransaction', 'sendTransaction',
]);

export class RpcError extends Error {
  constructor(message, code, data) { super(message); this.code = code; this.data = data; }
}

let fetchImpl = (...a) => fetch(...a);
export const _setFetch = (f) => { fetchImpl = f; }; // tests

export async function rawRpc(n, env, payload, timeoutMs = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(rpcUrl(n, env), {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload), signal: ctl.signal,
    });
    if (!r.ok) throw new RpcError(`RPC HTTP ${r.status}`, 'HTTP');
    return await r.json();
  } finally { clearTimeout(t); }
}

export async function rpc(n, env, method, params = []) {
  const j = await rawRpc(n, env, { jsonrpc: '2.0', id: 1, method, params });
  if (j.error) throw new RpcError(j.error.message || 'RPC error', j.error.code, j.error.data);
  return j.result;
}

/* ---------- base58 ---------- */
const ALPHA = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const MAP = Object.fromEntries([...ALPHA].map((c, i) => [c, i]));

export function b58encode(bytes) {
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let out = ''; while (n > 0n) { out = ALPHA[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b === 0) out = '1' + out; else break; }
  return out;
}
export function b58decode(s) {
  if (typeof s !== 'string' || !s) return null;
  let n = 0n; for (const c of s) { const v = MAP[c]; if (v === undefined) return null; n = n * 58n + BigInt(v); }
  const out = []; while (n > 0n) { out.unshift(Number(n % 256n)); n /= 256n; }
  for (const c of s) { if (c === '1') out.unshift(0); else break; }
  return Uint8Array.from(out);
}

export const isAddr = (a) => typeof a === 'string' && a.length >= 32 && a.length <= 44 && (b58decode(a) || []).length === 32;
export const isSig = (s) => typeof s === 'string' && s.length >= 64 && s.length <= 90 && (b58decode(s) || []).length === 64;
export const LAMPORTS = 1_000_000_000n;
export const fmtSol = (lamports) => {
  const v = BigInt(lamports || 0), neg = v < 0n, a = neg ? -v : v;
  const whole = a / LAMPORTS, frac = (a % LAMPORTS).toString().padStart(9, '0').slice(0, 6).replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole}${frac ? '.' + frac : ''}`;
};
