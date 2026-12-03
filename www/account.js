/* Browser login stays separate from the marketplace WebViews. */
(() => {
  const cap = window.capacitorExports;
  const native = cap?.Capacitor?.isNativePlatform();
  const plugin = native ? cap.registerPlugin('SalgsAccount') : null;
  const fixture = native ? null : window.__SALGS_ACCOUNT_FIXTURE;
  const encode = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const idPattern = /^[A-Za-z0-9_-]{43}$/;
  // Lokal tilstand: ingen server er sat op i denne udgave. Appen kører helt på telefonen uden login.
  const LOCAL_ACCOUNT = 'a:' + '0'.repeat(64);
  let origin, flow, session, timer, preview = false, mode = 'pending';
  let previewBrowserMarkets = [];
  function readPreviewConfig(config) {
    preview = config?.preview === true;
    const configured = Array.isArray(config?.previewBrowserMarkets) ? config.previewBrowserMarkets : [];
    previewBrowserMarkets = preview ? ['dba','ebay','tradera','vinted'].filter(key => configured.includes(key)) : [];
  }

  function lock() {
    clearTimeout(timer);
    const wasActive = !!session;
    session = null;
    if (wasActive) window.dispatchEvent(new Event('salgs:locked'));
  }

  async function request(path, data, method = 'POST', authenticated = true) {
    if (mode === 'local') throw Object.assign(new Error('Denne funktion kræver Salgsassistent-serveren.'), { status: 0, code: 'local_mode' });
    if (authenticated && !window.SalgsAccount.active) throw Object.assign(new Error('Log ind igen.'), { status: 401 });
    const headers = { accept: 'application/json' };
    if (data !== undefined) headers['content-type'] = 'application/json';
    if (authenticated) headers.authorization = 'Bearer ' + session.token;
    let response;
    try {
      response = fixture ? await fixture.request({ path, method, data, headers }) :
        await cap.CapacitorHttp.request({ url: origin + path, method, headers, data,
          disableRedirects: true, connectTimeout: 6000,
          readTimeout: path === '/v1/listings/visual' ? 32000 : 22000, responseType: 'json' });
    } catch {
      throw new Error('Der er ingen forbindelse til Salgsassistent lige nu.');
    }
    if (response.status === 401 && authenticated && headers.authorization === 'Bearer ' + session?.token) lock();
    if (response.status < 200 || response.status >= 300) {
      throw Object.assign(new Error('Salgsassistent kunne ikke gennemføre handlingen.'),
        { status: response.status, code: response.data?.error, ...(path === '/v1/listings/test-prices' ? { sources: response.data?.sources } : {}) });
    }
    return response.data;
  }

  window.SalgsAccount = {
    LOCAL_ACCOUNT,
    // 'local' = ingen server, alt kører på telefonen. 'server' = login, billedkontrol og prisopslag via backend.
    get mode() { return mode; },
    get server() { return mode === 'server'; },
    get preview() { return preview; },
    get previewBrowserMarkets() { return [...previewBrowserMarkets]; },
    get active() { return !!session && session.until > Date.now(); },
    get id() { return this.active ? session.account : null; },
    get pending() { return !!flow && flow.until > Date.now(); },
    get pairing() { return this.pending ? flow.pairing : ''; },
    async initialize() {
      if (fixture && fixture.localMode !== true) { readPreviewConfig(fixture); mode = 'server'; return true; }
      let configured = '';
      try {
        const config = fixture || await plugin?.configuration();
        readPreviewConfig(config);
        configured = config?.origin || '';
      } catch { configured = ''; }
      let url = null;
      try { url = configured ? new URL(configured) : null; } catch { url = null; }
      if (!url || url.origin !== configured || url.protocol !== 'https:' || url.hostname === 'localhost') {
        // Ingen gyldig serveradresse: lokal tilstand med en fast lokal konto, så kladder, historik og salgssider virker.
        mode = 'local';
        session = { token: null, account: LOCAL_ACCOUNT, until: Infinity };
        return false;
      }
      mode = 'server';
      origin = url.origin;
      return true;
    },
    async start() {
      const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      const { id } = await request('/v1/app-login', { challenge: encode(new Uint8Array(digest)) }, 'POST', false);
      if (!idPattern.test(id)) throw new Error('Login kunne ikke startes.');
      const pairing = String(new DataView(digest).getUint32(0) % 1000000).padStart(6, '0');
      flow = { id, verifier, pairing, until: Date.now() + 10 * 60 * 1000 };
    },
    async open() {
      if (!this.pending) throw new Error('Login er udløbet. Start igen.');
      await (fixture || plugin).openLogin({ id: flow.id });
    },
    async finish() {
      if (!this.pending) throw new Error('Login er udløbet. Start igen.');
      const { id, verifier } = flow;
      const data = await request('/v1/app-login/exchange', { id, verifier }, 'POST', false);
      if (!/^mob_[A-Za-z0-9_-]{43}$/.test(data.token) || !/^a:[a-f0-9]{64}$/.test(data.account) ||
          !Number.isSafeInteger(data.expiresIn) || data.expiresIn < 1 || data.expiresIn > 28800) throw new Error('Login kunne ikke verificeres.');
      flow = null;
      session = { token: data.token, account: data.account, until: Date.now() + data.expiresIn * 1000 };
      timer = setTimeout(lock, data.expiresIn * 1000);
      return data.account;
    },
    async check() {
      if (mode === 'local') return;
      const data = await request('/v1/app-session', undefined, 'GET');
      if (data?.active !== true) throw new Error('Login kunne ikke verificeres.');
    },
    async logout() {
      if (mode === 'local') return;
      const revocation = request('/v1/app-session', undefined, 'DELETE');
      flow = null;
      lock();
      await revocation;
    },
    request,
  };
})();
