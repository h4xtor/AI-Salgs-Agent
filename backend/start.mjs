import { createRemoteJWKSet } from 'jose';
import { createAdminOidc, createMobileOidc } from './admin-oidc.mjs';
import { createAdminStore } from './admin-store.mjs';
import { principalKey, registerAdmin } from './admin.mjs';
import { createApp } from './app.mjs';
import { accessTokenVerifier } from './auth.mjs';
import { httpsUrl, objectConfig, privatePool, required } from './config.mjs';
import { createListingProviders } from './listing-providers.mjs';
import { createTraderaTestProvider } from './tradera-test-provider.mjs';
import { createTurnstileCheck, registerMobileLogin } from './mobile-login.mjs';
import { createMobileStore } from './mobile-store.mjs';
import { createPrivateObjects } from './objects.mjs';
import { createStore } from './store.mjs';

let pool, objects, app, adminPool;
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
  let mobile, assist, mobileLogin, testPricing;
  if (Object.keys(process.env).some((key) => key.startsWith('APP_LOGIN_'))) {
    const publicUrl = httpsUrl('APP_LOGIN_ORIGIN');
    if (publicUrl.pathname !== '/') throw new Error('app login needs a public HTTPS origin');
    const appIssuer = required('APP_LOGIN_ISSUER');
    httpsUrl('APP_LOGIN_ISSUER');
    const clientId = required('APP_LOGIN_CLIENT_ID');
    if (appIssuer === process.env.ADMIN_ISSUER && clientId === process.env.ADMIN_CLIENT_ID) throw new Error('separate admin and app clients');
    const oidc = await createMobileOidc({ issuer: appIssuer, clientId, clientSecret: required('APP_LOGIN_CLIENT_SECRET'),
      redirectUri: publicUrl.origin + '/app-login/callback' });
    mobile = createMobileStore(pool);
    await mobile.clean();
    mobileLogin = { store: mobile, oidc, origin: publicUrl.origin, siteKey: required('APP_LOGIN_TURNSTILE_SITE_KEY'),
      challengePassed: createTurnstileCheck({ secret: required('APP_LOGIN_TURNSTILE_SECRET'), hostname: publicUrl.hostname }) };
    const { EBAY_APP_ID: ebayId, EBAY_APP_SECRET: ebaySecret, EBAY_ENVIRONMENT: ebayEnvironment,
      IMAGE_MODERATION_KEY: moderationKey, IMAGE_MODERATION_MODEL: moderationModel } = process.env;
    if ((ebayId || ebaySecret || ebayEnvironment) && !(ebayId && ebaySecret && ['sandbox', 'approved-production'].includes(ebayEnvironment)) ||
        Boolean(moderationKey) !== Boolean(moderationModel)) throw new Error('invalid provider configuration');
    assist = createListingProviders({ ebayId, ebaySecret, ebayEnvironment, moderationKey, moderationModel,
      googleVisionKey: process.env.GOOGLE_WEB_DETECTION_KEY });
    if (process.env.SALGS_DEPLOYMENT === 'test' && process.env.SALGS_TEST_PRICING_ENABLED === 'true') {
      const categories = process.env.TRADERA_TEST_LEAF_CATEGORIES ? JSON.parse(process.env.TRADERA_TEST_LEAF_CATEGORIES) : {};
      const traderaConfigured = process.env.TRADERA_TEST_APP_ID && process.env.TRADERA_TEST_APP_KEY && Object.keys(categories).length;
      testPricing = {
        ebay: ebayEnvironment === 'approved-production' ? (input) => assist.search(input, { testText: true }) : null,
        tradera: traderaConfigured ? createTraderaTestProvider({ deployment:'test',enabled:true,
          appId:process.env.TRADERA_TEST_APP_ID,appKey:process.env.TRADERA_TEST_APP_KEY,verifiedLeafCategories:categories }) : null,
      };
    }
  }
  app = createApp({ verify, store, objects, mobile, assist, testPricing, trustProxy: process.env.TRUSTED_PROXY || false });
  if (mobileLogin) {
    registerMobileLogin(app, mobileLogin);
    const timer = setInterval(() => mobile.clean().catch(() => console.error('App session cleanup failed')), 600_000).unref();
    app.addHook('onClose', async () => clearInterval(timer));
  }
  await store.assertRuntime();
  if (Object.keys(process.env).some((key) => key.startsWith('ADMIN_'))) {
    httpsUrl('ADMIN_ISSUER');
    const adminIssuer = required('ADMIN_ISSUER');
    const redirectUri = httpsUrl('ADMIN_REDIRECT_URI').href;
    const oidc = await createAdminOidc({ issuer: adminIssuer, redirectUri,
      clientId: required('ADMIN_CLIENT_ID'), clientSecret: required('ADMIN_CLIENT_SECRET'),
      requiredAcr: required('ADMIN_REQUIRED_ACR') });
    adminPool = privatePool('ADMIN_DATABASE_URL');
    const admin = createAdminStore(adminPool);
    await admin.assertRuntime();
    registerAdmin(app, { oidc, store: admin, redirectUri, ownerKey: principalKey(adminIssuer, required('ADMIN_OWNER_SUBJECT')) });
  }
  await app.listen({ port: Number(process.env.PORT ?? '3000'), host: process.env.HOST ?? '127.0.0.1' });
  console.log('Salgsassistent API ready');
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => {
    await app.close();
    objects.close();
    await pool.end();
    if (adminPool) await adminPool.end();
  });
} catch {
  console.error('API startup failed. Check configuration and Postgres migration.');
  if (app) await app.close();
  if (objects) objects.close();
  if (pool) await pool.end();
  if (adminPool) await adminPool.end();
  process.exitCode = 1;
}
