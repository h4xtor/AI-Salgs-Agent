export async function purgeOnePendingUpload(pool, objects) {
  const db = await pool.connect();
  let discard;
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL statement_timeout = '5s'");
    const { rows } = await db.query(
      "WITH candidate AS (SELECT actor, id FROM uploads WHERE bytes IS NULL AND created_at < now() - interval '24 hours' " +
      "ORDER BY created_at LIMIT 1) DELETE FROM uploads u USING candidate c " +
      "WHERE u.actor = c.actor AND u.id = c.id AND u.bytes IS NULL RETURNING u.object_key",
    );
    if (rows[0]) await objects.remove(rows[0].object_key);
    await db.query('COMMIT');
    return Boolean(rows[0]);
  } catch (error) {
    try { await db.query('ROLLBACK'); } catch (rollbackError) { discard = rollbackError; }
    throw error;
  } finally {
    db.release(discard);
  }
}
