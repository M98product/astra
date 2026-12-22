// Fills the docs page from config.js: the coin's facts and the publisher's details.
import CONFIG from './config.js';
import { coin } from './crew.js';
const $ = (i) => document.getElementById(i), c = coin();
if (c.ca) $('d-ca').textContent = c.ca;
for (const [k, v] of [['ticker', c.ticker && '$' + c.ticker], ['chain', c.chain]]) if (v) { $('d-' + k).textContent = v; $('d-' + k).hidden = $('t-' + k).hidden = false; }
for (const el of document.querySelectorAll('[data-legal]')) {
  const k = el.dataset.legal, v = String(CONFIG.legal?.[k] ?? '').trim();
  if (!v && (k === 'company' || k === 'phone')) { el.previousElementSibling.remove(); el.remove(); continue; }
  el.textContent = v || 'Not provided yet';
  if (!v) el.className = 'mut';
}
