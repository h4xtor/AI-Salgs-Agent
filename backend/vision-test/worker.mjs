import { Buffer } from 'node:buffer';

// Private test relay. No client-supplied Google options, URLs or API keys.
const reply = (status, data = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' });

export const reserve = `INSERT INTO calls(period, nonce)
  SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM calls WHERE period = ?1) < 900
  ON CONFLICT(nonce) DO NOTHING`;

/** Støtteord til telefonens egen model. Googles score er ikke normaliseret, så de er forslag og aldrig et facit. */
export function webHints(web) {
  const entities = (web.webEntities || []).slice(0, 6).map(x => x.description);
  const titles = (web.pagesWithMatchingImages || []).slice(0, 6).map(p => String(p.pageTitle || '')
    .replace(/<[^>]*>/g, '').replace(/&#39;|&quot;|&amp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90));
  return [...new Set([...entities, ...titles].filter(s => typeof s === 'string' && s.trim() && s.length <= 90))];
}

export default {
  async fetch(req, env) {
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/web') return reply(404);
    const id = req.headers.get('x-device') || '';
    const stamp = req.headers.get('x-time') || '';
    const signature = req.headers.get('x-proof') || '';
    const length = Number(req.headers.get('content-length'));
    if (!/^[a-f0-9]{64}$/.test(id) || !/^\d{13}$/.test(stamp) || Math.abs(Date.now() - Number(stamp)) > 120000 ||
        !/^[a-zA-Z0-9+/]{342}==$/.test(signature)) return reply(401);
    if (!Number.isInteger(length) || length < 20 || length > 1200000 || req.headers.get('content-type') !== 'image/jpeg') return reply(413);
    try {
      if (!env.VISION_KEY) return reply(503);
      const device = await env.DB.prepare('SELECT spki FROM devices WHERE id = ?').bind(id).first();
      if (!device) return reply(403);
      const image = new Uint8Array(await req.arrayBuffer());
      if (image.length !== length || image[0] !== 255 || image[1] !== 216 || image[2] !== 255) return reply(400);
      const key = await crypto.subtle.importKey('spki', decode(device.spki), algorithm, false, ['verify']);
      const signed = new Uint8Array(13 + image.length);
      signed.set(new TextEncoder().encode(stamp));
      signed.set(image, 13);
      const proof = decode(signature);
      if (!await crypto.subtle.verify(algorithm, key, proof, signed)) return reply(401);
      const nonce = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', proof))));
      const content = Buffer.from(image).toString('base64');
      const period = clock.format(new Date());
      // D1 serializes this single write. Replays, concurrent requests and failures all fail closed.
      const result = await env.DB.prepare(reserve).bind(period, nonce).run();
      if (!result.success || result.meta.changes !== 1) return reply(429);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const response = await fetch('https://vision.googleapis.com/v1/images:annotate', {
        method: 'POST', redirect: 'manual', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.VISION_KEY },
        body: JSON.stringify({ requests: [{ image: { content }, features: [{ type: 'WEB_DETECTION', maxResults: 12 }] }] })
      }).finally(() => clearTimeout(timer));
      if (!response.ok) return reply(response.status === 403 ? 424 : 502);
      const first = (await response.json()).responses?.[0];
      if (!first?.webDetection || first.error) return reply(422);
      const web = first.webDetection;
      const clean = values => [...new Set(values.filter(s => typeof s === 'string' && s.length <= 95 && s.trim()))].slice(0, 4);
      const labels = clean((web.bestGuessLabels || []).map(x => x.label));
      const entities = clean((web.webEntities || []).filter(x => x.score >= 0.7).map(x => x.description));
      // Kun til advarslen i appen. Fejler optællingen, er selve svaret stadig brugbart.
      const count = await env.DB.prepare('SELECT COUNT(*) AS used FROM calls WHERE period = ?').bind(period).first().catch(() => null);
      return reply(200, { available: true, labels, entities, hints: webHints(web), ...(count ? { used: count.used } : {}) });
    } catch { return reply(503); }
  }
};
