import { createHash, randomBytes } from 'node:crypto';

const opaque = () => randomBytes(32).toString('base64url');
const digest = (value) => createHash('sha256').update(value).digest('base64url');
const pattern = '^[A-Za-z0-9_-]{43}$';
const code = { type: 'string', pattern };
const isCode = new RegExp(pattern);
const cookieName = '__Host-salgs-app-login';
const cookieFlags = '; Secure; HttpOnly; SameSite=Lax; Path=/';
const browserCookie = (request) => {
  const values = (request.headers.cookie || '').split(/;\s*/).filter((cookie) => cookie.startsWith(cookieName + '='));
  const value = values.length === 1 ? values[0].slice(cookieName.length + 1) : '';
  return isCode.test(value) ? value : null;
};

export function createTurnstileCheck({ secret, hostname, fetcher = fetch }) {
  return async ({ token, ip, id }) => {
    const response = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(4000), redirect: 'error',
    });
    if (!response.ok) throw new Error('challenge unavailable');
    const result = await response.json();
    return result.success === true && result.hostname === hostname && result.action === 'app_login' && result.cdata === id;
  };
}

function page(reply, status, content, authorizationOrigin) {
  reply.header('referrer-policy', authorizationOrigin ? 'same-origin' : 'no-referrer');
  reply.header('content-security-policy', "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" +
    (authorizationOrigin ? ' ' + authorizationOrigin + '; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com' : ''));
  return reply.code(status).type('text/html; charset=utf-8').send(
    '<!doctype html><html lang="da"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Salgsassistent login</title><main><h1>Salgsassistent</h1>' + content + '</main></html>',
  );
}

export function registerMobileLogin(app, options) {
  app.register(async (routes) => mountLogin(routes, options));
}

function mountLogin(app, { store, oidc, origin, siteKey, challengePassed }) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(siteKey)) throw new Error('invalid Turnstile site key');
  const authorization = new URL(oidc.authorizationOrigin);
  if (authorization.protocol !== 'https:' || authorization.origin !== oidc.authorizationOrigin) throw new Error('invalid authorization origin');
  const startLimit = { rateLimit: { max: 10, timeWindow: '10 minutes' } };
  const pollLimit = { rateLimit: { max: 30, timeWindow: '5 minutes' } };
  const formLimit = { rateLimit: { max: 20, timeWindow: '10 minutes' } };
  const routeId = { params: { type: 'object', required: ['id'], properties: { id: code } } };
  const schema = (properties) => ({ body: { type: 'object', required: Object.keys(properties), additionalProperties: false, properties } });
  const invalid = '<p>Login udløb eller kunne ikke verificeres. Gå tilbage til appen og start igen.</p>';

  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, value, done) => done(null, new URLSearchParams(value)));
  app.post('/v1/app-login', { bodyLimit: 2048, config: startLimit, schema: schema({ challenge: code }) }, async (request, reply) => {
    if (!await store.allowLogin(request.ip)) return reply.code(429).send({ error: 'rate_limited' });
    const id = opaque();
    await store.create(id, request.body.challenge);
    return reply.code(201).send({ id, url: origin + '/app-login/' + id });
  });

  app.get('/app-login/:id', { config: formLimit, schema: routeId }, async (request, reply) => {
    const { id } = request.params;
    if (!await store.pending(id)) return page(reply, 403, invalid);
    if (!browserCookie(request)) reply.header('set-cookie', cookieName + '=' + opaque() + cookieFlags + '; Max-Age=600');
    return page(reply, 200, '<p>Bekræft sikkerhedstjekket, og fortsæt til din loginudbyder.</p>' +
      '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' +
      '<form method="post"><p><label>Koden vist i din egen app <input name="pairing" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label></p>' +
      '<p>Brug kun koden, der står i din app. Del den aldrig med andre.</p>' +
      '<div class="cf-turnstile" data-sitekey="' + siteKey + '" data-action="app_login" data-cdata="' + id +
      '"></div><button type="submit">Fortsæt til login</button></form>', authorization.origin);
  });

  app.post('/app-login/:id', { bodyLimit: 8192, config: formLimit, schema: routeId }, async (request, reply) => {
    const { id } = request.params;
    const binding = browserCookie(request);
    const tokens = request.body instanceof URLSearchParams ? request.body.getAll('cf-turnstile-response') : [];
    const pairing = request.body instanceof URLSearchParams ? request.body.getAll('pairing') : [];
    if (request.headers.origin !== origin || !binding || tokens.length !== 1 || !tokens[0] || tokens[0].length > 2048 ||
        pairing.length !== 1 || !/^\d{6}$/.test(pairing[0])) return page(reply, 403, invalid);
    const challenge = await store.pending(id);
    if (!challenge || String(Buffer.from(challenge, 'base64url').readUInt32BE() % 1_000_000).padStart(6, '0') !== pairing[0]) {
      return page(reply, 403, invalid);
    }
    if (!await challengePassed({ token: tokens[0], ip: request.ip, id })) return page(reply, 403, invalid);
    const { url, ...flow } = await oidc.begin();
    if (!await store.start(id, digest(binding), flow)) return page(reply, 403, invalid);
    return reply.code(303).redirect(url);
  });

  app.get('/app-login/callback', { config: formLimit, logLevel: 'silent' }, async (request, reply) => {
    const binding = browserCookie(request);
    const state = request.query?.state;
    if (!binding || typeof state !== 'string' || !isCode.test(state)) return page(reply, 403, invalid);
    const record = await store.callback(state, digest(binding));
    if (!record) return page(reply, 403, invalid);
    reply.header('set-cookie', cookieName + '=' + cookieFlags + '; Max-Age=0');
    const callback = new URL('/app-login/callback', origin);
    callback.search = request.raw.url.split('?').slice(1).join('?');
    const identity = await oidc.finish(callback, record.flow);
    if (!identity) return page(reply, 403, invalid);
    const actor = 'a:' + createHash('sha256').update(JSON.stringify([identity.issuer, identity.subject])).digest('hex');
    await store.accept(record.id, actor);
    return page(reply, 200, '<p>Du er logget ind. Gå tilbage til appen, og tryk på <strong>Jeg har logget ind</strong>.</p>');
  });

  app.post('/v1/app-login/exchange', { bodyLimit: 2048, config: pollLimit, schema: schema({ id: code, verifier: code }) }, async (request, reply) => {
    const token = 'mob_' + opaque();
    const account = await store.exchange(request.body.id, digest(request.body.verifier), digest(token));
    if (!account) {
      return reply.code(409).send({ error: 'login_pending_or_expired' });
    }
    return { token, account, expiresIn: 8 * 60 * 60 };
  });

  app.get('/v1/app-session', async (request, reply) => {
    if (!await store.verify(request.headers.authorization)) return reply.code(401).send({ error: 'unauthorized' });
    return { active: true };
  });
  app.delete('/v1/app-session', async (request, reply) => {
    await store.revoke(request.headers.authorization);
    return reply.code(204).send();
  });
}
