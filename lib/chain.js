// Robinhood Chain (Arbitrum Orbit L2, gas in ETH): network config + JSON-RPC + explorer helpers.
// Standard library only.

export const NETS = {
  testnet: {
    key: 'testnet', id: 46630, name: 'Robinhood Chain Testnet',
    rpcEnv: 'ROBINHOOD_RPC_TESTNET', rpc: 'https://rpc.testnet.chain.robinhood.com',
    explorer: 'https://explorer.testnet.chain.robinhood.com',
  },
  mainnet: {
    key: 'mainnet', id: 4663, name: 'Robinhood Chain',
    rpcEnv: 'ROBINHOOD_RPC_MAINNET', rpc: 'https://rpc.mainnet.chain.robinhood.com',
    explorer: 'https://robinhoodchain.blockscout.com',
  },
};

export const net = (k) => NETS[k] || NETS.testnet;
export const rpcUrl = (n, env) => (env && env[n.rpcEnv]) || n.rpc;

// Methods the browser may call through /api/rpc. Read calls + broadcasting an already-signed tx.
export const RPC_ALLOWED = new Set([
  'eth_chainId', 'net_version', 'eth_blockNumber', 'eth_getBalance', 'eth_getTransactionCount',
  'eth_getCode', 'eth_call', 'eth_estimateGas', 'eth_gasPrice', 'eth_maxPriorityFeePerGas',
  'eth_feeHistory', 'eth_getBlockByNumber', 'eth_getTransactionByHash', 'eth_getTransactionReceipt',
  'eth_sendRawTransaction',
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

// Blockscout v2 (best effort: returns null when the explorer is unreachable or has no API).
export async function scan(n, path, timeoutMs = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(`${n.explorer}/api/v2${path}`, { headers: { accept: 'application/json' }, signal: ctl.signal });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; } finally { clearTimeout(t); }
}

export const isAddr = (a) => typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a);
export const isHash = (h) => typeof h === 'string' && /^0x[0-9a-fA-F]{64}$/.test(h);
export const big = (hex) => { try { return BigInt(hex || '0x0'); } catch { return 0n; } };
