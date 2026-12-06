// Brugsstatistik (www/usage.js): sender kun når slået til, følger kontrakten og respekterer fravalg.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'www', 'usage.js'), 'utf8');

function makeRoot({ status = 204 } = {}) {
  const store = new Map();
  const listeners = {};
  const sent = [];
  const root = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    document: { hidden: false, addEventListener: (type, fn) => { listeners[type] = fn; } },
    crypto: require('node:crypto').webcrypto,
    fetch: (url, opts) => { sent.push({ url, opts, body: JSON.parse(opts.body) }); return Promise.resolve({ status }); },
    setInterval: () => 1,
    clearInterval: () => {},
  };
  root.window = root;
  vm.runInNewContext(SRC, root);
  return { root, store, listeners, sent };
}

const tick = () => new Promise((r) => setImmediate(r));
const button = (attrs, text) => ({ nodeType: 1, tagName: 'BUTTON', id: attrs.id || '', textContent: text || '', getAttribute: (n) => attrs[n] ?? null, parentNode: null });

test('slået fra: intet gemmes og intet sendes', async () => {
  const { root, store, sent, listeners } = makeRoot();
  root.Usage.init({ enabled: false, app: '2.5.1', variant: 'prod' });
  root.Usage.screen('home');
  root.Usage.action('photo_added');
  listeners.click({ target: button({ id: 'btn-x' }) });
  await tick();
  assert.strictEqual(sent.length, 0);
  assert.strictEqual(store.has('sr.usage.install'), false);
  assert.strictEqual(root.Usage.isEnabled(), false);
});

test('slået til: sender kontraktens felter som text/plain og tømmer køen ved 2xx', async () => {
  const { root, store, sent, listeners } = makeRoot();
  root.Usage.init({ enabled: true, app: '2.5.1-test', variant: 'preview' });
  await tick();
  root.Usage.screen('result');
  listeners.click({ target: button({ id: 'btn-deep-search' }) });
  root.Usage.action('publish_opened', 'dba');
  root.document.hidden = true;
  listeners.visibilitychange();
  await tick();
  const events = sent.flatMap((s) => s.body.events);
  const first = sent[0];
  assert.strictEqual(first.url, 'https://lense.dk/AAS/api/collect.php');
  assert.strictEqual(first.opts.headers['Content-Type'], 'text/plain;charset=UTF-8');
  assert.strictEqual(first.body.v, 1);
  assert.match(first.body.install, /^[0-9a-f-]{36}$/);
  assert.strictEqual(first.body.variant, 'preview');
  assert.deepStrictEqual(events.map((e) => e.t), ['session_start', 'screen', 'click', 'action', 'session_end']);
  const click = events.find((e) => e.t === 'click');
  assert.strictEqual(click.name, 'btn-deep-search');
  assert.strictEqual(click.screen, 'result');
  assert.ok(events.every((e) => /^[0-9a-f-]{36}$/.test(e.sid) && Number.isInteger(e.ts)));
  assert.ok(events.find((e) => e.t === 'session_end').dur >= 0);
  assert.strictEqual(JSON.parse(store.get('sr.usage.queue')).length, 0);
});

test('fejl fra serveren: events bevares til næste forsøg', async () => {
  const { root, store, sent } = makeRoot({ status: 500 });
  root.Usage.init({ enabled: true, app: 'a', variant: 'preview' });
  await tick();
  assert.strictEqual(sent.length, 1);
  assert.ok(JSON.parse(store.get('sr.usage.queue')).length >= 1);
});

test('fravalg huskes og stopper alt', async () => {
  const { root, store, sent } = makeRoot();
  root.Usage.init({ enabled: true, app: 'a', variant: 'preview' });
  await tick();
  const before = sent.length;
  root.Usage.setEnabled(false);
  root.Usage.action('photo_added');
  await tick();
  assert.strictEqual(sent.length, before);
  assert.strictEqual(store.get('sr.usage.optout'), '1');
  root.Usage.init({ enabled: true, app: 'a', variant: 'preview' });
  assert.strictEqual(root.Usage.isEnabled(), false);
});

test('klik-navne renses for tegn uden for kontrakten', async () => {
  const { root, sent, listeners } = makeRoot();
  root.Usage.init({ enabled: true, app: 'a', variant: 'preview' });
  await tick();
  listeners.click({ target: button({}, '  Søg <dybt> & "nu"  ') });
  root.document.hidden = true;
  listeners.visibilitychange();
  await tick();
  const click = sent.flatMap((s) => s.body.events).find((e) => e.t === 'click');
  assert.match(click.name, /^[A-Za-z0-9_ .:/æøåÆØÅ-]+$/);
});
