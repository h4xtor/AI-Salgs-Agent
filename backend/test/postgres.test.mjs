import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import pg from 'pg';
import { purgeOnePendingUpload } from '../maintenance.mjs';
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
    await owner.query('DROP ROLE IF EXISTS ' + tag + ', ' + tag + '_worker, ' + tag + '_cleanup');
    await owner.end();
  });
  await owner.query(await readFile(new URL('../sql/000-roles.sql', import.meta.url), 'utf8'));
  for (const [suffix, group] of [['', 'salgs_api'], ['_worker', 'salgs_worker'], ['_cleanup', 'salgs_cleanup']]) {
    await owner.query('CREATE ROLE ' + tag + suffix + " LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '" + password + "'");
    await owner.query('GRANT ' + group + ' TO ' + tag + suffix);
  }
  await owner.query('CREATE SCHEMA ' + tag);
  await owner.query('SET search_path TO ' + tag);
  await owner.query(await readFile(new URL('../sql/001-baseline.sql', import.meta.url), 'utf8'));
  await owner.query('GRANT USAGE ON SCHEMA ' + tag + ' TO salgs_api, salgs_worker, salgs_cleanup');

  const runtimeUrl = new URL(adminUrl);
  runtimeUrl.username = tag;
  runtimeUrl.password = password;
  runtimeUrl.searchParams.set('options', '-c search_path=' + tag);
  const pool = new pg.Pool({ connectionString: runtimeUrl.href });
  runtimeUrl.username = tag + '_worker';
  const workerPool = new pg.Pool({ connectionString: runtimeUrl.href });
  runtimeUrl.username = tag + '_cleanup';
  const cleanupPool = new pg.Pool({ connectionString: runtimeUrl.href });
  const store = createStore(pool, workerPool);
  try {
    await store.assertRuntime();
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
  } finally {
    await Promise.all([pool.end(), workerPool.end(), cleanupPool.end()]);
  }
});
