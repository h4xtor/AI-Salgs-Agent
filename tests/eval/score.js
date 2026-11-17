const { createHash } = require('node:crypto');
const fs = require('node:fs');

const fields = ['brand', 'model_code', 'size'];
const statuses = ['ok', 'timeout', 'crash', 'error'];
const splits = ['dev', 'holdout'];
const kinds = ['synthetic', 'measured'];
const own = (obj, key) => Object.hasOwn(obj, key);
const fingerprint = (manifest) => createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
const text = (value) => typeof value === 'string' && value.trim() !== '';
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const hash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const normal = (value) => value.normalize('NFC').trim().replace(/\s+/gu, ' ');
const ratio = (numerator, denominator) => denominator ? numerator / denominator : null;

function requireValue(valid, message) {
  if (!valid) throw new Error(message);
}

function validateManifest(manifest, split) {
  requireValue(manifest?.version === 1 && text(manifest.dataset_id)
    && kinds.includes(manifest.kind) && Array.isArray(manifest.cases), 'invalid manifest');
  const ids = new Set();
  const assets = new Set();
  const groups = new Map();
  const selected = new Map();
  for (const item of manifest.cases) {
    requireValue(text(item?.id) && text(item.group_id) && splits.includes(item.split) && text(item.category)
      && object(item.labels) && Array.isArray(item.images) && item.images.length, 'invalid manifest case');
    requireValue(!ids.has(item.id), 'duplicate manifest case: ' + item.id);
    ids.add(item.id);
    requireValue(!groups.has(item.group_id) || groups.get(item.group_id) === item.split, 'group spans splits');
    groups.set(item.group_id, item.split);
    for (const [field, value] of Object.entries(item.labels)) {
      requireValue(fields.includes(field) && (value === null || text(value)), 'invalid label: ' + field);
    }
    const imageIds = new Set();
    for (const image of item.images) {
      requireValue(text(image?.id) && hash(image.sha256)
        && (!own(image, 'ocr') || typeof image.ocr === 'string'), 'invalid manifest image');
      requireValue(!imageIds.has(image.id), 'duplicate manifest image ID');
      requireValue(!assets.has(image.sha256), 'image reused across manifest');
      imageIds.add(image.id);
      assets.add(image.sha256);
    }
    if (item.split === split) selected.set(item.id, item);
  }
  requireValue(selected.size > 0, 'empty split');
  return selected;
}

function validateResult(result, item) {
  requireValue(statuses.includes(result.status) && Number.isSafeInteger(result.attempts) && result.attempts >= 1,
    'invalid run status or attempts: ' + item.id);
  for (const key of ['latency_ms', 'cost_usd']) {
    const value = result[key];
    requireValue(value === null || (Number.isFinite(value) && value >= 0), 'invalid ' + key);
  }
  if (result.status !== 'ok') {
    requireValue(['identification', 'model_candidates', 'ocr_by_image'].every((key) => !own(result, key)),
      'failed case contains predictions: ' + item.id);
    return;
  }

  const { identification, model_candidates, ocr_by_image } = result;
  requireValue(object(identification) && object(identification.confidence), 'invalid identification');
  for (const field of fields) {
    const value = identification[field];
    const confidence = identification.confidence[field];
    requireValue(value === null || text(value), 'invalid prediction: ' + field);
    requireValue(value === null ? confidence === undefined || confidence === null
      : Number.isFinite(confidence) && confidence >= 0 && confidence <= 1, 'invalid confidence: ' + field);
  }
  requireValue(Array.isArray(model_candidates) && model_candidates.length <= 3 && model_candidates.every(text),
    'invalid model_candidates');
  const candidates = model_candidates.map(normal);
  requireValue(new Set(candidates).size === candidates.length
    && (identification.model_code === null ? candidates.length === 0 : candidates[0] === normal(identification.model_code)),
  'model_candidates must be distinct and start with the primary claim');
  requireValue(object(ocr_by_image), 'invalid ocr_by_image');
  for (const [id, value] of Object.entries(ocr_by_image)) {
    requireValue(item.images.some((image) => image.id === id), 'unexpected image: ' + id);
    requireValue(typeof value === 'string', 'invalid OCR text');
  }
}

function editDistance(reference, prediction) {
  let previous = Array.from({ length: prediction.length + 1 }, (_, index) => index);
  for (let row = 0; row < reference.length; row++) {
    const current = [row + 1];
    for (let col = 0; col < prediction.length; col++) {
      current.push(Math.min(current[col] + 1, previous[col + 1] + 1,
        previous[col] + Number(reference[row] !== prediction[col])));
    }
    previous = current;
  }
  return previous.at(-1);
}

function fieldMetrics(field, records) {
  const counts = { known: 0, unknown: 0, failures: 0, exact: 0, wrong: 0,
    unknown_claim: 0, abstained_known: 0, abstained_unknown: 0 };
  const bins = Array.from({ length: 10 }, () => ({ count: 0, correct: 0, confidence: 0 }));
  let squares = 0;
  for (const { item, result } of records) {
    if (!own(item.labels, field)) continue;
    const reference = item.labels[field];
    counts[reference === null ? 'unknown' : 'known']++;
    if (result.status !== 'ok') {
      counts.failures++;
      continue;
    }
    const value = result.identification[field];
    if (value === null) {
      counts[reference === null ? 'abstained_unknown' : 'abstained_known']++;
      continue;
    }
    const correct = reference !== null && normal(reference) === normal(value);
    counts[correct ? 'exact' : reference === null ? 'unknown_claim' : 'wrong']++;
    const confidence = result.identification.confidence[field];
    const bin = bins[Math.min(9, Math.floor(confidence * 10))];
    bin.count++;
    bin.confidence += confidence;
    bin.correct += Number(correct);
    squares += (confidence - Number(correct)) ** 2;
  }
  const claims = counts.exact + counts.wrong + counts.unknown_claim;
  return {
    counts,
    exact_match_rate: ratio(counts.exact, counts.known),
    claim_error_rate: ratio(counts.wrong + counts.unknown_claim, claims),
    coverage: ratio(claims, counts.known + counts.unknown),
    abstention_on_unknown_rate: ratio(counts.abstained_unknown, counts.unknown),
    brier: ratio(squares, claims),
    ece_10_bins: ratio(bins.reduce((sum, bin) => sum + Math.abs(bin.correct - bin.confidence), 0), claims),
  };
}

function score(manifest, run) {
  requireValue(run?.version === 1 && splits.includes(run.split) && text(run.provider)
    && text(run.model_version) && text(run.config_id) && Array.isArray(run.results), 'invalid run');
  requireValue(run.kind === manifest?.kind, 'dataset kind differs from run');
  requireValue(run.manifest_sha256 === fingerprint(manifest), 'manifest fingerprint mismatch');
  const selected = validateManifest(manifest, run.split);
  const seen = new Set();
  const status = Object.fromEntries(statuses.map((name) => [name, 0]));
  const ocr = { edits: 0, reference_characters: 0, missing_images: 0, labelled_images: 0 };
  const top3 = { matches: 0, known_cases: 0 };
  const records = [];
  const latency = [];
  let cost = 0;
  let costSamples = 0;
  let retries = 0;

  for (const result of run.results) {
    const item = selected.get(result?.case_id);
    requireValue(item, 'unexpected case: ' + result?.case_id);
    requireValue(!seen.has(item.id), 'duplicate case: ' + item.id);
    seen.add(item.id);
    validateResult(result, item);
    records.push({ item, result });
    status[result.status]++;
    retries += result.attempts - 1;
    if (result.latency_ms !== null) latency.push(result.latency_ms);
    if (result.cost_usd !== null) {
      cost += result.cost_usd;
      costSamples++;
    }
    if (text(item.labels.model_code)) {
      top3.known_cases++;
      if (result.model_candidates?.some((candidate) => normal(candidate) === normal(item.labels.model_code))) top3.matches++;
    }
    for (const image of item.images) {
      if (!own(image, 'ocr')) continue;
      const observed = own(result.ocr_by_image ?? {}, image.id);
      const reference = Array.from(normal(image.ocr));
      const actual = Array.from(normal(observed ? result.ocr_by_image[image.id] : ''));
      ocr.edits += editDistance(reference, actual);
      ocr.reference_characters += reference.length;
      ocr.missing_images += Number(!observed);
      ocr.labelled_images++;
    }
  }
  requireValue(seen.size === selected.size, 'missing case in run');
  latency.sort((a, b) => a - b);
  const percentile = (p) => latency[Math.ceil(p * latency.length) - 1] ?? null;
  return {
    version: 1,
    dataset_id: manifest.dataset_id,
    manifest_sha256: run.manifest_sha256,
    kind: run.kind,
    split: run.split,
    provider: run.provider,
    model_version: run.model_version,
    config_id: run.config_id,
    cases: records.length,
    status,
    failure_rate: ratio(records.length - status.ok, records.length),
    fields: Object.fromEntries(fields.map((field) => [field, fieldMetrics(field, records)])),
    top3_model: { ...top3, rate: ratio(top3.matches, top3.known_cases) },
    ocr: { ...ocr, cer: ratio(ocr.edits, ocr.reference_characters) },
    latency_ms: { samples: latency.length, p50: percentile(0.5), p95: percentile(0.95) },
    cost_usd: { samples: costSamples, mean: costSamples === records.length ? cost / records.length : null, observed_total: costSamples ? cost : null },
    retries,
  };
}

if (require.main === module) {
  try {
    const [manifestPath, runPath, extra] = process.argv.slice(2);
    const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    let report;
    if (manifestPath === '--synthetic' && !runPath) {
      const { manifest, run } = require('./synthetic.json');
      report = score(manifest, { ...run, manifest_sha256: fingerprint(manifest) });
    } else if (manifestPath === '--fingerprint' && runPath && !extra) {
      process.stdout.write(fingerprint(read(runPath)) + '\n');
    } else if (manifestPath && runPath && !extra) {
      report = score(read(manifestPath), read(runPath));
    } else {
      throw new Error('Usage: node tests/eval/score.js <manifest.json> <run.json> | --synthetic | --fingerprint <manifest.json>');
    }
    if (report) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { fingerprint, score };
