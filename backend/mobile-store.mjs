import { createHash } from 'node:crypto';

function sessionHash(authorization) {
  const token = /^Bearer (mob_[A-Za-z0-9_-]{43})$/i.exec(authorization ?? '')?.[1];
  return token && createHash('sha256').update(token).digest('base64url');
}

export function createMobileStore(pool) {
  const query = (sql, values) => pool.query(sql, values);
  const consume = async (quota, maximum, amount) => (await query(
    `INSERT INTO mobile_quota (quota_key, day, used) VALUES ($1, (now() at time zone 'utc')::date, $2)
     ON CONFLICT (quota_key, day) DO UPDATE SET used = mobile_quota.used + EXCLUDED.used
     WHERE mobile_quota.used + EXCLUDED.used <= $3`, [quota, amount, maximum],
  )).rowCount === 1;

  return {
    // Shared across users and both Web Detection paths. Reserve before sending, even on failure.
    async reserveWeb() {
      const result = await query(
        `INSERT INTO mobile_quota (quota_key, day, used)
         VALUES ('web-detection:all', date_trunc('month', now() at time zone 'America/Los_Angeles')::date, 1)
         ON CONFLICT (quota_key, day) DO UPDATE SET used = mobile_quota.used + 1
         WHERE mobile_quota.used < 1000`);
      return result.rowCount === 1;
    },
    async allowLogin(ip) {
      const digest = createHash('sha256').update(ip).digest('hex');
      return await consume('login:' + digest, 20, 1) && await consume('login:all', 1000, 1);
    },
    async create(id, challenge) {
      await query('INSERT INTO mobile_sign_in (id, handoff_challenge) VALUES ($1, $2)', [id, challenge]);
    },
    async pending(id) {
      return (await query('SELECT handoff_challenge FROM mobile_sign_in WHERE id = $1 AND browser_binding IS NULL AND expires_at > now()', [id])).rows[0]?.handoff_challenge;
    },
    async start(id, binding, flow) {
      return (await query(`UPDATE mobile_sign_in SET browser_binding = $2, state = $3, flow = $4
        WHERE id = $1 AND browser_binding IS NULL AND expires_at > now()`, [id, binding, flow.state, flow])).rowCount === 1;
    },
    async callback(state, binding) {
      return (await query(`UPDATE mobile_sign_in SET state = NULL
        WHERE state = $1 AND browser_binding = $2 AND expires_at > now() RETURNING id, flow`, [state, binding])).rows[0];
    },
    async accept(id, actor) {
      const result = await query(`UPDATE mobile_sign_in SET actor = $2, flow = NULL
        WHERE id = $1 AND state IS NULL AND actor IS NULL AND expires_at > now()`, [id, actor]);
      if (result.rowCount !== 1) throw new Error('login expired');
    },
    async exchange(id, challenge, tokenHash) {
      const result = await query(`WITH accepted AS (
        DELETE FROM mobile_sign_in WHERE id = $1 AND handoff_challenge = $2 AND actor IS NOT NULL AND expires_at > now() RETURNING actor
      ) INSERT INTO mobile_sessions (token_hash, actor) SELECT $3, actor FROM accepted RETURNING actor`, [id, challenge, tokenHash]);
      return result.rows[0]?.actor;
    },
    async verify(authorization) {
      const hash = sessionHash(authorization);
      if (!hash) return null;
      return (await query('SELECT actor FROM mobile_sessions WHERE token_hash = $1 AND expires_at > now()', [hash])).rows[0]?.actor;
    },
    async revoke(authorization) {
      const hash = sessionHash(authorization);
      if (hash) await query('DELETE FROM mobile_sessions WHERE token_hash = $1', [hash]);
    },
    async limit(actor, operation, maximum, amount = 1) {
      return amount <= maximum && await consume(operation + ':' + actor, maximum, amount) &&
        await consume(operation + ':all', operation === 'image' ? 400 : 600, amount);
    },
    async clean() {
      await query("DELETE FROM mobile_sign_in WHERE expires_at <= now(); DELETE FROM mobile_sessions WHERE expires_at <= now(); DELETE FROM mobile_quota WHERE quota_key <> 'web-detection:all' AND day < (now() at time zone 'utc')::date");
    },
  };
}
