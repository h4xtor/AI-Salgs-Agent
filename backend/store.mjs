import { createHash } from 'node:crypto';

const maxAttempts = 3;
const projection = 'id, correlation_id, state, attempts, created_at, updated_at';

export function createStore(pool, workerPool) {
  async function transaction(dbPool, actor, fn) {
    const client = await dbPool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('salgs.actor', $1, true), set_config('statement_timeout', '5000', true)", [actor]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* Pool discards a broken connection. */ }
      throw error;
    } finally {
      client.release();
    }
  }

  function forUser(actor, fn) {
    if (!/^a:[a-f0-9]{64}$/.test(actor)) throw new Error('invalid actor');
    return transaction(pool, actor, fn);
  }

  return {
    async assertRuntime() {
      const result = await pool.query("SELECT row_security_active('uploads') AND row_security_active('jobs') AND row_security_active('job_uploads') AND pg_has_role('salgs_api', 'USAGE') AND NOT pg_has_role('salgs_worker', 'MEMBER') AND NOT pg_has_role('salgs_cleanup', 'MEMBER') AND NOT COALESCE(pg_has_role(to_regrole('salgs_admin'), 'MEMBER'), false) AS enabled");
      if (!result.rows[0].enabled) throw new Error('database role must enforce row-level security');
    },
    reserveUpload(actor, objectKey) {
      return forUser(actor, async (db) => {
        const { rows } = await db.query('INSERT INTO uploads (actor, object_key) VALUES ($1, $2) RETURNING id', [actor, objectKey]);
        return rows[0].id;
      });
    },
    commitUpload(actor, id, bytes, write) {
      return forUser(actor, async (db) => {
        const pending = await db.query('SELECT id FROM uploads WHERE actor = $1 AND id = $2 AND bytes IS NULL FOR UPDATE', [actor, id]);
        if (pending.rowCount !== 1) throw new Error('pending upload missing');
        await write();
        const { rowCount } = await db.query('UPDATE uploads SET bytes = $3 WHERE actor = $1 AND id = $2 AND bytes IS NULL', [actor, id, bytes]);
        if (rowCount !== 1) throw new Error('upload is missing or already complete');
      });
    },
    createJob(actor, uploads, key) {
      const digest = createHash('sha256').update(JSON.stringify(uploads)).digest('hex');
      return forUser(actor, async (db) => {
        const existingJob = async () => {
          const { rows } = await db.query('SELECT ' + projection + ', request_hash FROM jobs WHERE actor = $1 AND idempotency_key = $2', [actor, key]);
          if (!rows[0]) return null;
          const { request_hash, ...response } = rows[0];
          return request_hash === digest ? response : 'conflict';
        };
        const previous = await existingJob();
        if (previous) return previous;
        const ready = await db.query('SELECT id FROM uploads WHERE actor = $1 AND id = ANY($2::uuid[]) AND bytes IS NOT NULL', [actor, uploads]);
        if (ready.rowCount !== uploads.length) return null;
        const inserted = await db.query(
          'INSERT INTO jobs (actor, idempotency_key, request_hash) VALUES ($1, $2, $3) ' +
          'ON CONFLICT (actor, idempotency_key) DO NOTHING RETURNING ' + projection,
          [actor, key, digest],
        );
        const job = inserted.rows[0];
        if (job) {
          await db.query(
            'INSERT INTO job_uploads (actor, job_id, upload_id, position) ' +
            'SELECT $1, $2, upload_id, position FROM unnest($3::uuid[]) WITH ORDINALITY AS photos(upload_id, position)',
            [actor, job.id, uploads],
          );
          return job;
        }
        return existingJob();
      });
    },
    getJob(actor, id) {
      return forUser(actor, async (db) => {
        const { rows } = await db.query('SELECT ' + projection + ' FROM jobs WHERE actor = $1 AND id = $2', [actor, id]);
        return rows[0] ?? null;
      });
    },
    claim() {
      return transaction(workerPool, '', async (db) => {
        await db.query(
          "UPDATE jobs SET state = 'failed', lease_id = NULL, lease_until = NULL, updated_at = now() " +
          "WHERE state = 'running' AND lease_until <= now() AND attempts = $1",
          [maxAttempts],
        );
        const { rows } = await db.query(
          "WITH next AS (SELECT actor, id FROM jobs WHERE attempts < $1 AND " +
          "((state = 'queued' AND available_at <= now()) OR (state = 'running' AND lease_until <= now())) " +
          "ORDER BY available_at, created_at LIMIT 1 FOR UPDATE SKIP LOCKED) " +
          "UPDATE jobs j SET state = 'running', attempts = j.attempts + 1, lease_id = gen_random_uuid(), " +
          "lease_until = now() + interval '120 seconds', updated_at = now() FROM next " +
          "WHERE j.actor = next.actor AND j.id = next.id RETURNING j.actor, j.id, j.lease_id, j.attempts, j.correlation_id",
          [maxAttempts],
        );
        const job = rows[0];
        if (!job) return null;
        const photos = await db.query(
          'SELECT u.object_key FROM job_uploads j JOIN uploads u ON u.actor = j.actor AND u.id = j.upload_id ' +
          'WHERE j.actor = $1 AND j.job_id = $2 ORDER BY j.position',
          [job.actor, job.id],
        );
        return { ...job, object_keys: photos.rows.map((row) => row.object_key) };
      });
    },
    settle(job, outcome) {
      if (!['succeeded', 'failed', 'retry'].includes(outcome)) throw new Error('invalid job outcome');
      return transaction(workerPool, '', async (db) => {
        const { rowCount } = await db.query(
          "UPDATE jobs SET state = CASE WHEN $4 = 'retry' AND attempts < $5 THEN 'queued' " +
          "WHEN $4 = 'succeeded' THEN 'succeeded' ELSE 'failed' END, " +
          "available_at = now() + (interval '5 seconds' * power(2, attempts - 1)), " +
          "lease_id = NULL, lease_until = NULL, updated_at = now() " +
          "WHERE actor = $1 AND id = $2 AND lease_id = $3 AND lease_until > now() AND state = 'running'",
          [job.actor, job.id, job.lease_id, outcome, maxAttempts],
        );
        return rowCount === 1;
      });
    },
  };
}
