import { createRemoteJWKSet } from 'jose';
import { createApp } from './app.mjs';
import { accessTokenVerifier } from './auth.mjs';
import { httpsUrl, objectConfig, privatePool, required } from './config.mjs';
import { createPrivateObjects } from './objects.mjs';
import { createStore } from './store.mjs';

let pool, objects, app;
try {
  const issuer = required('OIDC_ISSUER');
  httpsUrl('OIDC_ISSUER');
  const verify = accessTokenVerifier({
    issuer,
    audience: required('OIDC_AUDIENCE'),
    keySet: createRemoteJWKSet(httpsUrl('OIDC_JWKS_URI'), { timeoutDuration: 3000 }),
  });
  objects = createPrivateObjects(objectConfig());
  pool = privatePool('DATABASE_URL');
  const store = createStore(pool);
  app = createApp({ verify, store, objects, trustProxy: process.env.TRUSTED_PROXY || false });
  await store.assertRuntime();
  await app.listen({ port: Number(process.env.PORT ?? '3000'), host: process.env.HOST ?? '127.0.0.1' });
  console.log('Salgsassistent API ready');
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => {
    await app.close();
    objects.close();
    await pool.end();
  });
} catch {
  console.error('API startup failed. Check configuration and Postgres migration.');
  if (app) await app.close();
  if (objects) objects.close();
  if (pool) await pool.end();
  process.exitCode = 1;
}
