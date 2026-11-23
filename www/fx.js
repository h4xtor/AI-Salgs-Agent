/* Valutakurser til prisberegning.
   Appen har indbyggede ca.-kurser som fallback. Når der er netværk, hentes
   dagens kurser fra ExchangeRate-API's åbne endpoint (gratis, uden nøgle,
   CORS tilladt). Svaret gemmes med dato, så brugeren kan se, hvor gamle
   kurserne er. Ingen persondata sendes - kun ét GET-kald efter kurser.
   Samme mønster som sale-guard.js: kan bruges i browseren og i Node-tests. */
(function (root) {
  'use strict';

  const ENDPOINT = 'https://open.er-api.com/v6/latest/DKK';
  const SOURCE = 'exchangerate-api.com';
  const WANTED = ['USD', 'SEK', 'EUR', 'GBP', 'NOK'];

  // Åbent svar: { result, base_code, time_last_update_unix, rates: { USD: antal USD pr. 1 DKK, ... } }
  // Appen regner den anden vej (DKK pr. fremmed valuta-enhed), så kurserne vendes om.
  function fromResponse(json) {
    if (!json || json.result !== 'success' || json.base_code !== 'DKK' || !json.rates) return null;
    const ts = Number(json.time_last_update_unix);
    if (!Number.isFinite(ts) || ts <= 0) return null;
    const rates = { DKK: 1 };
    for (const cur of WANTED) {
      const perDkk = Number(json.rates[cur]);
      if (Number.isFinite(perDkk) && perDkk > 0) rates[cur] = Math.round((1 / perDkk) * 1e6) / 1e6;
    }
    if (Object.keys(rates).length < 3) return null; // mindst DKK + to rigtige kurser
    return { rates, ratesAt: new Date(ts * 1000).toISOString().slice(0, 10), source: SOURCE };
  }

  // Henter dagens kurser. Fejler kaldet (offline, timeout, ugyldigt svar), returneres null,
  // og appen beholder sine eksisterende kurser. Kaster aldrig.
  async function refresh(fetchImpl, timeoutMs = 8000) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      let res;
      try { res = await fetchImpl(ENDPOINT, { signal: ctl.signal }); }
      finally { clearTimeout(timer); }
      if (!res || !res.ok) return null;
      return fromResponse(await res.json());
    } catch (e) { return null; }
  }

  const api = { ENDPOINT, SOURCE, fromResponse, refresh };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Fx = api;
})(typeof window !== 'undefined' ? window : globalThis);
