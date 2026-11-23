'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const testsDir = path.join(root, 'tests');

// A test file is anything named *-unit.js, *.test.js or *e2e.js. Helpers,
// fixtures and JSON data are not tests and must not be required to run.
const isTestFile = (name) => /(unit\.js|\.test\.js|e2e\.js)$/.test(name);

function collect(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...collect(full));
    else if (isTestFile(entry.name)) found.push(full);
  }
  return found;
}

const testFiles = collect(testsDir)
  .map((full) => 'tests/' + path.relative(testsDir, full).split(path.sep).join('/'))
  .sort();
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const wired = (pkg.scripts['test:unit'] || '') + ' ' + (pkg.scripts['test:e2e'] || '');

test('the test walker finds the known suite (guards against an empty scan)', () => {
  assert.ok(testFiles.length >= 8, `expected several test files, found ${testFiles.length}`);
  assert.ok(testFiles.includes('tests/lokal-flow/unit.js'));
  assert.ok(testFiles.includes('tests/eval/score.test.js'));
});

test('every test file is wired into npm test so coverage cannot silently drop', () => {
  const orphans = testFiles.filter((file) => !wired.includes(file));
  assert.deepEqual(orphans, [], 'These test files are not run by npm test (test:unit/test:e2e): ' + orphans.join(', '));
});
