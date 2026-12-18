// Demo mode: a fictional Solana wallet and simulated attacks. Nothing here is real and nothing is sent.
(() => {
  const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const addr = () => Array.from(crypto.getRandomValues(new Uint8Array(44)), (b) => B58[b % 58]).join('');
  const sig = () => Array.from(crypto.getRandomValues(new Uint8Array(88)), (b) => B58[b % 58]).join('');
  const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;

  const MAIN = '7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9';
  const VAULT = 'mBKqcnGotbsSb5vNrdyhzZ5EhqZdids9QYiTRckvi7v';
  const FRIEND = 'FMUEmtxhU46GzhKF4FW9MLJdQWiLgjiXP9TYRWSrqTpV';
  const EXCHANGE = '6TcyBfPdBt1kjsvDZLzmBFnuMaLWiTaAt4RjUr9VA5YD';
  // Same first 4 and last 4 characters as FRIEND: an address-poisoning lookalike.
  const POISON = 'FMUEmtxhU46GZhKF4FW9MLJdQWiLgjiXP9TYRWSrqTpV';
  const DRAINER = '5WcE8o73vmsSZXeeWTLm3ty3fAJKCnBWRF6VuKUme5nu';
  const TOKEN_ACCT = 'HqznL4EpJTbWZmqqetb4sJPftBUN1s6uNdQURBAfAsBr';
  const U64_MAX = '18446744073709551615';

  window.Demo = {
    accounts: [
      { label: 'Main', address: MAIN, path: "m/44'/501'/0'/0'" },
      { label: 'Vault', address: VAULT, path: "m/44'/501'/1'/0'" },
    ],
    balances: { [MAIN]: '8425000000', [VAULT]: '21500000000' },
    known: [FRIEND, EXCHANGE],

    // Each scenario carries the decoded instructions the rule engine would see.
    scenarios: [
      { id: 'safe', label: 'Normal payment', to: FRIEND, amount: '0.5' },
      { id: 'poison', label: 'Poisoned address', to: POISON, amount: '4' },
      { id: 'owner', label: 'Token account takeover', to: DRAINER, amount: '0', what: `token.setAuthority(accountOwner → ${short(DRAINER)})`,
        ix: [{ program: 'token', type: 'setAuthority', account: TOKEN_ACCT, current: MAIN, kind: 'accountOwner', newAuthority: DRAINER }] },
      { id: 'delegate', label: 'Unlimited delegate', to: DRAINER, amount: '0', what: `token.approve(${short(DRAINER)}, unlimited)`,
        ix: [{ program: 'token', type: 'approve', source: TOKEN_ACCT, delegate: DRAINER, owner: MAIN, amount: U64_MAX }] },
    ],

    // Live threat feed
    threats: [
      { level: 'danger', title: 'Token account takeover blocked', sub: () => `setAuthority · new owner ${short(addr())}`, saved: 3.2 },
      { level: 'danger', title: 'Poisoned address detected', sub: () => `imitates Lea · ${short(POISON)}`, saved: 4 },
      { level: 'warn', title: 'Dust received from a lookalike address', sub: () => `0.000001 SOL · ${short(POISON)} → added to blocklist`, saved: 0 },
      { level: 'danger', title: 'Durable-nonce signature refused', sub: () => 'unknown site · pre-signed drain', saved: 1.4 },
      { level: 'safe', title: 'Transaction allowed', sub: () => '0.2 SOL → Lea · known destination', saved: 0 },
      { level: 'danger', title: 'Unlimited delegate blocked', sub: () => `approve · delegate ${short(addr())}`, saved: 2.1 },
      { level: 'warn', title: 'Unrecognised program', sub: () => `call ${short(addr())} · could not be read`, saved: 0 },
      { level: 'danger', title: 'Hidden SOL outflow caught', sub: () => 'simulation: −6.8 SOL, claimed 0', saved: 6.8 },
    ],

    journal: [
      { t: Date.now() - 3600e3 * 5, level: 'danger', title: 'Token account takeover blocked', sub: `setAuthority · new owner ${short(DRAINER)}` },
      { t: Date.now() - 3600e3 * 26, level: 'safe', title: '1 SOL transfer allowed', sub: 'to Lea · known destination' },
      { t: Date.now() - 3600e3 * 49, level: 'danger', title: 'Poisoned address blocked', sub: `imitates Lea · ${short(POISON)}` },
    ],
    stats: { analysed: 128, blocked: 9, saved: 38.6 },

    reply(q) {
      const s = q.toLowerCase();
      if (/phrase|seed|private|key/.test(s)) return 'Never share your recovery phrase, with me or anyone. Astrawall will never ask for it. If you pasted it somewhere, treat it as compromised and create a new wallet.';
      if (/quant/.test(s)) return 'On Solana your address is your public key, so it is always visible, and Ed25519 is not quantum-proof. No Solana wallet is today. What Astrawall does is keep what is at stake small: most of your SOL sits on the Vault, which you rarely sign with.';
      if (/poison|lookalike/.test(s)) return 'Address poisoning is when an attacker creates an address that starts and ends like one of your contacts, then sends you a tiny amount so it shows up in your history. Copy the wrong one and your SOL goes to them. Astrawall compares every destination with your contacts and blocks lookalikes.';
      if (/owner|authority|takeover/.test(s)) return 'On Solana, your tokens live in token accounts that you own. A drainer asks you to sign setAuthority, which hands ownership of that account to them. One signature and everything in it is theirs. Astrawall blocks it every time.';
      if (/delegat|approv|drain|nonce/.test(s)) return 'A delegate can move tokens from your account without asking again. Unlimited, it lasts until you revoke it. Durable nonces are the other trick: a signed transaction that never expires and can be sent weeks later. Astrawall blocks unlimited delegates and flags every durable nonce.';
      if (/block|why/.test(s)) return 'The last blocked transaction tried to change the owner of one of your token accounts to an unknown address. That is the classic Solana drainer move. Nothing was signed and your tokens did not move.';
      return 'I am Astra Core. In the demo I answer with prepared examples. Ask me what address poisoning is, why a transaction was blocked, or how a token account takeover works.';
    },
    fakeSig: sig,
  };
})();
