import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import sharp from 'sharp';

const imageFormats = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };
const uploadBytes = 8 * 1024 * 1024;
const uuid = '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$';

async function cleanImage(bytes, format) {
  const image = sharp(bytes, { limitInputPixels: 20_000_000, failOn: 'warning' }).timeout({ seconds: 5 });
  const meta = await image.metadata();
  if (meta.format !== format || (meta.pages ?? 1) > 1) throw new Error('invalid image');
  return image.autoOrient().toColourspace('srgb').jpeg({ quality: 92 }).toBuffer();
}

export function createApp({ verify, store, objects, trustProxy = false }) {
  const app = Fastify({
    logger: false, trustProxy, bodyLimit: uploadBytes, requestTimeout: 20_000, connectionTimeout: 30_000,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  });
  app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  app.decorateRequest('actor', null);
  let imageOperations = 0;
  app.decorateRequest('uploadSlot', false);
  app.addContentTypeParser(Object.keys(imageFormats), { parseAs: 'buffer' }, (_request, body, done) => done(null, body));

  async function authenticate(request, reply) {
    request.actor = await verify(request.headers.authorization);
    if (!request.actor) return reply.header('www-authenticate', 'Bearer').code(401).send({ error: 'unauthorized' });
  }

  async function reserveCapacity(request, reply) {
    if (imageOperations >= 4) return reply.code(503).send({ error: 'upload_capacity' });
    imageOperations++;
    request.uploadSlot = true;
  }

  async function releaseCapacity(request) {
    if (!request.uploadSlot) return;
    request.uploadSlot = false;
    imageOperations--;
  }
  app.addHook('onResponse', releaseCapacity);
  app.addHook('onRequestAbort', releaseCapacity);
  app.addHook('onTimeout', releaseCapacity);

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('cache-control', 'no-store').header('x-content-type-options', 'nosniff');
    return payload;
  });
  app.setErrorHandler((error, _request, reply) => {
    const status = [400, 404, 413, 415, 429].includes(error.statusCode) ? error.statusCode : 503;
    const names = { 400: 'invalid_request', 404: 'not_found', 413: 'payload_too_large', 415: 'unsupported_media_type', 429: 'rate_limited', 503: 'temporarily_unavailable' };
    reply.code(status).send({ error: names[status] });
  });

  app.get('/healthz', { config: { rateLimit: false } }, async () => ({ status: 'ok' }));
  app.post('/v1/uploads', { onRequest: [authenticate, reserveCapacity], bodyLimit: uploadBytes }, async (request, reply) => {
    const contentType = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
    if (!Object.hasOwn(imageFormats, contentType)) return reply.code(415).send({ error: 'unsupported_media_type' });
    let image;
    try {
      image = await cleanImage(request.body, imageFormats[contentType]);
    } catch {
      return reply.code(422).send({ error: 'invalid_image' });
    }
    if (image.length > uploadBytes) return reply.code(413).send({ error: 'payload_too_large' });
    const objectKey = 'uploads/' + randomUUID() + '.jpg';
    const id = await store.reserveUpload(request.actor, objectKey);
    await store.commitUpload(request.actor, id, image.length, () => objects.put(objectKey, image));
    return reply.code(201).send({ id });
  });

  app.post('/v1/jobs', {
    onRequest: authenticate, bodyLimit: 4096,
    schema: {
      headers: {
        type: 'object', required: ['idempotency-key'],
        properties: { 'idempotency-key': { type: 'string', minLength: 8, maxLength: 128, pattern: '^[A-Za-z0-9_-]+$' } },
      },
      body: {
        type: 'object', required: ['upload_ids'], additionalProperties: false,
        properties: { upload_ids: { type: 'array', minItems: 1, maxItems: 4, uniqueItems: true, items: { type: 'string', pattern: uuid } } },
      },
    },
  }, async (request, reply) => {
    const job = await store.createJob(request.actor, request.body.upload_ids, request.headers['idempotency-key']);
    if (job === 'conflict') return reply.code(409).send({ error: 'idempotency_conflict' });
    if (!job) return reply.code(404).send({ error: 'uploads_not_found' });
    return reply.code(202).send(job);
  });

  app.get('/v1/jobs/:id', {
    onRequest: authenticate,
    schema: { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: uuid } } } },
  }, async (request, reply) => {
    const job = await store.getJob(request.actor, request.params.id);
    if (!job) return reply.code(404).send({ error: 'not_found' });
    return job;
  });
  return app;
}
