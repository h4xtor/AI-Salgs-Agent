import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import test from 'node:test'
import { createAdminOidc } from '../admin-oidc.mjs'

const settings = {
  issuer: 'https://issuer.example/realm',
  clientId: 'owner-portal',
  clientSecret: 'test-only-secret',
  redirectUri: 'https://app.example/auth/admin/callback',
  requiredAcr: 'urn:example:owner-mfa',
}
const metadata = {
  issuer: settings.issuer,
  authorization_endpoint: 'https://login.example/authorize',
  token_endpoint: 'https://issuer.example/token',
  jwks_uri: 'https://issuer.example/keys',
  code_challenge_methods_supported: ['S256'],
  id_token_signing_alg_values_supported: ['RS256'],
}
const signingKey = generateKeyPairSync('rsa', { modulusLength: 2048 })
const wrongKey = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...signingKey.publicKey.export({ format: 'jwk' }), kid: 'owner-key', alg: 'RS256' }

function mockIssuer(t, discovery = metadata) {
  let response
  const exchanges = []
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.redirect, 'manual')
    if (url === `${settings.issuer}/.well-known/openid-configuration`) {
      return Response.json(discovery)
    }
    if (url === metadata.jwks_uri) {
      return Response.json({ keys: [jwk] })
    }
    assert.equal(url, metadata.token_endpoint)
    exchanges.push(init)
    return Response.json(response)
  })
  return {
    exchanges,
    fetch,
    reply(nonce, overrides = {}, privateKey = signingKey.privateKey) {
      const now = Math.floor(Date.now() / 1000)
      const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
      const header = encode({ alg: 'RS256', kid: jwk.kid })
      const claims = encode({
        iss: settings.issuer,
        sub: 'test-owner',
        aud: settings.clientId,
        iat: now,
        exp: now + 90,
        auth_time: now,
        acr: settings.requiredAcr,
        nonce,
        ...overrides,
      })
      const jwt = `${header}.${claims}`
      const signature = sign('sha256', Buffer.from(jwt), privateKey).toString('base64url')
      response = { access_token: 'test-access-token', token_type: 'Bearer', id_token: `${jwt}.${signature}` }
      return now
    },
    replyWithoutIdToken() {
      response = { access_token: 'test-access-token', token_type: 'Bearer' }
    },
  }
}

function callback(state, uri = settings.redirectUri) {
  const url = new URL(uri)
  url.searchParams.set('code', 'test-authorization-code')
  if (state) url.searchParams.set('state', state)
  return url
}

test('starts at the discovered HTTPS endpoint and returns only a verified owner identity', async (t) => {
  const idp = mockIssuer(t)
  const oidc = await createAdminOidc(settings)
  const flow = await oidc.begin()
  const nextFlow = await oidc.begin()
  assert.equal(oidc.authorizationOrigin, 'https://login.example')
  for (const key of ['codeVerifier', 'nonce', 'state']) {
    assert.match(flow[key], /^[A-Za-z0-9_-]{43}$/)
    assert.notEqual(flow[key], nextFlow[key])
  }
  const url = new URL(flow.url)
  assert.equal(url.origin + url.pathname, metadata.authorization_endpoint)
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    client_id: settings.clientId,
    redirect_uri: settings.redirectUri,
    response_type: 'code',
    scope: 'openid',
    code_challenge: createHash('sha256').update(flow.codeVerifier).digest('base64url'),
    code_challenge_method: 'S256',
    nonce: flow.nonce,
    state: flow.state,
    prompt: 'login',
    max_age: '0',
    acr_values: settings.requiredAcr,
  })
  const authTime = idp.reply(flow.nonce)
  assert.deepEqual(await oidc.finish(callback(flow.state), flow), {
    issuer: settings.issuer,
    subject: 'test-owner',
    authTime,
  })
  assert.equal(idp.exchanges.length, 1)
  const exchange = idp.exchanges[0]
  assert.equal(exchange.method, 'POST')
  const authorization = new Headers(exchange.headers).get('authorization')
  assert.match(authorization, /^Basic /)
  const credentials = Buffer.from(authorization.slice(6), 'base64').toString()
  assert.deepEqual(credentials.split(':').map(decodeURIComponent), [settings.clientId, settings.clientSecret])
  assert.deepEqual(Object.fromEntries(new URLSearchParams(exchange.body)), {
    grant_type: 'authorization_code',
    code: 'test-authorization-code',
    redirect_uri: settings.redirectUri,
    code_verifier: flow.codeVerifier,
  })
  assert(idp.fetch.mock.calls.some(({ arguments: [url] }) => url === metadata.jwks_uri))

  const nextAuthTime = idp.reply(nextFlow.nonce, { aud: [settings.clientId], azp: settings.clientId })
  assert.deepEqual(await oidc.finish(callback(nextFlow.state), nextFlow), {
    issuer: settings.issuer,
    subject: 'test-owner',
    authTime: nextAuthTime,
  })
})

test('rejects incomplete flow, incorrect state or a different callback before contacting token endpoint', async (t) => {
  const idp = mockIssuer(t)
  const oidc = await createAdminOidc(settings)
  const flow = await oidc.begin()
  idp.reply(flow.nonce)
  for (const key of ['codeVerifier', 'state', 'nonce']) {
    assert.equal(await oidc.finish(callback(flow.state), { ...flow, [key]: undefined }), null)
  }
  assert.equal(await oidc.finish(callback('wrong-state'), flow), null)
  assert.equal(await oidc.finish(callback(), flow), null)
  const duplicateState = callback(flow.state)
  duplicateState.searchParams.append('state', flow.state)
  assert.equal(await oidc.finish(duplicateState, flow), null)
  assert.equal(await oidc.finish(callback(flow.state, 'https://other.example/auth/admin/callback'), flow), null)
  assert.equal(await oidc.finish(callback(flow.state, `${settings.redirectUri}/`), flow), null)
  assert.equal(idp.exchanges.length, 0)
})

test('rejects credentials without exact signed owner MFA claims', async (t) => {
  const idp = mockIssuer(t)
  const oidc = await createAdminOidc(settings)
  const now = Math.floor(Date.now() / 1000)
  for (const [name, overrides] of Object.entries({
    'missing MFA assurance': { acr: undefined },
    'wrong MFA assurance': { acr: 'password-only' },
    'missing authentication time': { auth_time: undefined },
    'stale authentication': { auth_time: now - 120 },
    'future authentication': { auth_time: now + 120 },
    'wrong issuer': { iss: 'https://other.example/realm' },
    'wrong audience': { aud: 'other-client' },
    'untrusted additional audience': { aud: [settings.clientId, 'other-client'], azp: settings.clientId },
    'untrusted authorized party': { azp: 'other-client' },
    'wrong nonce': { nonce: 'wrong-nonce' },
    'expired ID token': { exp: now - 120 },
  })) {
    const flow = await oidc.begin()
    idp.reply(flow.nonce, overrides)
    assert.equal(await oidc.finish(callback(flow.state), flow), null, name)
  }
  const flow = await oidc.begin()
  idp.reply(flow.nonce, {}, wrongKey.privateKey)
  assert.equal(await oidc.finish(callback(flow.state), flow), null, 'untrusted signing key')
  idp.replyWithoutIdToken()
  assert.equal(await oidc.finish(callback(flow.state), flow), null, 'missing ID token')
})

test('requires trusted issuer and redirect configuration before discovery', async (t) => {
  const idp = mockIssuer(t)
  for (const overrides of [
    { issuer: 'http://issuer.example/realm' },
    { issuer: `${settings.issuer}/.well-known/openid-configuration` },
    { redirectUri: 'http://app.example/auth/admin/callback' },
    { redirectUri: `${settings.redirectUri}?extra=1` },
    { requiredAcr: '' },
    { clientSecret: '' },
  ]) {
    await assert.rejects(createAdminOidc({ ...settings, ...overrides }), /Invalid admin OIDC configuration/)
  }
  assert.equal(idp.fetch.mock.callCount(), 0)
})

for (const overrides of [
  { issuer: `${settings.issuer}/` },
  { authorization_endpoint: 'http://login.example/authorize' },
  { token_endpoint: 'http://issuer.example/token' },
  { jwks_uri: undefined },
  { code_challenge_methods_supported: ['plain'] },
]) {
  test(`rejects unsafe discovery metadata for ${Object.keys(overrides)[0]}`, async (t) => {
    const idp = mockIssuer(t, { ...metadata, ...overrides })
    await assert.rejects(createAdminOidc(settings), /Invalid admin OIDC discovery/)
    assert.equal(idp.fetch.mock.callCount(), 1)
  })
}
