// Demo mode: a fictional wallet and simulated attacks. Nothing here is real and nothing is sent.
(() => {
  const rh = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  const addr = () => '0x' + rh(20);
  const pad = (h) => h.replace(/^0x/, '').padStart(64, '0');

  const FRIEND = '0x5c3e9a1b7d2f4e6a8c0b1d3f5e7a9c2b4d6f1e8a';
  const EXCHANGE = '0x9f2c41d8e7b6a5c4d3e2f1a0b9c8d7e6f5a4b3c2';
  // Same first 4 and last 4 hex characters as FRIEND: an address-poisoning lookalike.
  const POISON = '0x5c3e' + '00d1ab0c4f9e7a2b6c8d0e1f3a5b7c9d' + '1e8a';
  const DRAINER = '0x' + 'dead' + rh(18);
  const SHADY_TOKEN = '0x' + rh(20);

  const D = {
    accounts: [
      { label: 'Main', address: '0x7a3f2b8c9d1e4f5a6b7c8d9e0f1a2b3c4d5e6f71', path: "m/44'/60'/0'/0/0" },
      { label: 'Vault', address: '0x1b4e6d8f0a2c4e6a8c0e2a4c6e8a0c2e4a6c8e09', path: "m/44'/60'/0'/0/1" },
    ],
    balances: { '0x7a3f2b8c9d1e4f5a6b7c8d9e0f1a2b3c4d5e6f71': '842500000000000000', '0x1b4e6d8f0a2c4e6a8c0e2a4c6e8a0c2e4a6c8e09': '2150000000000000000' },
    quantum: {
      '0x7a3f2b8c9d1e4f5a6b7c8d9e0f1a2b3c4d5e6f71': { nonce: 37, balance: '842500000000000000', isContract: false },
      '0x1b4e6d8f0a2c4e6a8c0e2a4c6e8a0c2e4a6c8e09': { nonce: 0, balance: '2150000000000000000', isContract: false },
    },
    known: [FRIEND, EXCHANGE],
    contacts: { [FRIEND.toLowerCase()]: 'Lea', [EXCHANGE.toLowerCase()]: 'Exchange' },

    scenarios: [
      { id: 'safe', label: 'Normal payment', to: FRIEND, amount: '0.05', data: '0x', toCode: '0x' },
      { id: 'poison', label: 'Poisoned address', to: POISON, amount: '0.4', data: '0x', toCode: '0x' },
      { id: 'drain', label: 'Drainer approval', to: SHADY_TOKEN, amount: '0', data: '0x095ea7b3' + pad(DRAINER) + 'f'.repeat(64), toCode: '0x6080', spenderCode: '0x', toInfo: { is_verified: false } },
      { id: 'nft', label: 'setApprovalForAll', to: SHADY_TOKEN, amount: '0', data: '0xa22cb465' + pad(DRAINER) + pad('1'), toCode: '0x6080', toInfo: { is_verified: false } },
    ],

    // Live threat feed
    threats: [
      { level: 'danger', title: 'Unlimited approval blocked', sub: () => `approve · spender ${short(addr())} (wallet)`, saved: 0.84 },
      { level: 'danger', title: 'Poisoned address detected', sub: () => `imitates Lea · ${short(POISON)}`, saved: 0.4 },
      { level: 'warn', title: 'Dust received from a lookalike address', sub: () => `0 ETH · ${short(POISON)} → added to blocklist`, saved: 0 },
      { level: 'danger', title: 'Permit signature intercepted', sub: () => `unknown site · spender ${short(addr())}`, saved: 0.32 },
      { level: 'safe', title: 'Transaction allowed', sub: () => '0.02 ETH → Lea · known destination', saved: 0 },
      { level: 'danger', title: 'setApprovalForAll blocked', sub: () => `whole collection · operator ${short(addr())}`, saved: 1.2 },
      { level: 'warn', title: 'Unverified contract', sub: () => `call ${short(addr())} · no source code`, saved: 0 },
      { level: 'safe', title: 'Recommended revocation applied', sub: () => 'approve(0) · old DEX', saved: 0 },
    ],

    journal: [
      { t: Date.now() - 3600e3 * 5, level: 'danger', title: 'Unlimited approval blocked', sub: 'approve · spender 0xdead…91c2' },
      { t: Date.now() - 3600e3 * 26, level: 'safe', title: '0.1 ETH transfer allowed', sub: 'to Lea · known destination' },
      { t: Date.now() - 3600e3 * 49, level: 'danger', title: 'Poisoned address blocked', sub: `imitates Lea · ${short(POISON)}` },
    ],
    stats: { analysed: 128, blocked: 9, saved: 3.64 },

    reply(q) {
      const s = q.toLowerCase();
      if (/phrase|seed|private|key/.test(s)) return 'Never share your recovery phrase, with me or anyone. Astra will never ask for it. If you pasted it somewhere, treat it as compromised and create a new wallet.';
      if (/quant/.test(s)) return 'Your Main address has already signed 37 transactions: its public key is visible on-chain, hence its score of 35. Your Vault has never signed, so its key stays hidden (score 90). Keep most funds on the Vault and use Main for everyday activity.';
      if (/poison|lookalike/.test(s)) return 'Address poisoning is when an attacker creates an address that starts and ends like one of your contacts, then sends you a tiny transaction so it shows up in your history. Copy the wrong one and your funds go to them. Astra compares every destination with your contacts and blocks lookalikes.';
      if (/approv|allow|drain|permit/.test(s)) return 'An approval lets a contract spend your tokens without asking again. If unlimited, it stays valid forever. Drainers ask for one, then empty the wallet later. Astra blocks approvals given to a plain wallet and flags every unlimited one.';
      if (/block|why/.test(s)) return 'The last blocked transaction asked for an unlimited approval in favour of an address that is not a contract. No serious protocol does that: it is the typical drainer signature. Nothing was signed and your funds did not move.';
      return 'I am Astra Core. In the demo I answer with prepared examples. Ask me what address poisoning is, why a transaction was blocked, or what your quantum score means.';
    },
    fakeHash: () => '0x' + rh(32),
  };
  function short(a) { return `${a.slice(0, 6)}…${a.slice(-4)}`; }
  window.Demo = D;
})();
