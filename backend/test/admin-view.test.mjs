import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { adminCsp, renderAdminLogin, renderAdminOverview } from '../admin-view.mjs';

const metrics = {
  uploads: 12_345,
  complete_uploads: 18,
  jobs: { queued: 0, running: 2, succeeded: 6, failed: 1 },
};

test('login is a Danish document that starts authentication by POST', () => {
  const html = renderAdminLogin();
  assert.match(html, /<html lang="da">/);
  assert.match(html, /<form method="post" action="\/admin\/login">/);
  assert.match(html, /<button\b[^>]*>Log ind<\/button>/);
});

test('overview ties each stored count to its label and provides POST logout', () => {
  const html = renderAdminOverview(metrics);
  for (const [label, value] of [
    ['Uploads i alt', '12.345'],
    ['Fuldførte uploads', '18'],
    ['I kø', '0'],
    ['I gang', '2'],
    ['Gennemført', '6'],
    ['Fejlet', '1'],
  ]) {
    assert.ok(html.includes(`<dt>${label}</dt><dd>${value}</dd>`), label);
  }
  assert.match(html, /<form method="post" action="\/admin\/logout">/);
  assert.match(html, /<button\b[^>]*>Log ud<\/button>/);
});

test('invalid metrics render as unknown without coercing or exposing values', () => {
  const hostile = '<img src=x onerror=alert(1)>';
  const html = renderAdminOverview({
    uploads: hostile,
    complete_uploads: { toString() { throw new Error('Values must not be coerced'); } },
    jobs: { queued: -1, running: Infinity, succeeded: 0.25, failed: Number.MAX_SAFE_INTEGER + 1 },
    private: 'internal-id',
  });
  assert.doesNotMatch(html, /<img|internal-id/);
  assert.equal((html.match(/<dd>—<\/dd>/g) ?? []).length, 6);
  assert.equal((renderAdminOverview().match(/<dd>—<\/dd>/g) ?? []).length, 6);
});

test('the CSP authorizes exactly the style shipped by both script-free views', () => {
  for (const html of [renderAdminLogin(), renderAdminOverview(metrics)]) {
    const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)];
    assert.equal(styles.length, 1);
    const hash = createHash('sha256').update(styles[0][1]).digest('base64');
    assert.ok(adminCsp.split('; ').includes(`style-src 'sha256-${hash}'`));
    assert.doesNotMatch(html, /<script|\bstyle=/i);
  }
  assert.ok(adminCsp.includes("default-src 'none'"));
  assert.ok(adminCsp.includes("frame-ancestors 'none'"));
});
