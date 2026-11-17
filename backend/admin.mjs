import { createHash, randomBytes } from 'node:crypto';
import cookie from '@fastify/cookie';
import { adminCsp, renderAdminLogin, renderAdminOverview } from './admin-view.mjs';

const flowCookie = '__Host-salgs_flow';
const sessionCookie = '__Host-salgs_admin';
const flowAge = 300;
const sessionAge = 30 * 60;
const cookieOptions = { secure: true, httpOnly: true, sameSite: 'lax', path: '/' };
const digest = (token) => createHash('sha256').update(token).digest('hex');
const token = () => randomBytes(32).toString('base64url');

export function principalKey(issuer, subject) {
  return digest(JSON.stringify([issuer, subject]));
}

export function registerAdmin(app, { oidc, store, redirectUri, ownerKey }) {
  const callback = new URL(redirectUri);
  if (callback.protocol !== 'https:' || callback.pathname !== '/admin/callback' ||
    callback.username || callback.password || callback.search || callback.hash || !/^[a-f0-9]{64}$/.test(ownerKey)) {
    throw new Error('invalid owner admin configuration');
  }
  const authorization = new URL(oidc.authorizationOrigin);
  if (authorization.protocol !== 'https:' || authorization.origin !== oidc.authorizationOrigin) {
    throw new Error('invalid admin authorization origin');
  }
  const loginCsp = adminCsp.replace("form-action 'self'", "form-action 'self' " + authorization.origin);
  const allowedPost = (request) => request.headers.origin === callback.origin && !request.body;
  const rateLimit = { max: 8, timeWindow: '1 minute' };

  app.register(async (routes) => {
    await routes.register(cookie);
    routes.setErrorHandler((error, _request, reply) => {
      const status = [400, 403, 413, 415, 429].includes(error.statusCode) ? error.statusCode : 503;
      reply.code(status).send({ error: status === 503 ? 'temporarily_unavailable' : 'request_refused' });
    });
    routes.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, body, done) => done(null, body));
    routes.addHook('onSend', async (_request, reply, payload) => {
      reply.header('cache-control', 'no-store')
        .header('referrer-policy', reply.getHeader('content-type')?.startsWith('text/html') ? 'same-origin' : 'no-referrer')
        .header('x-content-type-options', 'nosniff').header('x-frame-options', 'DENY');
      if (!reply.hasHeader('content-security-policy')) reply.header('content-security-policy', adminCsp);
      return payload;
    });
    function readToken(request, name) {
      const value = request.cookies[name];
      return /^[A-Za-z0-9_-]{43}$/.test(value ?? '') ? digest(value) : null;
    }
    async function validSession(request) {
      const key = readToken(request, sessionCookie);
      if (!key) return null;
      const session = await store.getSession(key);
      const now = Math.floor(Date.now() / 1000);
      return session?.principal === ownerKey && Number.isSafeInteger(session.auth_time)
        && session.auth_time <= now + 30 && session.auth_time > now - sessionAge ? key : null;
    }

    routes.get('/admin', async (request, reply) => {
      if (!await validSession(request)) return reply.code(401).type('text/html').header('content-security-policy', loginCsp).send(renderAdminLogin());
      return reply.type('text/html').send(renderAdminOverview(await store.overview()));
    });

    routes.get('/v1/admin/overview', async (request, reply) => {
      if (!await validSession(request)) return reply.code(401).send({ error: 'unauthorized' });
      return store.overview();
    });

    routes.post('/admin/login', { bodyLimit: 256, config: { rateLimit } }, async (request, reply) => {
      if (!allowedPost(request)) return reply.code(403).send({ error: 'forbidden' });
      const flow = await oidc.begin();
      const url = new URL(flow.url);
      if (url.origin !== authorization.origin) throw new Error('unexpected authorization origin');
      const secret = token();
      await store.startFlow(digest(secret), flow);
      return reply.setCookie(flowCookie, secret, { ...cookieOptions, maxAge: flowAge }).redirect(url.href, 303);
    });

    routes.get('/admin/callback', { config: { rateLimit } }, async (request, reply) => {
      const key = readToken(request, flowCookie);
      const url = new URL(callback);
      url.search = new URL(request.url, callback.origin).search;
      const states = url.searchParams.getAll('state');
      const validState = states.length === 1 && /^[A-Za-z0-9_-]{1,128}$/.test(states[0]);
      const flow = key && validState ? await store.takeFlow(key, states[0]) : null;
      if (!flow) return reply.code(403).send({ error: 'forbidden' });
      reply.clearCookie(flowCookie, cookieOptions);
      const verified = await oidc.finish(url, flow);
      const principal = verified && principalKey(verified.issuer, verified.subject);
      const now = Math.floor(Date.now() / 1000);
      if (principal !== ownerKey || !Number.isSafeInteger(verified?.authTime) ||
        verified.authTime < now - flowAge || verified.authTime > now + 30) {
        await store.denied();
        return reply.code(403).send({ error: 'forbidden' });
      }

      const secret = token();
      await store.issueSession(digest(secret), principal, verified.authTime, readToken(request, sessionCookie));
      return reply.setCookie(sessionCookie, secret, { ...cookieOptions, maxAge: sessionAge }).redirect('/admin', 303);
    });

    routes.post('/admin/logout', { bodyLimit: 256, config: { rateLimit } }, async (request, reply) => {
      if (!allowedPost(request)) return reply.code(403).send({ error: 'forbidden' });
      const key = await validSession(request);
      if (key) await store.endSession(key);
      return reply.clearCookie(sessionCookie, cookieOptions).redirect('/admin', 303);
    });
  });
}
