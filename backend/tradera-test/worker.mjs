// Private Tradera relay for the preview app. The App Key and seller tokens never leave this server.
// Only devices the owner registered for the Vision relay (shared D1 table `devices`) may call it.
const API = 'https://api.tradera.com';
const LOGIN_TTL = 15 * 60 * 1000;
const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const encode = bytes => btoa(String.fromCharCode(...bytes));
const reply = (status, data = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const page = (title, text) => new Response(
  `<!doctype html><html lang="da"><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
  `<title>${title}</title><body style="font:18px system-ui;padding:24px;max-width:32em"><h1>${title}</h1><p>${text}</p></body></html>`,
  { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' } });

class Fail extends Error {
  constructor(status, error, detail) { super(error); this.status = status; this.error = error; this.detail = detail; }
}

// Same proof as the Vision relay: RSA signature over the 13-digit time and the exact body.
// shortcut: a replay inside 2 minutes can repeat a call; add a nonce table if this leaves private testing.
async function signed(req, env, maxBytes) {
  const id = req.headers.get('x-device') || '';
  const stamp = req.headers.get('x-time') || '';
  const proof = req.headers.get('x-proof') || '';
  if (!/^[a-f0-9]{64}$/.test(id) || !/^\d{13}$/.test(stamp) || Math.abs(Date.now() - Number(stamp)) > 120000 ||
      !/^[a-zA-Z0-9+/]{342}==$/.test(proof)) throw new Fail(401, 'unsigned');
  const length = Number(req.headers.get('content-length'));
  if (!Number.isInteger(length) || length < 2 || length > maxBytes || req.headers.get('content-type') !== 'application/json') throw new Fail(413, 'size');
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length !== length) throw new Fail(400, 'size');
  const device = await env.DB.prepare('SELECT spki FROM devices WHERE id = ?').bind(id).first();
  if (!device) throw new Fail(403, 'device');
  const key = await crypto.subtle.importKey('spki', decode(device.spki), algorithm, false, ['verify']);
  const data = new Uint8Array(13 + body.length);
  data.set(new TextEncoder().encode(stamp));
  data.set(body, 13);
  if (!await crypto.subtle.verify(algorithm, key, decode(proof), data)) throw new Fail(401, 'unsigned');
  try { return { device: id, data: JSON.parse(new TextDecoder().decode(body)) }; } catch { throw new Fail(400, 'json'); }
}

// Tokens are stored encrypted with a key derived from the App Key; rotating the App Key just asks for a new login.
async function tokenKey(env) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.TRADERA_APP_KEY), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(16), info: new TextEncoder().encode('tradera-token-v1') },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await tokenKey(env), new TextEncoder().encode(text)));
  return encode(iv) + '.' + encode(sealed);
}
async function unseal(env, value) {
  const [iv, data] = value.split('.').map(decode);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await tokenKey(env), data));
}

const pause = ms => new Promise(done => setTimeout(done, ms));

async function tradera(env, path, { method = 'GET', body, user } = {}) {
  const headers = { 'X-App-Id': String(env.TRADERA_APP_ID), 'X-App-Key': env.TRADERA_APP_KEY, accept: 'application/json' };
  if (body) headers['content-type'] = 'application/json';
  if (user) Object.assign(headers, { 'X-User-Id': String(user.id), 'X-User-Token': user.token });
  // 429 means Tradera refused the call, so any method may be retried. After a crash only reads are safe to repeat:
  // a repeated create or commit could put the item up twice.
  let res;
  for (let attempt = 0; ; attempt++) {
    res = await fetch(API + path, { method, headers, body: body && JSON.stringify(body), redirect: 'manual' }).catch(e => {
      if (method !== 'GET' || attempt >= 2) throw e;
    });
    if (attempt >= 2 || (res && res.status !== 429 && !(method === 'GET' && res.status >= 500))) break;
    const asked = Number(res?.headers.get('retry-after')) * 1000;
    if (asked > 10000) break;
    await pause(asked || (env.RETRY_MS ?? 1000) * 3 ** attempt);
  }
  if (res.status === 429) throw new Fail(429, 'busy');
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (res.status === 401 || res.status === 403) throw new Fail(401, 'login');
  if (!res.ok) {
    const detail = [data?.title, data?.detail, ...Object.values(data?.errors || {}).flat()]
      .filter(s => typeof s === 'string').join(' ').slice(0, 300);
    throw new Fail(res.status === 400 ? 422 : 502, 'tradera', detail || undefined);
  }
  return data;
}

async function seller(env, device) {
  const row = await env.DB.prepare('SELECT user_id, token, expires FROM tradera_accounts WHERE device = ?').bind(device).first();
  if (!row || !(Date.parse(row.expires) > Date.now())) throw new Fail(401, 'login');
  return { id: row.user_id, token: await unseal(env, row.token) };
}

let categoryCache = null;
async function leafCategories(env) {
  if (categoryCache && categoryCache.at > Date.now() - 6 * 3600e3) return categoryCache.list;
  const list = [];
  const walk = (nodes, path) => (nodes || []).forEach(c => {
    const here = [...path, c.name];
    if (c.childCategories?.length) walk(c.childCategories, here);
    else list.push({ id: c.id, path: here.join(' › ') });
  });
  walk(await tradera(env, '/v4/categories'), []);
  categoryCache = { at: Date.now(), list };
  return list;
}

const words = s => String(s || '').toLowerCase().normalize('NFC').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2);
// Swedish inflection (cykel/cyklar) shares a stem: compare the common prefix, not the whole word.
const stem = (a, b) => { let n = 0; while (n < a.length && a[n] === b[n]) n++; return n >= Math.max(4, Math.min(a.length, b.length) - 2); };
export function rankCategories(list, query) {
  const wanted = words(query);
  return list.map(c => {
    const leaf = words(c.path.split(' › ').pop());
    const all = words(c.path);
    const score = wanted.reduce((sum, w) => sum + (leaf.some(x => stem(x, w)) ? 3 : all.some(x => stem(x, w)) ? 1 : 0), 0);
    return { ...c, score };
  }).filter(c => c.score > 0).sort((a, b) => b.score - a.score || a.path.length - b.path.length).slice(0, 6);
}

function listing(data) {
  const title = String(data.title || '').trim();
  const description = String(data.description || '').trim();
  const price = data.priceSek;
  const images = Array.isArray(data.images) ? data.images : [];
  if (!title || title.length > 80 || !description || description.length > 20000) throw new Fail(422, 'text');
  if (!Number.isInteger(price) || price < 1 || price > 10_000_000) throw new Fail(422, 'price');
  if (!Number.isInteger(data.categoryId) || data.categoryId < 1) throw new Fail(422, 'category');
  if (!images.length || images.length > 10 || images.some(s => typeof s !== 'string' || !/^\/9j\/[A-Za-z0-9+/=]+$/.test(s))) throw new Fail(422, 'images');
  const condition = data.condition && Number.isInteger(data.condition.id) && typeof data.condition.value === 'string'
    ? { terms: [{ id: data.condition.id, values: [data.condition.value.slice(0, 100)] }] } : undefined;
  // Fixed price, never paid features (expoItemIds), never autoCommit: only the seller's own tap commits.
  return { images, item: {
    title, description, descriptionLanguageCodeIso2: 'sv', categoryId: data.categoryId, itemType: 3, duration: 30,
    startPrice: price, buyItNowPrice: price, attributeValues: condition, autoCommit: false,
  } };
}

const routes = {
  async 'POST /tradera/start'(req, env) {
    const { device } = await signed(req, env, 2048);
    const id = crypto.randomUUID();
    const skey = crypto.randomUUID() + crypto.randomUUID();
    await env.DB.prepare('DELETE FROM tradera_logins WHERE device = ? OR created < ?').bind(device, Date.now() - LOGIN_TTL).run();
    await env.DB.prepare('INSERT INTO tradera_logins (id, device, skey, created) VALUES (?, ?, ?, ?)').bind(id, device, skey, Date.now()).run();
    const url = `${API}/token-login?appId=${encodeURIComponent(env.TRADERA_APP_ID)}&pkey=${encodeURIComponent(env.TRADERA_PUBLIC_KEY)}` +
      `&skey=${skey}&ruparams=${encodeURIComponent('login=' + id)}`;
    return reply(200, { url });
  },
  async 'GET /tradera/accept'(req, env) {
    const q = new URL(req.url).searchParams;
    const userId = q.get('userId') || '';
    const id = q.get('login') || '';
    if (!/^\d{1,12}$/.test(userId) || !/^[0-9a-f-]{36}$/.test(id)) return page('Login kunne ikke afsluttes', 'Gå tilbage til Salgsassistent og prøv igen.');
    const login = await env.DB.prepare('SELECT device, skey FROM tradera_logins WHERE id = ? AND created > ?').bind(id, Date.now() - LOGIN_TTL).first();
    if (!login) return page('Login er udløbet', 'Gå tilbage til Salgsassistent og prøv igen.');
    await env.DB.prepare('DELETE FROM tradera_logins WHERE id = ?').bind(id).run();
    const token = await tradera(env, '/v4/auth/token', { method: 'POST', body: { userId: Number(userId), secretKey: login.skey } }).catch(() => null);
    if (!token?.authToken || !token.hardExpirationTime) return page('Login kunne ikke afsluttes', 'Gå tilbage til Salgsassistent og prøv igen.');
    await env.DB.prepare('INSERT INTO tradera_accounts (device, user_id, token, expires) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(device) DO UPDATE SET user_id = excluded.user_id, token = excluded.token, expires = excluded.expires')
      .bind(login.device, Number(userId), await seal(env, token.authToken), token.hardExpirationTime).run();
    return page('Tradera er forbundet', 'Tryk på X øverst for at gå tilbage til Salgsassistent.');
  },
  async 'GET /tradera/reject'() {
    return page('Login blev afbrudt', 'Tryk på X øverst for at gå tilbage til Salgsassistent. Du kan prøve igen derfra.');
  },
  async 'POST /tradera/status'(req, env) {
    const { device } = await signed(req, env, 2048);
    const row = await env.DB.prepare('SELECT expires FROM tradera_accounts WHERE device = ?').bind(device).first();
    return reply(200, { connected: !!row && Date.parse(row.expires) > Date.now(), expires: row?.expires || null });
  },
  async 'POST /tradera/categories'(req, env) {
    const { data } = await signed(req, env, 2048);
    return reply(200, { categories: rankCategories(await leafCategories(env), String(data.query || '').slice(0, 200)) });
  },
  async 'POST /tradera/conditions'(req, env) {
    const { data } = await signed(req, env, 2048);
    if (!Number.isInteger(data.categoryId) || data.categoryId < 1) throw new Fail(422, 'category');
    const defs = await tradera(env, `/v4/categories/${data.categoryId}/attribute-definitions`);
    const skick = (defs || []).find(d => /^skick$/i.test(d.name || '') || /condition/i.test(d.key || ''));
    return reply(200, skick ? { id: skick.id, values: (skick.possibleTermValues || []).filter(v => typeof v === 'string'), required: skick.minNumberOfValues > 0 } : { id: null, values: [] });
  },
  async 'POST /tradera/prepare'(req, env) {
    const { device, data } = await signed(req, env, 14_000_000);
    const user = await seller(env, device);
    const { item, images } = listing(data);
    const queued = await tradera(env, '/v4/listings/items', { method: 'POST', body: item, user });
    if (!Number.isInteger(queued?.requestId)) throw new Fail(502, 'tradera');
    for (const imageData of images) {
      await tradera(env, `/v4/listings/items/${queued.requestId}/images`, { method: 'POST', body: { imageData, imageFormat: 1, hasMega: false }, user });
    }
    await env.DB.prepare('INSERT INTO tradera_requests (request_id, device, item_id, created) VALUES (?, ?, ?, ?)')
      .bind(queued.requestId, device, queued.itemId ?? null, Date.now()).run();
    return reply(200, { requestId: queued.requestId, itemId: queued.itemId ?? null, images: images.length });
  },
  // Publishing. The app calls this only from the seller's own tap on "Udgiv på Tradera".
  async 'POST /tradera/publish'(req, env) {
    const { device, data } = await signed(req, env, 2048);
    const own = Number.isInteger(data.requestId) &&
      await env.DB.prepare('SELECT item_id FROM tradera_requests WHERE request_id = ? AND device = ?').bind(data.requestId, device).first();
    if (!own) throw new Fail(404, 'request');
    await tradera(env, `/v4/listings/items/${data.requestId}/commit`, { method: 'POST', user: await seller(env, device) });
    await env.DB.prepare('DELETE FROM tradera_requests WHERE request_id = ?').bind(data.requestId).run();
    return reply(200, { committed: true, itemId: own.item_id });
  },
};

export default {
  async fetch(req, env) {
    const route = routes[req.method + ' ' + new URL(req.url).pathname];
    if (!route) return reply(404);
    if (!env.TRADERA_APP_KEY || !env.TRADERA_APP_ID || !env.TRADERA_PUBLIC_KEY) return reply(503, { error: 'config' });
    try { return await route(req, env); }
    catch (e) {
      if (e instanceof Fail) return reply(e.status, { error: e.error, detail: e.detail });
      return reply(503, { error: 'server' });
    }
  },
};
