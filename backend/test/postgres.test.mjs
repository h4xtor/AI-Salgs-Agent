import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import pg from 'pg';
import { createAdminStore } from '../admin-store.mjs';
import { purgeOnePendingUpload } from '../maintenance.mjs';
import { createMobileStore } from '../mobile-store.mjs';
import { createStore } from '../store.mjs';

const adminUrl = process.env.SALGS_TEST_DATABASE_URL;
const alice = 'a:' + 'a'.repeat(64);
const bob = 'a:' + 'b'.repeat(64);

test('Postgres enforces ownership, serializes idempotent jobs and protects leases', { skip: !adminUrl && 'set SALGS_TEST_DATABASE_URL' }, async (t) => {
  const tag = 'salgs_test_' + randomBytes(6).toString('hex');
  const password = randomBytes(24).toString('hex');
  const owner = new pg.Client({ connectionString: adminUrl });
  await owner.connect();
  t.after(async () => {
    await owner.query('DROP SCHEMA IF EXISTS ' + tag + ' CASCADE');
    await owner.query('DROP ROLE IF EXISTS ' + tag + ', ' + tag + '_worker, ' + tag + '_cleanup, ' + tag + '_admin, ' + tag + '_migration');
    await owner.end();
  });
  await owner.query(await readFile(new URL('../sql/000-roles.sql', import.meta.url), 'utf8'));
  for (const [suffix, group] of [['', 'salgs_api'], ['_worker', 'salgs_worker'], ['_cleanup', 'salgs_cleanup'], ['_admin', 'salgs_admin']]) {
    await owner.query('CREATE ROLE ' + tag + suffix + " LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '" + password + "'");
    await owner.query('GRANT ' + group + ' TO ' + tag + suffix);
  }
  await owner.query('CREATE ROLE ' + tag + '_migration NOLOGIN NOSUPERUSER NOBYPASSRLS');
  await owner.query('CREATE SCHEMA ' + tag + ' AUTHORIZATION ' + tag + '_migration');
  await owner.query('SET ROLE ' + tag + '_migration');
  await owner.query('SET search_path TO ' + tag);
  await owner.query(await readFile(new URL('../sql/001-baseline.sql', import.meta.url), 'utf8'));
  await owner.query(await readFile(new URL('../sql/002-owner-admin.sql', import.meta.url), 'utf8'));
  await owner.query(await readFile(new URL('../sql/003-mobile-auth.sql', import.meta.url), 'utf8'));
  await owner.query('GRANT USAGE ON SCHEMA ' + tag + ' TO salgs_api, salgs_worker, salgs_cleanup, salgs_admin');

  await owner.query('RESET ROLE');

  const runtimeUrl = new URL(adminUrl);
  runtimeUrl.username = tag;
  runtimeUrl.password = password;
  runtimeUrl.searchParams.set('options', '-c search_path=' + tag);
  const pool = new pg.Pool({ connectionString: runtimeUrl.href });
  runtimeUrl.username = tag + '_worker';
  const workerPool = new pg.Pool({ connectionString: runtimeUrl.href });
  runtimeUrl.username = tag + '_cleanup';
  const cleanupPool = new pg.Pool({ connectionString: runtimeUrl.href });
  runtimeUrl.username = tag + '_admin';
  const adminPool = new pg.Pool({ connectionString: runtimeUrl.href });
  const store = createStore(pool, workerPool);
  try {
    await store.assertRuntime();
    await t.test('app sessions, single-use handoffs and concurrent quotas work in Postgres', async () => {
      const mobile = createMobileStore(pool);
      assert.equal(await mobile.reserveWeb(), true);
      await pool.query("UPDATE mobile_quota SET used = 899 WHERE quota_key = 'web-detection:all'");
      const attempts = await Promise.all(Array.from({ length: 10 }, () => mobile.reserveWeb()));
      assert.equal(attempts.filter(Boolean).length, 1);
      await mobile.clean();
      assert.equal(await mobile.reserveWeb(), false);
      const token = 'mob_' + 'B'.repeat(43);
      const { createHash } = await import('node:crypto');
      const hash = (value) => createHash('sha256').update(value).digest('base64url');
      await mobile.create('flow', 'challenge');
      assert.equal(await mobile.pending('flow'), 'challenge');
      assert.equal(await mobile.start('flow', 'browser', { state: 'state', nonce: 'nonce' }), true);
      assert.equal(await mobile.callback('state', 'wrong-browser'), undefined);
      const callbacks = await Promise.all([mobile.callback('state', 'browser'), mobile.callback('state', 'browser')]);
      assert.equal(callbacks.filter(Boolean).length, 1);
      await mobile.accept('flow', alice);
      assert.equal(await mobile.exchange('flow', 'wrong', hash(token)), undefined);
      const exchanges = await Promise.all([mobile.exchange('flow', 'challenge', hash(token)), mobile.exchange('flow', 'challenge', hash(token))]);
      assert.deepEqual(exchanges.filter(Boolean), [alice]);
      assert.equal(await mobile.verify('Bearer ' + token), alice);
      await assert.rejects(adminPool.query('SELECT * FROM mobile_sessions'), { code: '42501' });
      const accepted = await Promise.all(Array.from({ length: 8 }, () => mobile.limit(alice, 'price', 3)));
      assert.equal(accepted.filter(Boolean).length, 3);
      await mobile.revoke('Bearer ' + token);
      assert.equal(await mobile.verify('Bearer ' + token), undefined);
      await mobile.create('expired', 'challenge');
      await pool.query("UPDATE mobile_sign_in SET expires_at = now() WHERE id = 'expired'");
      await mobile.clean();
      assert.equal((await pool.query("SELECT 1 FROM mobile_sign_in WHERE id = 'expired'")).rowCount, 0);
    });
    const file = await store.reserveUpload(alice, 'uploads/' + tag + '.jpg');
    const pending = await store.reserveUpload(alice, 'uploads/pending-' + tag + '.jpg');
    assert.equal(await store.createJob(alice, [pending], 'pending000'), null);
    await store.commitUpload(alice, file, 1024, async () => {});
    assert.equal(await store.createJob(bob, [file], 'cross-user'), null);
    const other = await store.reserveUpload(alice, 'uploads/other-' + tag + '.jpg');
    await store.commitUpload(alice, other, 512, async () => {});
    const [first, same] = await Promise.all([
      store.createJob(alice, [file], 'repeated001'),
      store.createJob(alice, [file], 'repeated001'),
    ]);
    assert.equal(first.id, same.id);
    assert.equal(await store.createJob(alice, [other], 'repeated001'), 'conflict');
    assert.equal(await store.getJob(bob, first.id), null);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM jobs')).rows[0].n, 0);

    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SELECT set_config('salgs.actor', 'worker', true)");
      assert.equal((await db.query('SELECT count(*)::int AS n FROM jobs')).rows[0].n, 0);
      await db.query('ROLLBACK');
    } finally { db.release(); }

    const leases = await Promise.all([store.claim(), store.claim()]);
    const claimed = leases.find(Boolean);
    assert.equal(leases.filter(Boolean).length, 1);
    assert.equal(claimed.id, first.id);
    assert.deepEqual(claimed.object_keys, ['uploads/' + tag + '.jpg']);
    await owner.query("UPDATE jobs SET lease_until = now() - interval '1 second' WHERE id = $1", [claimed.id]);
    const retried = await store.claim();
    assert.equal(retried.attempts, 2);
    assert.equal(await store.settle(claimed, 'succeeded'), false);
    assert.equal(await store.settle(retried, 'succeeded'), true);
    assert.equal((await store.getJob(alice, first.id)).state, 'succeeded');
    assert.equal(await store.createJob(alice, [pending], 'repeated001'), 'conflict');
    assert.equal(await purgeOnePendingUpload(cleanupPool, { remove: () => assert.fail('recent upload') }), false);
    await owner.query("UPDATE uploads SET created_at = now() - interval '25 hours' WHERE id = $1", [pending]);
    await assert.rejects(purgeOnePendingUpload(cleanupPool, { remove: async () => { throw new Error('storage offline'); } }), /storage offline/);
    const removed = [];
    assert.equal(await purgeOnePendingUpload(cleanupPool, { remove: async (key) => removed.push(key) }), true);
    assert.deepEqual(removed, ['uploads/pending-' + tag + '.jpg']);
    assert.equal(await purgeOnePendingUpload(cleanupPool, { remove: () => assert.fail('no pending uploads') }), false);
    let wrote = false;
    await assert.rejects(store.commitUpload(alice, pending, 512, async () => { wrote = true; }), /pending upload missing/);
    assert.equal(wrote, false);
    await t.test('owner role reads only aggregates and persists single-use flows, revocation and audit', async () => {
      const admin = createAdminStore(adminPool);
      await admin.assertRuntime();
      await assert.rejects(createAdminStore(pool).assertRuntime(), /isolated/);
      await assert.rejects(pool.query('SELECT * FROM admin_sessions'), { code: '42501' });
      await assert.rejects(adminPool.query('SELECT bytes FROM uploads'), { code: '42501' });
      await assert.rejects(adminPool.query('SELECT state FROM jobs'), { code: '42501' });
      await owner.query('GRANT salgs_admin TO ' + tag);
      try { await assert.rejects(store.assertRuntime(), /must enforce/); }
      finally { await owner.query('REVOKE salgs_admin FROM ' + tag); }
      await assert.rejects(adminPool.query("UPDATE jobs SET state = 'failed'"), { code: '42501' });
      assert.deepEqual(await admin.overview(), { uploads: 2, complete_uploads: 2, jobs: {
        queued: 0, running: 0, succeeded: 1, failed: 0,
      } });

      const flowKey = '1'.repeat(64);
      const sessionKey = '2'.repeat(64);
      const principal = '3'.repeat(64);
      const flow = { codeVerifier: 'verifier', nonce: 'nonce', state: 'state' };
      await admin.startFlow(flowKey, flow);
      assert.equal(await admin.takeFlow(flowKey, 'wrong-state'), null);
      const useAttempts = await Promise.all([admin.takeFlow(flowKey, 'state'), admin.takeFlow(flowKey, 'state')]);
      assert.deepEqual(useAttempts.filter(Boolean), [flow]);
      const time = Math.floor(Date.now() / 1000);
      await admin.issueSession(sessionKey, principal, time);
      assert.deepEqual(await admin.getSession(sessionKey), { principal, auth_time: time });
      await admin.denied();
      await admin.endSession(sessionKey);
      assert.equal(await admin.getSession(sessionKey), null);
      await assert.rejects(adminPool.query('DELETE FROM admin_audit'), { code: '42501' });
      assert.deepEqual((await owner.query('SELECT event, principal FROM admin_audit ORDER BY id')).rows,
        [{ event: 'login_succeeded', principal }, { event: 'login_denied', principal: null }, { event: 'logout', principal }]);
    });
  } finally {
    await Promise.all([pool.end(), workerPool.end(), cleanupPool.end(), adminPool.end()]);
  }
});
