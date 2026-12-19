const text = (maxLength) => ({ type: 'string', maxLength });
const image = { type: 'string', minLength: 32, maxLength: 1_400_000 };
const consent = { const: true };
const fields = { model: text(80), brand: text(80), itemType: text(40), variant: text(80), product: text(100), size: text(32) };
const body = (required, properties) => ({ type: 'object', required, additionalProperties: false, properties });

export function registerListingAssist(app, { mobile, assist, authenticate, reserveCapacity, cleanImage }) {
  const priceOptions = { onRequest: authenticate, bodyLimit: 4096 };
  const imageOptions = { onRequest: [authenticate, reserveCapacity], bodyLimit: 6 * 1024 * 1024 };

  async function checkedImages(request, reply, dataUrls) {
    if (!await mobile.limit(request.actor, 'image', 40, dataUrls.length)) {
      reply.code(429).send({ error: 'rate_limited' });
      return;
    }
    let images;
    try {
      images = await Promise.all(dataUrls.map((value) => {
        const raw = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)?.[1];
        if (!raw || raw.length % 4 !== 0) throw new Error('invalid encoding');
        return cleanImage(Buffer.from(raw, 'base64'), 'jpeg', 1280);
      }));
    } catch {
      reply.code(422).send({ error: 'invalid_image' });
      return;
    }
    if (await assist.moderate(images) !== 'allowed') {
      reply.code(422).send({ error: 'restricted_image' });
      return;
    }
    return images;
  }

  app.post('/v1/listings/prices', { ...priceOptions, schema: { body: body(['query'], { ...fields, query: { ...text(100), minLength: 2 } }) } }, async (request, reply) => {
    if (!await mobile.limit(request.actor, 'price', 40)) return reply.code(429).send({ error: 'rate_limited' });
    return { comps: await assist.search(request.body, {}) };
  });

  app.post('/v1/listings/check', { ...imageOptions, schema: { body: body(['images', 'consent'], {
    images: { type: 'array', minItems: 1, maxItems: 5, items: image }, consent,
  }) } }, async (request, reply) => {
    if (await checkedImages(request, reply, request.body.images)) return { allowed: true };
    return reply;
  });

  app.post('/v1/listings/web-labels', { ...imageOptions, schema: { body: body(['image', 'consent'], { image, consent }) } }, async (request, reply) => {
    const images = await checkedImages(request, reply, [request.body.image]);
    if (!images) return reply;
    return assist.webLabels(images[0]);
  });

  app.post('/v1/listings/visual', { ...imageOptions, schema: { body: body(['image', 'consent'], {
    ...fields, image, consent,
  }) } }, async (request, reply) => {
    const { image: photo, consent: _consent, ...input } = request.body;
    const images = await checkedImages(request, reply, [photo]);
    if (!images) return reply;
    return assist.visual(input, images[0]);
  });
}
