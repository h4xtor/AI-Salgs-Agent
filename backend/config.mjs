import pg from 'pg';

export function required(key) {
  const value = process.env[key];
  if (!value) throw new Error('missing configuration: ' + key);
  return value;
}
export function httpsUrl(key, optional = false) {
  if (optional && !process.env[key]) return undefined;
  const url = new URL(required(key));
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('expected a trusted HTTPS URL for ' + key);
  }
  return url;
}
export function privatePool(key) {
  const url = new URL(required(key));
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('expected Postgres URL');
  const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
  for (const option of [...url.searchParams.keys()]) {
    if (!option.toLowerCase().startsWith('ssl')) continue;
    if (option !== 'sslmode' || !['verify-full', ...(loopback ? ['disable'] : [])].includes(url.searchParams.get(option))) {
      throw new Error('unsupported TLS option in Postgres URL');
    }
    url.searchParams.delete(option);
  }
  const pool = new pg.Pool({ connectionString: url.href, ssl: loopback ? false : { rejectUnauthorized: true },
    max: 10, connectionTimeoutMillis: 3000, idleTimeoutMillis: 30_000 });
  pool.on('error', () => console.error('Postgres pool connection lost'));
  return pool;
}
export function objectConfig() {
  const endpoint = httpsUrl('S3_ENDPOINT', true);
  return { bucket: required('S3_BUCKET'),
    config: { region: required('S3_REGION'), endpoint: endpoint?.href, forcePathStyle: Boolean(endpoint) } };
}
