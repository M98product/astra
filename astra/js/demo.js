// Demo mode: a fictional wallet and simulated attacks. Nothing here is real and nothing is sent.
(() => {
  const rh = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  const addr = () => '0x' + rh(20);
  const pad = (h) => h.replace(/^0x/, '').padStart(64, '0');

  const FRIEND = '0x5c3e9a1b7d2f4e6a8c0b1d3f5e7a9c2b4d6f1e8a';
  const EXCHANGE = '0x9f2c41d8e7b6a5c4d3e2f1a0b9c8d7e6f5a4b3c2';
  // Same first 4 and last 4 hex characters as FRIEND: an address-poisoning lookalike.
  const POISON = '0x5c3e' + '00d1ab0c4f9e7a2b6c8d0e1f3a5b7c9d' + '1e8a';
  const DRAINER = '0x' + 'dead' + rh(16);
  const SHADY_TOKEN = '0x' + rh(20);

  const D = {
    accounts: [
      { label: 'Principal', address: '0x7a3f2b8c9d1e4f5a6b7c8d9e0f1a2b3c4d5e6f71', path: "m/44'/60'/0'/0/0" },
      { label: 'Coffre', address: '0x1b4e6d8f0a2c4e6a8c0e2a4c6e8a0c2e4a6c8e09', path: "m/44'/60'/0'/0/1" },
    ],
    balances: { '0x7a3f2b8c9d1e4f5a6b7c8d9e0f1a2b3c4d5e6f71': '842500000000000000', '0x1b4e6d8f0a2c4e6a8c0e2a4c6e8a0c2e4a6c8e09': '2150000000000000000' },
    quantum: {
      '0x7a3f2b8c9d1e4f5a6b7c8d9e0f1a2b3c4d5e6f71': { nonce: 37, balance: '842500000000000000', isContract: false },
      '0x1b4e6d8f0a2c4e6a8c0e2a4c6e8a0c2e4a6c8e09': { nonce: 0, balance: '2150000000000000000', isContract: false },
    },
    known: [FRIEND, EXCHANGE],
    contacts: { [FRIEND.toLowerCase()]: 'Léa', [EXCHANGE.toLowerCase()]: 'Exchange' },

    scenarios: [
      { id: 'safe', label: 'Envoi normal', to: FRIEND, amount: '0.05', data: '0x', toCode: '0x' },
      { id: 'poison', label: 'Adresse empoisonnée', to: POISON, amount: '0.4', data: '0x', toCode: '0x' },
      { id: 'drain', label: 'Approbation à un drainer', to: SHADY_TOKEN, amount: '0', data: '0x095ea7b3' + pad(DRAINER) + 'f'.repeat(64), toCode: '0x6080', spenderCode: '0x', toInfo: { is_verified: false } },
      { id: 'nft', label: 'setApprovalForAll', to: SHADY_TOKEN, amount: '0', data: '0xa22cb465' + pad(DRAINER) + pad('1'), toCode: '0x6080', toInfo: { is_verified: false } },
    ],

    // Live threat feed
    threats: [
      { level: 'danger', title: 'Autorisation illimitée bloquée', sub: () => `approve · spender ${short(addr())} (wallet)`, saved: 0.84 },
      { level: 'danger', title: 'Adresse empoisonnée détectée', sub: () => `imite Léa · ${short(POISON)}`, saved: 0.4 },
      { level: 'warn', title: 'Dust reçu depuis une adresse sosie', sub: () => `0 ETH · ${short(POISON)} → ajouté à la liste noire`, saved: 0 },
      { level: 'danger', title: 'Signature Permit interceptée', sub: () => `site inconnu · spender ${short(addr())}`, saved: 0.32 },
      { level: 'safe', title: 'Transaction autorisée', sub: () => `0,02 ETH → Léa · destination connue`, saved: 0 },
      { level: 'danger', title: 'setApprovalForAll bloqué', sub: () => `collection entière · opérateur ${short(addr())}`, saved: 1.2 },
      { level: 'warn', title: 'Contrat non vérifié', sub: () => `appel ${short(addr())} · code source absent`, saved: 0 },
      { level: 'safe', title: 'Révocation recommandée appliquée', sub: () => `approve(0) · ancien DEX`, saved: 0 },
    ],

    journal: [
      { t: Date.now() - 3600e3 * 5, level: 'danger', title: 'Autorisation illimitée bloquée', sub: 'approve · spender 0xdead…91c2' },
      { t: Date.now() - 3600e3 * 26, level: 'safe', title: 'Envoi de 0,1 ETH autorisé', sub: 'vers Léa · destination connue' },
      { t: Date.now() - 3600e3 * 49, level: 'danger', title: 'Adresse empoisonnée bloquée', sub: `imite Léa · ${short(POISON)}` },
    ],
    stats: { analysed: 128, blocked: 9, saved: 3.64 },

    reply(q) {
      const s = q.toLowerCase();
      if (/phrase|seed|clé priv|cle priv|private/.test(s)) return "Ne partagez jamais votre phrase de récupération, ni avec moi ni avec personne. Astra ne vous la demandera jamais. Si vous l'avez collée quelque part, considérez-la comme compromise et créez un nouveau wallet.";
      if (/quant/.test(s)) return "Votre adresse Principal a déjà signé 37 transactions : sa clé publique est visible on-chain, d'où son score de 35. Votre Coffre n'a jamais signé, sa clé reste cachée (score 90). Gardez l'essentiel sur le Coffre et n'utilisez le Principal que pour le quotidien.";
      if (/empois|poison|sosie/.test(s)) return "L'empoisonnement d'adresse, c'est quand un attaquant crée une adresse qui commence et finit comme celle d'un de vos contacts, puis vous envoie une petite transaction pour apparaître dans votre historique. Si vous copiez la mauvaise, vos fonds partent chez lui. Astra compare chaque destination à vos contacts et bloque les sosies.";
      if (/approv|autoris|drain|permit/.test(s)) return "Une autorisation (approve) permet à un contrat de dépenser vos tokens sans vous redemander. Illimitée, elle reste valable pour toujours. Les drainers en réclament une, puis vident le wallet plus tard. Astra bloque celles données à un simple wallet et signale toutes les illimitées.";
      if (/bloqu|pourquoi/.test(s)) return "La dernière transaction bloquée demandait une autorisation illimitée au profit d'une adresse qui n'est pas un contrat. Aucun protocole sérieux ne fait ça : c'est la signature typique d'un drainer. Rien n'a été signé, vos fonds n'ont pas bougé.";
      return "Je suis Astra Core. En démo, je réponds avec des exemples préparés. Demandez-moi ce qu'est l'empoisonnement d'adresse, pourquoi une transaction a été bloquée, ou ce que signifie votre score quantique.";
    },
    fakeHash: () => '0x' + rh(32),
  };
  function short(a) { return `${a.slice(0, 6)}…${a.slice(-4)}`; }
  window.Demo = D;
})();
