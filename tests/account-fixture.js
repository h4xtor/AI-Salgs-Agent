function installAccountFixture({ onboarded = true } = {}) {
  if (onboarded) localStorage.setItem('sr.onboarded', 'true');
  const id = 'A'.repeat(43);
  const token = 'mob_' + 'B'.repeat(43);
  let opened = false;
  let challenge = '';
  window.__accountCalls = [];
  window.__SALGS_ACCOUNT_FIXTURE = {
    async openLogin({ id: openedId }) { opened = openedId === id; },
    async request({ path, method, data, headers }) {
      window.__accountCalls.push({ path, method, data });
      const reply = (data, status = 200) => ({ status, data });
      if (path === '/v1/app-login') {
        challenge = data.challenge;
        opened = false;
        return reply({ id }, 201);
      }
      if (path === '/v1/app-login/exchange') {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data.verifier));
        const encoded = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        if (!opened || data.id !== id || challenge !== encoded) return reply({}, 409);
        return reply({ token, account: 'a:' + 'c'.repeat(64), expiresIn: 3600 });
      }
      if (headers.authorization !== 'Bearer ' + token || window.__accountExpired) return reply({}, 401);
      if (path === '/v1/app-session') return reply({ active: true }, method === 'DELETE' ? 204 : 200);
      if (path === '/v1/listings/check') return reply({ allowed: !window.__moderationStatus,
        error: window.__moderationStatus === 422 ? 'restricted_image' : undefined }, window.__moderationStatus || 200);
      if (path === '/v1/listings/visual') return reply({ comps: window.__visualResults || [], specs: window.__visualSpecs || [] }, window.__visualStatus || 200);
      if (path === '/v1/listings/test-prices') {
        if (window.__previewPricesRPC) return window.__previewPricesRPC({data,headers});
        if (window.__priceOutage) return reply({}, 503);
        return reply({ comps: await window.__priceFixture?.(data) || [], soldQuote:window.__previewSoldQuote || null });
      }
      if (path === '/v1/listings/prices') {
        if (window.__priceOutage) return reply({}, 503);
        return reply({ comps: await window.__priceFixture?.(data) || [] });
      }
      return reply({}, 404);
    },
  };
}

async function signInFixture(page) {
  await page.click('#btn-login');
  await page.click('#btn-login-open');
  await page.click('#btn-login-finish');
}

module.exports = { installAccountFixture, signInFixture };
