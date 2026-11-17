import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createPrivateObjects } from '../objects.mjs';

test('S3 adapter sends a signed private, encrypted, create-only write', async (t) => {
  let request;
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const chunk of req) parts.push(chunk);
    request = { method: req.method, url: req.url, headers: req.headers, bytes: Buffer.concat(parts) };
    res.writeHead(200).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const objects = createPrivateObjects({
    bucket: 'salgs-test-bucket',
    config: { endpoint: 'http://127.0.0.1:' + server.address().port, region: 'eu-west-1',
      forcePathStyle: true, credentials: { accessKeyId: 'test-access', secretAccessKey: 'test-secret' } },
  });
  try {
    const payload = Buffer.from('sanitized bytes');
    await objects.put('uploads/example.jpg', payload);
    assert.equal(request.method, 'PUT');
    assert.match(request.url, /^\/salgs-test-bucket\/uploads\/example\.jpg/);
    assert.equal(request.headers['x-amz-acl'], undefined);
    assert.equal(request.headers['x-amz-server-side-encryption'], 'AES256');
    assert.equal(request.headers['if-none-match'], '*');
    assert.match(request.headers.authorization, /^AWS4-HMAC-SHA256 /);
    assert.deepEqual(request.bytes, payload);
  } finally {
    objects.close();
  }
});
