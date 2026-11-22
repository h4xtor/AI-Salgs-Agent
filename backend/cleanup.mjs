import { objectConfig, privatePool } from './config.mjs';
import { purgeOnePendingUpload } from './maintenance.mjs';
import { createPrivateObjects } from './objects.mjs';

let pool, objects;
try {
  pool = privatePool('CLEANUP_DATABASE_URL');
  objects = createPrivateObjects(objectConfig());
  let removed = 0;
  while (removed < 100 && await purgeOnePendingUpload(pool, objects)) removed++;
  console.log('Purged pending uploads: ' + removed);
} catch {
  console.error('Pending upload cleanup failed. Check private database/storage roles.');
  process.exitCode = 1;
} finally {
  if (objects) objects.close();
  if (pool) await pool.end();
}
