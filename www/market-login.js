/* Status for login på salgssider (gemt i sr.marketLogin). Ren logik, testes i node. */
(function (root) {
  'use strict';

  const MONTHS = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];

  function formatStatus(entry) {
    if (!entry || !entry.at) return 'Ikke logget ind';
    const d = new Date(entry.at);
    const label = `${d.getDate()}. ${MONTHS[d.getMonth()]}`;
    return entry.ok ? `Logget ind ${label}` : `Åbnet ${label}`;
  }

  // Nyt objekt; det gamle ændres ikke.
  function nextStatus(prev, pf, loggedIn, now) {
    const base = prev && typeof prev === 'object' ? prev : {};
    return { ...base, [pf]: { at: now, ok: !!loggedIn } };
  }

  const api = { formatStatus, nextStatus };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MarketLogin = api;
})(typeof window !== 'undefined' ? window : globalThis);
