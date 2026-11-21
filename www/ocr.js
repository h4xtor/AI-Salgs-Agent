/* Tekstlæser (OCR) og krydstjek.
 *
 * Idé: AI-modellen ser billedet og gætter varen. En separat tekstlæser (Google ML Kit, offline på telefonen)
 * læser al tekst på billederne. Et modelnummer tæller først som "bekræftet", når det faktisk står i den læste tekst.
 * Står det der ikke, sletter vi det IKKE (tekstlæseren kan overse små mærkater), men robotten stopper og spørger.
 */
(function (root) {
  'use strict';

  // Tegn som tekstlæsere og AI ofte forveksler. Sammenlign på "klasse", ikke på tegn.
  const CONFUSE = { O: '0', Q: '0', D: '0', I: '1', L: '1', '|': '1', S: '5', B: '8', Z: '2', G: '6' };
  const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const canon = (s) => norm(s).replace(/[OQDILSBZG]/g, (c) => CONFUSE[c]);

  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  // Hvor mange fejl tillades, før et modelnummer ikke længere tæller som "det samme".
  const allowed = (len) => (len <= 4 ? 0 : len <= 9 ? 1 : 2);

  // Hele koden skal stå som et selvstændigt stykke på linjen: "AT-FS750/4" må ikke tælle som fundet i "AT-FS750/48",
  // og "A1" ikke i "XA123456". Grænser = start/slut af linjen eller et tegn, der hverken er bogstav eller tal.
  function boundedText(code, raw, strict, wholeCode) {
    const key = strict ? norm : canon;
    const normalized = key(code);
    if (!normalized) return '';
    const chars = [], indexes = [];
    const text = String(raw);
    const alpha = (value) => /[A-Za-z0-9]/.test(value || '');
    const partOfCode = (separator, neighbour) => wholeCode && /[-/._+]/.test(separator || '') && alpha(neighbour);
    for (let i = 0; i < text.length; i++) {
      if (!alpha(text[i])) continue;
      chars.push(key(text[i])); indexes.push(i);
    }
    const flat = chars.join('');
    for (let at = flat.indexOf(normalized); at >= 0; at = flat.indexOf(normalized, at + 1)) {
      const start = indexes[at], end = indexes[at + normalized.length - 1];
      if (!alpha(text[start - 1]) && !partOfCode(text[start - 1], text[start - 2]) &&
          !alpha(text[end + 1]) && !partOfCode(text[end + 1], text[end + 2])) return text.slice(start, end + 1);
    }
    return '';
  }

  function exactBounded(code, raw, strict, wholeCode = false) {
    return Boolean(boundedText(code, raw, strict, wholeCode));
  }

  /** Find et modelnummer i tekstlinjerne. Returnerer { status: 'exact'|'confusable'|'close'|'none', match } */
  function findCode(code, lines, labels = modelLabels(lines)) {
    const c = canon(code);
    if (c.length < 2) return { status: 'none', match: '' };
    if (labels.length) return compareModelLabels(code, labels);
    let best = { status: 'none', match: '', d: 99 };
    for (const ln of lines || []) {
      const raw = publicText(ln);
      const lc = canon(raw);
      if (!lc) continue;
      const written = boundedText(code, raw, true, true);
      if (written && modelKey(written) === modelKey(code)) return { status: 'exact', match: written };
      const similar = written || boundedText(code, raw, false, true);
      if (similar) {
        // Kun ens, hvis man ser bort fra O/0, I/1, S/5 osv. Hvilken er rigtig, kan hverken AI eller tekstlæser afgøre sikkert.
        if (best.d > 0) best = { status: 'confusable', match: similar, d: 0 };
        continue;
      }
      const max = allowed(c.length);
      if (!max) continue;
      // Glid et vindue hen over linjen (tegn uden mellemrum) og find den tætteste stump.
      const tokens = raw.split(/\s+/).filter(Boolean);
      for (let a = 0; a < tokens.length; a++) {
        let joined = '';
        for (let b = a; b < Math.min(tokens.length, a + 4); b++) {
          joined += (b > a ? ' ' : '') + tokens[b];
          const jc = canon(joined);
          if (Math.abs(jc.length - c.length) > max) { if (jc.length > c.length + max) break; continue; }
          const d = lev(jc, c, max);
          if (d <= max && d < best.d && best.status !== 'confusable') best = { status: 'close', match: joined.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ''), d };
        }
      }
    }
    return { status: best.status, match: best.match };
  }

  const lineText = (line) => String(line?.text ?? line ?? '').trim();
  const PRIVATE_LABEL = /(?:^|\s)(?:(?:s\s*\/\s*n|serial(?:\s*(?:no|nr|number)\.?)?|serienummer|serie-nr\.?|imei|mac\s*(?:address|adresse))(?=\s*[:#]|\s+\S)|mac(?=\s*[:#]))/i;
  function publicText(line) {
    const text = lineText(line);
    const suffix = text.search(PRIVATE_LABEL);
    return suffix < 0 ? text : text.slice(0, suffix).trimEnd();
  }

  const modelKey = (value) => value.toUpperCase().replace(/[‐‑‒–—−]/g, '-').replace(/\s+/g, '');
  const sameValue = (field, value) => {
    if (field === 'brand') return value.toLowerCase().replace(/\s+/g, ' ');
    if (field === 'size') return cleanSize(value).toUpperCase().replace(/\s+/g, ' ');
    if (field === 'material' || field === 'fit') return value.toLowerCase().replace(/\s+/g, ' ');
    return modelKey(value).replace(/,/g, '.');
  };

  const MODEL_LABEL = /(?:^|\s)(?:(model(?:\s*(?:no|nr|number|nummer|code|kode)\.?)?|m\/n|mod\.|type(?:\s*(?:no|nr|number|nummer)\.?)?|typ|e-?nr\.?)|art\.?\s*(?:no|nr)\.?|p\/n|part\s*(?:no|number)\.?|ref\.?)(?:\s*([:#])\s*|\s+|$)(.*)$/i;
  const MODEL_TOKEN = /^[A-Z0-9]+(?:(?:[+._]|\s*[/‐‑‒–—−-]\s*)[A-Z0-9]+)*\+?(?=$|[\s.,()[\]])/i;
  const LOOKS_CODE = (s) => /\d/.test(s) && !/^\d{1,3}$/.test(s) && !/^(19|20)\d\d$/.test(s);
  const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
  const QUANTITY = String.raw`${NUMBER}(?:\s*[-‐‑‒–—−]\s*${NUMBER})?\s*`;
  const measure = (units) => new RegExp(`^${QUANTITY}(?:${units})$`, 'i');
  const DIGITAL = 'MB|GB|TB|MiB|GiB|TiB';
  const VOLTAGE = 'm?V|kV|volt';
  const SPEED = 'min[-−]1|min⁻¹|rpm|o/min';
  const MOTOR_RATING = new RegExp(`^(${QUANTITY}(?:${VOLTAGE}))(?:\\s*[⎓~])?\\s+(${QUANTITY}(?:${SPEED}))$`, 'i');

  // Størrelsesmønstre: tøj og sko (EU, UK, US multi-system)
  const SHOE_SYSTEMS = /(?:(?:EU|EUR|UK|US|CM)\s*[:#]?\s*\d{1,2}(?:[.,]\d+)?\s*[/| ]*\s*){2,}/i;
  const SIZE_SINGLE = /^(?:(?:EU|EUR|UK|US)\s*)?(?:\d{1,3}(?:[.,]\d+)?(?:\s*(?:EU|EUR|UK|US|cm|mm))?|(?:X{0,4}[SL]|M|[2-5]X[SL])(?:\s*\/\s*(?:X{0,4}[SL]|M|[2-5]X[SL]))?|W\s*\d{2}\s*\/?\s*L\s*\d{2})$/i;
  const SIZE = new RegExp(`^(?:${SIZE_SINGLE.source.slice(1, -1)}|${SHOE_SYSTEMS.source})$`, 'i');

  // Renser confusable tegn i størrelser (fx EU 4O -> EU 40, US 9.S -> US 9.5, EU 4I -> EU 41)
  function cleanSize(raw) {
    let s = String(raw || '').trim();
    // Hvis "EU 4O" eller "EUR 4O" hvor O er bogstav
    s = s.replace(/\b(EU|EUR)\s*([0-9])O\b/gi, '$1 $20');
    s = s.replace(/\b(EU|EUR)\s*O([0-9])\b/gi, '$1 0$2');
    s = s.replace(/\b(EU|EUR)\s*([0-9]{1,2})I\b/gi, '$1 $21');
    s = s.replace(/\b(US|UK)\s*([0-9]+)\.S\b/gi, '$1 $2.5');
    s = s.replace(/\b(US|UK)\s*([0-9]+)\.I\b/gi, '$1 $2.1');
    return s;
  }

  const MATERIAL_PATTERN = /^(?:100%\s*(?:bomuld|cotton|uld|wool|silke|silk|hør|linen|læder|leather|polyester|viskose|viscose|akryl|acrylic|kashmir|cashmere|elastan|elastane|spandex)|(?:\d{1,3}%\s*[\p{L}]+(?:\s*[,/]\s*\d{1,3}%\s*[\p{L}]+)+)|(?:ægte\s+)?læder|genuine\s+leather|ruskind|suede|100%\s*bomuld|100%\s*uld|polyester|bomuld|cotton|uld|wool)$/iu;
  const FIT_PATTERN = /^(?:slim(?:\s*fit)?|regular(?:\s*fit)?|relaxed(?:\s*fit)?|oversized?|loose(?:\s*fit)?|skinny(?:\s*fit)?|straight(?:\s*fit)?|tapered)$/i;
  const DIM_PATTERN = /^\d{1,4}(?:[.,]\d+)?\s*(?:x|×)\s*\d{1,4}(?:[.,]\d+)?(?:\s*(?:x|×)\s*\d{1,4}(?:[.,]\d+)?)?\s*(?:cm|mm|m)?$/i;

  const FACT_RULES = {
    brand: [/^(?:brand(?:\s+name)?|m[æa]rke|fabrikat)(?:\s*[:#]\s*|$)(.*)$/i, /^(?=.{1,60}$)(?=.*\p{L})[\p{L}\p{N} &.'’+‐‑–-]+$/u],
    size: [/^(?:size|størrelse|str\.?)(?:\s*[:#]\s*|\s+|$)(.*)$/i, SIZE],
    material: [/^(?:material(?:e)?|composition|sammensætning|stof)(?:\s*[:#]\s*|\s+|$)(.*)$/i, MATERIAL_PATTERN],
    fit: [/^(?:fit|pasform)(?:\s*[:#]\s*|\s+|$)(.*)$/i, FIT_PATTERN],
    dimensions: [/^(?:mål|dimensions?)(?:\s*[:#]\s*|\s+|$)(.*)$/i, DIM_PATTERN],
    capacity: [/^(?:(?:battery\s+)?capacity|(?:batteri)?kapacitet)(?:\s*[:#]\s*|\s+|$)(.*)$/i, measure(`m?Ah|m?Wh|m?l|kg|g|${DIGITAL}`)],
    storage: [/^(?:storage(?:\s+capacity)?|lager(?:plads|kapacitet)?|SSD|HDD)(?:\s*[:#]\s*|\s+|$)(.*)$/i, measure(DIGITAL)],
    ram: [/^(?:RAM|arbejdshukommelse)(?:\s*[:#]\s*|\s+|$)(.*)$/i, measure(DIGITAL)],
    power: [/^(?:(?:rated\s+)?power|effekt|wattage)(?:\s*[:#]\s*|\s+|$)(.*)$/i, measure('m?W|kW')],
    voltage: [/^(?:(?:rated\s+|input\s+)?voltage|sp[æa]nding)(?:\s*[:#]\s*|\s+|$)(.*)$/i, measure(VOLTAGE)],
    speed: [/^(?:no[- ]load\s+speed|omdrejningstal)(?:\s*[:#]\s*|\s+|$)(.*)$/i, measure(SPEED)],
  };
  const MODEL_UNIT = measure(`m?V|volt|m?W|kW|m?Ah|m?Wh|Hz|kHz|MHz|GHz|${DIGITAL}`);

  function* labelLines(lines) {
    for (let i = 0; i < lines.length; i++) {
      const parts = publicText(lines[i]).split(/\s*[|;]\s*/);
      const sameImage = i + 1 < lines.length && lines[i]?.img === lines[i + 1]?.img;
      for (const [part, text] of parts.entries()) {
        const next = sameImage && part === parts.length - 1 ? publicText(lines[i + 1]) : '';
        yield { text, next, index: i };
      }
    }
  }

  function modelText(raw) {
    const first = raw.match(MODEL_TOKEN)?.[0];
    if (!first) return '';
    if (LOOKS_CODE(first)) return MODEL_UNIT.test(first) ? '' : first;
    if (!/^[A-Z]{2,12}$/.test(first)) return '';
    const rest = raw.slice(first.length).trimStart();
    const second = rest.match(MODEL_TOKEN)?.[0];
    if (!second || !/\d/.test(second) || MODEL_UNIT.test(second) || MODEL_UNIT.test(rest)) return '';
    return raw.slice(0, raw.length - rest.length + second.length);
  }

  function modelLabels(lines) {
    const found = [];
    for (const { text, next, index } of labelLines(lines || [])) {
      const match = text.match(MODEL_LABEL);
      if (!match || (match.index && !match[2])) continue;
      const inline = match[3];
      const value = modelText(inline || next);
      if (value) found.push({ value, primary: !!match[1], index, valueIndex: inline ? index : index + 1 });
    }
    const primary = found.filter((l) => l.primary);
    return primary.length ? primary : found;
  }

  function modelFromLabels(lines) {
    return modelLabels(lines)[0]?.value || '';
  }

  function compareModelLabels(code, labels) {
    const key = modelKey(String(code));
    const canonicalModel = (value) => modelKey(value).replace(/[OQDILSBZG]/g, (c) => CONFUSE[c]);
    const c = canonicalModel(String(code));
    const max = allowed(norm(code).length);
    let best = { status: 'none', match: '', d: max + 1 };
    for (const { value } of labels) {
      if (modelKey(value) === key) return { status: 'exact', match: value };
      const label = canonicalModel(value);
      const d = lev(label, c, max);
      if (d < best.d) best = { status: d ? 'close' : 'confusable', match: value, d };
    }
    return { status: best.status, match: best.match };
  }

  function factLabels(lines) {
    const found = [];
    const fields = Object.entries(FACT_RULES);
    for (const { text, next, index } of labelLines(lines || [])) {
      const rating = text.match(MOTOR_RATING);
      if (rating) {
        found.push({ field: 'voltage', value: rating[1], index, valueIndex: index });
        found.push({ field: 'speed', value: rating[2], index, valueIndex: index });
        continue;
      }
      for (const [field, [label, format]] of fields) {
        const match = text.match(label);
        if (!match) continue;
        const inline = match[1];
        let value = inline || next;
        if (field === 'size') value = cleanSize(value);
        if (!inline && field === 'brand' && (MODEL_LABEL.test(next) || fields.some(([, [rule]]) => rule.test(next)))) break;
        if (format.test(value)) found.push({ field, value, index, valueIndex: inline ? index : index + 1 });
        break;
      }
    }
    return found;
  }

  function labelFacts(lines) {
    const grouped = new Map();
    for (const { field, value } of factLabels(lines)) {
      if (!grouped.has(field)) grouped.set(field, new Map());
      const distinct = grouped.get(field);
      const key = sameValue(field, value);
      if (!distinct.has(key)) distinct.set(key, value);
    }
    const values = {}, conflicts = [];
    for (const field of Object.keys(FACT_RULES)) {
      const distinct = grouped.get(field);
      if (distinct?.size === 1) values[field] = distinct.values().next().value;
      if (distinct?.size > 1) conflicts.push(field);
    }
    return { values, conflicts };
  }

  function labelScore(lines) {
    const { values } = labelFacts(lines);
    const generic = new Set((lines || []).map(lineText).filter((t) => /\d/.test(t) && /[A-Za-z]/.test(t)).map(norm));
    return (modelLabels(lines).length ? 100 : 0) + Object.keys(values).length * 10 + Math.min(generic.size, 3);
  }

  function flatten(res) {
    const out = [];
    ((res && res.images) || []).forEach((im, idx) => {
      const rows = im.lines || [];
      const valueLines = new Set(factLabels(rows).map((label) => label.valueIndex));
      rows.forEach((l, i) => {
        const t = lineText(l);
        if (valueLines.has(i) || /[A-Za-z0-9ÆØÅæøå]{2}/.test(t)) out.push({ text: t, conf: Number(l.conf) || 0, img: idx, box: l.box || null });
      });
    });
    return out;
  }

  /** Kort tekst til AI-prompten: de vigtigste læste linjer, uden dubletter. */
  function evidence(lines, maxChars) {
    maxChars = maxChars || 1200;
    const seen = new Set();
    let s = '';
    // Linjer med tal og bogstaver (koder, størrelser) først, derefter resten.
    const sorted = lines.map(line => ({ ...line, text: publicText(line) })).sort((a, b) => (/\d/.test(b.text) && /[A-Za-z]/.test(b.text)) - (/\d/.test(a.text) && /[A-Za-z]/.test(a.text)));
    for (const l of sorted) {
      const k = norm(l.text);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      if (s.length + l.text.length + 1 > maxChars) break;
      s += l.text + '\n';
    }
    return s.trim();
  }

  /** Finder det område på et billede, hvor mærkaten med koder sidder (til et skarpt udsnit). */
  function labelRegion(res) {
    let best = null, bestScore = 0;
    ((res && res.images) || []).forEach((im, idx) => {
      if (!(im.w > 0 && im.h > 0)) return;
      const lines = im.lines || [];
      const models = modelLabels(lines);
      const facts = factLabels(lines);
      const labelIndices = new Set([...models, ...facts].flatMap(({ index, valueIndex }) => [index, valueIndex]));
      const codeLines = lines.filter((l, i) => {
        if (!Array.isArray(l.box) || l.box.length !== 4 || !l.box.every(Number.isFinite) || !(l.box[2] > 0 && l.box[3] > 0)) return false;
        return labelIndices.size ? labelIndices.has(i) : /\d/.test(l.text) && /[A-Za-z]/.test(l.text);
      });
      if (codeLines.length < (labelIndices.size ? 1 : 2)) return;
      const chars = codeLines.reduce((n, l) => n + lineText(l).length, 0);
      const score = labelIndices.size ? labelScore(lines) : 0;
      if (best && (bestScore > score || (bestScore === score && best.chars >= chars))) return;
      let x1 = Infinity, y1 = Infinity, x2 = 0, y2 = 0;
      codeLines.forEach((l) => { const [x, y, w, h] = l.box; x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x + w); y2 = Math.max(y2, y + h); });
      const padX = (x2 - x1) * 0.12 + 20, padY = (y2 - y1) * 0.12 + 20;
      const r = { img: idx, chars, x: Math.max(0, x1 - padX), y: Math.max(0, y1 - padY), w0: im.w, h0: im.h };
      r.w = Math.min(im.w, x2 + padX) - r.x; r.h = Math.min(im.h, y2 + padY) - r.y;
      // Kun nyttigt hvis udsnittet er en tydelig del af billedet (ellers ser AI'en det allerede).
      if (r.w > 0 && r.h > 0 && r.w * r.h < im.w * im.h * 0.6) {
        best = r;
        bestScore = score;
      }
    });
    return best;
  }

  function useModelText(ident, value) {
    const old = ident.model;
    const esc = old.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const swap = (t) => String(t || '').replace(new RegExp('(^|[^A-Za-z0-9])' + esc + '(?![A-Za-z0-9])', 'g'), (_, prefix) => prefix + value);
    ident.model = value;
    ident.product = swap(ident.product); ident.vare = swap(ident.vare);
    ident.searchQuery = swap(ident.searchQuery); ident.searchQueryDa = swap(ident.searchQueryDa);
  }

  /**
   * Krydstjek AI'ens svar mod den læste tekst. Ændrer ident og returnerer det.
   * ocr = { lines, engine, ms } eller null, hvis tekstlæseren ikke kunne køre.
   */
  function verify(ident, ocr) {
    ident.fieldSource = ident.fieldSource || {};
    if (!ocr) {
      ident.ocr = null;
      ident.modelUnverified = !!ident.model && !ident.modelOnLabel;
      ident.fieldSource.model = ident.model ? 'ai' : 'none';
      return ident;
    }
    const lines = ocr.lines || [];
    const byImage = {};
    lines.forEach((l) => { byImage[l.img] = (byImage[l.img] ? byImage[l.img] + '\n' : '') + l.text; });
    ident.ocr = { engine: ocr.engine || '', ms: ocr.ms || 0, lineCount: lines.length, text: evidence(lines, 600), byImage, imageCount: ocr.imageCount || 0 };
    const labels = modelLabels(lines);
    const distinct = new Set(labels.map(({ value }) => modelKey(value)));
    if (ident.model) {
      const r = findCode(ident.model, lines, labels);
      const privateCode = r.status !== 'exact' && lines.some(line => {
        const raw = lineText(line);
        const suffix = raw.search(PRIVATE_LABEL);
        return suffix >= 0 && exactBounded(ident.model, raw.slice(suffix), true);
      });
      if (privateCode) {
        ident.modelRejected = ident.model;
        useModelText(ident, labels[0]?.value || '');
        ident.labelModelText = ident.model;
        ident.fieldSource.model = distinct.size > 1 ? 'label-conflict' : ident.model ? 'label-only' : 'none';
        ident.modelUnverified = true;
      } else if (distinct.size > 1 || (labels.length && r.status === 'none')) {
        ident.labelModelText = labels.find(({ value }) => modelKey(value) !== modelKey(ident.model))?.value || labels[0]?.value;
        ident.fieldSource.model = 'label-conflict';
        ident.modelUnverified = true;
      } else if (r.status === 'exact') {
        if (r.match !== ident.model) useModelText(ident, r.match);
        ident.fieldSource.model = 'label';
        ident.modelUnverified = false;
      } else if (r.status === 'close' || r.status === 'confusable') {
        // Nær-match kan være en anden variant, selv når mærkatens stavemåde bevares.
        if (r.match && r.match !== ident.model) {
          ident.modelCorrectedFrom = ident.model;
          useModelText(ident, r.match);
        }
        ident.labelModelText = r.match;
        ident.fieldSource.model = 'label-approx'; ident.modelUnverified = true;
      } else {
        ident.fieldSource.model = 'ai'; ident.modelUnverified = true;
      }
    } else {
      const found = labels[0]?.value;
      if (found) {
        ident.model = found;
        // Kun tekstlæseren så koden; brugeren bekræfter eller retter.
        ident.fieldSource.model = distinct.size > 1 ? 'label-conflict' : 'label-only';
        ident.labelModelText = found;
        ident.modelUnverified = true;
        ident.modelFromOcr = true;
        if (!norm(ident.searchQuery).includes(norm(found))) ident.searchQuery = [ident.maerke, found].filter(Boolean).join(' ') || ident.searchQuery;
        if (!norm(ident.searchQueryDa).includes(norm(found))) ident.searchQueryDa = [ident.maerke, found].filter(Boolean).join(' ') || ident.searchQueryDa;
      } else {
        ident.fieldSource.model = 'none'; ident.modelUnverified = false;
      }
    }
    if (ident.maerke) ident.fieldSource.brand = lines.some(line => exactBounded(ident.maerke, publicText(line), true)) ? 'label' : 'ai';
    else ident.fieldSource.brand = 'none';
    return ident;
  }

  const api = { norm, canon, lev, exactBounded, findCode, modelFromLabels, flatten, evidence, labelFacts, labelScore, labelRegion, cleanSize, verify };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Ocr = api;
})(typeof window !== 'undefined' ? window : globalThis);
