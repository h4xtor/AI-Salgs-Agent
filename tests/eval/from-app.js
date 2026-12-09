/* Tynd adapter: appens genkendelsesresultat (ident fra www/app.js + www/ocr.js, se docs/schemas/identification.schema.json)
 * → én resultatrække i Codex' benchmark-format (tests/eval/README.md, PR #4).
 *
 * Regler (aftalt i PR #5):
 *  - Kald adapteren på pipelinens RÅ output, før brugeren har rettet noget. Brugerrettede felter er ikke modelmåling.
 *  - Felter uden sikker observation bliver null (abstention). Den globale confidence kopieres IKKE ud på felterne.
 *  - ocr = null (tekstlæseren kørte ikke) udelader ocr_by_image. Kørte den og fandt intet, bliver teksten "".
 *  - ocr-billedindex mappes til manifestets stabile billed-ID via imageIds.
 */
'use strict';

const blankToNull = (v) => { const t = String(v == null ? '' : v).trim(); return t ? t : null; };

function sizeFrom(ident) {
  if (ident.details) return ident.fieldSource?.size === 'label' ? blankToNull(ident.details.size) : null;
  const hit = (ident.data || []).map(String).find((f) => /^Størrelse:\s*/i.test(f));
  return hit ? blankToNull(hit.replace(/^Størrelse:\s*/i, '')) : null;
}

/**
 * @param {object} ident   appens ident (rå, før brugerrettelser)
 * @param {object} meta    { case_id, imageIds: [manifest-billed-ID pr. index], latency_ms, cost_usd, attempts, status }
 */
function toEvalRow(ident, meta) {
  const row = {
    case_id: meta.case_id,
    status: meta.status || 'ok',
    latency_ms: meta.latency_ms == null ? null : meta.latency_ms,
    cost_usd: meta.cost_usd == null ? null : meta.cost_usd,
    attempts: meta.attempts || 1,
  };
  if (row.status !== 'ok' || !ident) return row;
  const src = ident.fieldSource || {};
  const fc = ident.fieldConfidence || {};
  const brand = ['none', 'user'].includes(src.brand) ? null : blankToNull(ident.maerke);
  const model = src.model === 'user' ? null : blankToNull(ident.model);
  const confidence = {};
  if (brand && Number.isFinite(fc.brand)) confidence.brand = fc.brand;
  if (model && Number.isFinite(fc.model)) confidence.model_code = fc.model;
  row.identification = {
    brand,
    model_code: model,
    size: sizeFrom(ident),
    // Ingen kalibreret confidence pr. felt uden eksplicit fieldConfidence. Kilde (label/label-approx/label-only/ai) eksporteres altid.
    confidence,
    source: { brand: src.brand || (brand ? 'ai' : 'none'), model_code: src.model || (model ? 'ai' : 'none') },
    needs_user_check: !!(ident.modelUnverified || ident.detailConflicts?.length || (ident.suggestedSize && !ident.details?.size)),
  };
  const cands = [model, blankToNull(ident.modelCorrectedFrom)].filter(Boolean);
  row.model_candidates = model ? [...new Set(cands)].slice(0, 3) : [];
  if (ident.ocr) {
    const ids = meta.imageIds || [];
    const n = Math.max(ids.length, ident.ocr.imageCount || 0);
    row.ocr_by_image = {};
    for (let i = 0; i < n; i++) row.ocr_by_image[ids[i] || String(i)] = (ident.ocr.byImage && ident.ocr.byImage[i]) || '';
  }
  return row;
}

module.exports = { toEvalRow };
