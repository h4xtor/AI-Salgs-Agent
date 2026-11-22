export function createAdminStore(pool) {
  async function transaction(fn) {
    const db = await pool.connect();
    let discard;
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL statement_timeout = '5s'");
      const result = await fn(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      try { await db.query('ROLLBACK'); } catch (rollbackError) { discard = rollbackError; }
      throw error;
    } finally {
      db.release(discard);
    }
  }
  async function audit(db, event, principal = null) {
    await db.query('INSERT INTO admin_audit (event, principal) VALUES ($1, $2)', [event, principal]);
  }

  return {
    async assertRuntime() {
      const { rows } = await pool.query(
        "SELECT row_security_active('admin_sessions') AND pg_has_role('salgs_admin', 'USAGE') AND " +
        "NOT pg_has_role('salgs_api', 'MEMBER') AND NOT pg_has_role('salgs_worker', 'MEMBER') AND " +
        "NOT pg_has_role('salgs_cleanup', 'MEMBER') AS enabled",
      );
      if (!rows[0].enabled) throw new Error('admin database role must be isolated');
    },
    startFlow(key, flow) {
      return transaction(async (db) => {
        await db.query('DELETE FROM admin_flows WHERE expires_at <= now()');
        await db.query('INSERT INTO admin_flows (token_digest, code_verifier, nonce, state) VALUES ($1, $2, $3, $4)',
          [key, flow.codeVerifier, flow.nonce, flow.state]);
      });
    },
    async takeFlow(key, state) {
      const { rows } = await pool.query(
        'DELETE FROM admin_flows WHERE token_digest = $1 AND state = $2 AND expires_at > now() RETURNING code_verifier AS "codeVerifier", nonce, state', [key, state],
      );
      return rows[0] ?? null;
    },
    issueSession(key, principal, authTime, previous) {
      return transaction(async (db) => {
        await db.query('DELETE FROM admin_sessions WHERE expires_at <= now() OR token_digest = $1', [previous ?? null]);
        await db.query('INSERT INTO admin_sessions (token_digest, principal, auth_time) VALUES ($1, $2, $3)', [key, principal, authTime]);
        await audit(db, 'login_succeeded', principal);
      });
    },
    async getSession(key) {
      const { rows } = await pool.query('SELECT principal, auth_time FROM admin_sessions WHERE token_digest = $1 AND expires_at > now()', [key]);
      return rows[0] ? { ...rows[0], auth_time: Number(rows[0].auth_time) } : null;
    },
    endSession(key) {
      return transaction(async (db) => {
        const { rows } = await db.query('DELETE FROM admin_sessions WHERE token_digest = $1 RETURNING principal', [key]);
        if (rows[0]) await audit(db, 'logout', rows[0].principal);
      });
    },
    async denied() { await audit(pool, 'login_denied'); },
    async overview() {
      const { rows } = await pool.query('SELECT * FROM admin_overview');
      const { uploads, complete_uploads, ...jobs } = rows[0];
      return { uploads, complete_uploads, jobs };
    },
  };
}
