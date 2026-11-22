import * as oidc from 'openid-client'

const MAX_AUTH_AGE_SECONDS = 0
const CLOCK_TOLERANCE_SECONDS = 30

function parseHttpsUrl(value) {
  if (typeof value !== 'string' || !value.startsWith('https://') || /[\s#]/.test(value)) {
    return null
  }
  const url = URL.parse(value)
  return url && !url.username && !url.password ? url : null
}

function nonemptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

export async function createAdminOidc({ issuer, clientId, clientSecret, redirectUri, requiredAcr }) {
  if (!nonemptyString(requiredAcr) || /\s/.test(requiredAcr)) throw new Error('Invalid admin OIDC configuration')
  return createOidc({ issuer, clientId, clientSecret, redirectUri, requiredAcr })
}

export function createMobileOidc({ issuer, clientId, clientSecret, redirectUri }) {
  return createOidc({ issuer, clientId, clientSecret, redirectUri })
}

async function createOidc({ issuer, clientId, clientSecret, redirectUri, requiredAcr }) {
  const label = requiredAcr ? 'admin OIDC' : 'app OIDC'
  const issuerUrl = parseHttpsUrl(issuer)
  const redirectUrl = parseHttpsUrl(redirectUri)
  if (!issuerUrl || issuer.includes('?') || issuerUrl.pathname.includes('/.well-known/') ||
      !redirectUrl || redirectUrl.href !== redirectUri || redirectUri.includes('?') ||
      !nonemptyString(clientId) || !nonemptyString(clientSecret)) {
    throw new Error('Invalid ' + label + ' configuration')
  }

  let configuration
  let authorizationOrigin
  try {
    configuration = await oidc.discovery(
      issuerUrl,
      clientId,
      { [oidc.clockTolerance]: CLOCK_TOLERANCE_SECONDS },
      oidc.ClientSecretBasic(clientSecret),
      { execute: [oidc.enableNonRepudiationChecks] },
    )
    const metadata = configuration.serverMetadata()
    const authorizationUrl = parseHttpsUrl(metadata.authorization_endpoint)
    if (metadata.issuer !== issuer || !authorizationUrl ||
        !parseHttpsUrl(metadata.token_endpoint) || !parseHttpsUrl(metadata.jwks_uri) ||
        !Array.isArray(metadata.code_challenge_methods_supported) || !metadata.supportsPKCE()) {
      throw new Error()
    }
    authorizationOrigin = authorizationUrl.origin
  } catch {
    throw new Error('Invalid ' + label + ' discovery')
  }

  return {
    authorizationOrigin,
    async begin() {
      const codeVerifier = oidc.randomPKCECodeVerifier()
      const nonce = oidc.randomNonce()
      const state = oidc.randomState()
      const url = oidc.buildAuthorizationUrl(configuration, {
        redirect_uri: redirectUri,
        scope: 'openid',
        state,
        nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
        code_challenge_method: 'S256',
        ...(requiredAcr ? { prompt: 'login', max_age: String(MAX_AUTH_AGE_SECONDS), acr_values: requiredAcr } : {}),
      })
      return { url: url.href, codeVerifier, nonce, state }
    },
    async finish(currentUrl, flow) {
      if (!(currentUrl instanceof URL) || !nonemptyString(flow?.codeVerifier) ||
          !nonemptyString(flow.nonce) || !nonemptyString(flow.state)) {
        return null
      }
      const callbackUrl = new URL(currentUrl)
      callbackUrl.search = ''
      if (callbackUrl.href !== redirectUri) return null
      callbackUrl.search = currentUrl.search

      try {
        const tokens = await oidc.authorizationCodeGrant(configuration, callbackUrl, {
          pkceCodeVerifier: flow.codeVerifier,
          expectedNonce: flow.nonce,
          expectedState: flow.state,
          ...(requiredAcr ? { maxAge: MAX_AUTH_AGE_SECONDS } : {}),
        })
        const claims = tokens.claims()
        const audience = Array.isArray(claims?.aud) ? claims.aud : [claims?.aud]
        if (claims?.iss !== issuer || !nonemptyString(claims.sub) || claims.sub.length > 255 ||
            audience.length !== 1 || audience[0] !== clientId ||
            (claims.azp !== undefined && claims.azp !== clientId) ||
            (requiredAcr && (claims.acr !== requiredAcr || !Number.isSafeInteger(claims.auth_time) ||
            claims.auth_time > Math.floor(Date.now() / 1000) + CLOCK_TOLERANCE_SECONDS))) {
          return null
        }
        return { issuer, subject: claims.sub, authTime: claims.auth_time }
      } catch {
        return null
      }
    },
  }
}
