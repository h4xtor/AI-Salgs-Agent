const assert = require('node:assert/strict');
const { test } = require('node:test');
const fixture = require('./synthetic.json');
const { fingerprint, score } = require('./score');

function inputs() {
  const manifest = structuredClone(fixture.manifest);
  const run = structuredClone(fixture.run);
  run.manifest_sha256 = fingerprint(manifest);
  return { manifest, run };
}

test('golden vision/OCR metrics count bad claims, unknowns and failures', () => {
  const { manifest, run } = inputs();
  const report = score(manifest, run);
  assert.equal(report.kind, 'synthetic');
  assert.equal(report.cases, 4);
  assert.deepEqual(report.status, { ok: 3, timeout: 1, crash: 0, error: 0 });
  assert.equal(report.failure_rate, 0.25);
  assert.deepEqual(report.fields.model_code.counts, {
    known: 3, unknown: 1, failures: 1, exact: 1, wrong: 1, unknown_claim: 1, abstained_known: 0, abstained_unknown: 0,
  });
  assert.equal(report.fields.model_code.exact_match_rate, 1 / 3);
  assert.equal(report.fields.model_code.claim_error_rate, 2 / 3);
  assert.equal(report.fields.brand.abstention_on_unknown_rate, 1);
  assert.equal(report.fields.brand.brier, 0.0625);
  assert.deepEqual(report.top3_model, { matches: 2, known_cases: 3, rate: 2 / 3 });
  assert.deepEqual(report.ocr, { edits: 4, reference_characters: 10, missing_images: 1, labelled_images: 4, cer: 0.4 });
  assert.deepEqual(report.latency_ms, { samples: 4, p50: 20, p95: 100 });
  assert.deepEqual(report.cost_usd, { samples: 3, mean: null, observed_total: 0.003 });
  assert.equal(report.retries, 2);
});

test('rejects mismatched manifests, duplicate, omitted and extra cases', () => {
  const { manifest, run } = inputs();
  assert.throws(() => score({ ...manifest, dataset_id: 'other' }, run), /fingerprint/);
  assert.throws(() => score(manifest, { ...run, results: run.results.slice(1) }), /missing case/);
  assert.throws(() => score(manifest, { ...run, results: [...run.results, run.results[0]] }), /duplicate case/);
  assert.throws(() => score(manifest, { ...run, results: [...run.results, { ...run.results[0], case_id: 'dev' }] }), /unexpected case/);
});

test('rejects split overlap and false measurement labels', () => {
  const { manifest, run } = inputs();
  assert.throws(() => score(manifest, { ...run, kind: 'measured' }), /dataset kind/);
  manifest.cases.at(-1).images[0].sha256 = manifest.cases[0].images[0].sha256;
  run.manifest_sha256 = fingerprint(manifest);
  assert.throws(() => score(manifest, run), /image reused/);
});

test('rejects unknown evidence images, unbounded confidence and failed case predictions', () => {
  const { manifest, run } = inputs();
  run.results[0].ocr_by_image.alien = 'x';
  assert.throws(() => score(manifest, run), /unexpected image/);
  delete run.results[0].ocr_by_image.alien;
  run.results[0].identification.confidence.brand = 1.1;
  assert.throws(() => score(manifest, run), /confidence/);
  run.results[0].identification.confidence.brand = 0.75;
  run.results[3].identification = run.results[0].identification;
  assert.throws(() => score(manifest, run), /failed case/);
});

test('rejects related photos in different splits and separate guesses after abstention', () => {
  const { manifest, run } = inputs();
  manifest.cases.at(-1).group_id = manifest.cases[0].group_id;
  run.manifest_sha256 = fingerprint(manifest);
  assert.throws(() => score(manifest, run), /group spans splits/);
  manifest.cases.at(-1).group_id = 'dev';
  run.manifest_sha256 = fingerprint(manifest);
  run.results[0].identification.model_code = null;
  delete run.results[0].identification.confidence.model_code;
  assert.throws(() => score(manifest, run), /model_candidates/);
});

test('scores OCR for each photo with Unicode normalization and real edit errors', () => {
  const { manifest, run } = inputs();
  manifest.cases[0].images.push({ id: 'care-label', sha256: '9'.repeat(64), ocr: 'ÅÆ-10' });
  run.results[0].ocr_by_image['care-label'] = 'A\u030aÆ-11X';
  run.manifest_sha256 = fingerprint(manifest);
  assert.deepEqual(score(manifest, run).ocr, {
    edits: 6, reference_characters: 15, missing_images: 1, labelled_images: 5, cer: 0.4,
  });
});
