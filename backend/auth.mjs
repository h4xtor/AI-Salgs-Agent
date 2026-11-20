import { createHash } from 'node:crypto';
import { jwtVerify } from 'jose';

export function accessTokenVerifier({ issuer, audience, keySet }) {
  return async (authorization) => {
    const token = /^Bearer ([A-Za-z0-9_.-]{1,8192})$/i.exec(authorization ?? '')?.[1];
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, keySet, {
        issuer, audience, algorithms: ['RS256'], typ: 'at+jwt',
        requiredClaims: ['exp', 'iat', 'sub'], maxTokenAge: '15m', clockTolerance: 5,
      });
      if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255 ||
        typeof payload.scope !== 'string' || !payload.scope.split(' ').includes('salgs:app')) return null;
      return 'a:' + createHash('sha256').update(JSON.stringify([issuer, payload.sub])).digest('hex');
    } catch {
      return null;
    }
  };
}
