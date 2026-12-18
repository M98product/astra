// Local vault: the recovery phrase is encrypted in the browser (PBKDF2-SHA256 600k → AES-256-GCM)
// and stored in localStorage. Nothing here ever leaves the device.
(() => {
  const KEY = 'astrawall.solana.v1';
  const LEGACY = 'astra.sentinel.v1'; // earlier EVM version: same phrase, re-derived for Solana on unlock
  const ITER = 600000;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (u8) => btoa(String.fromCharCode(...new Uint8Array(u8)));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  async function keyFrom(pwd, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pwd), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  window.Vault = {
    async encrypt(pwd, text) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pwd, salt), enc.encode(text));
      return { kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
    },
    async decrypt(pwd, box) {
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await keyFrom(pwd, unb64(box.salt)), unb64(box.ct));
      return dec.decode(pt);
    },
    load() {
      try {
        const r = localStorage.getItem(KEY); if (r) return JSON.parse(r);
        const old = localStorage.getItem(LEGACY); if (old) { const v = JSON.parse(old); v.legacy = true; return v; }
      } catch {}
      return null;
    },
    save(v) {
      try {
        if (v) { const c = { ...v }; delete c.legacy; localStorage.setItem(KEY, JSON.stringify(c)); }
        else { localStorage.removeItem(KEY); localStorage.removeItem(LEGACY); }
        return true;
      } catch { return false; }
    },
  };
})();
