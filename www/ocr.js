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
  function exactBounded(code, raw, strict) {
    const k = strict ? norm : canon;
    const c = k(code);
    const chars = [], starts = [], ends = [];
    const r = String(raw);
    for (let i = 0; i < r.length; i++) {
      if (!/[A-Za-z0-9]/.test(r[i])) continue;
      chars.push(k(r[i]));
      starts.push(i === 0 || !/[A-Za-z0-9]/.test(r[i - 1]));
      ends.push(i === r.length - 1 || !/[A-Za-z0-9]/.test(r[i + 1]));
    }
    const lc = chars.join('');
    for (let p = lc.indexOf(c); p >= 0; p = lc.indexOf(c, p + 1)) {
      if (starts[p] && ends[p + c.length - 1]) return true;
    }
    return false;
  }

  // Den rå tekst fra mærkaten, der svarer til koden (til at vise brugeren).
  function boundedSlice(code, raw) {
    const c = canon(code), r = String(raw);
    for (let a = 0; a < r.length; a++) {
      if (!/[A-Za-z0-9]/.test(r[a]) || (a > 0 && /[A-Za-z0-9]/.test(r[a - 1]))) continue;
      let got = '', b = a;
      for (; b < r.length && got.length < c.length; b++) if (/[A-Za-z0-9]/.test(r[b])) got += canon(r[b]);
      if (got === c && (b >= r.length || !/[A-Za-z0-9]/.test(r[b]))) return r.slice(a, b);
    }
    return code;
  }

  /** Find et modelnummer i tekstlinjerne. Returnerer { status: 'exact'|'close'|'none', match } */
  function findCode(code, lines) {
    const c = canon(code);
    if (c.length < 2) return { status: 'none', match: '' };
    let best = { status: 'none', match: '', d: 99 };
    for (const ln of lines || []) {
      const raw = String(ln.text || ln);
      const lc = canon(raw);
      if (!lc) continue;
      if (exactBounded(code, raw, true)) return { status: 'exact', match: code };
      if (exactBounded(code, raw, false)) {
        // Kun ens, hvis man ser bort fra O/0, I/1, S/5 osv. Hvilken er rigtig, kan hverken AI eller tekstlæser afgøre sikkert.
        const label = boundedSlice(code, raw);
        if (!best.d || best.status !== 'confusable') best = { status: 'confusable', match: label, d: 0 };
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

  // "Model: AT-FS750/48", "Model No. EY1DD2", "Type: WM14N2G0DN", "Mod. 12345", "Art.nr. 803.425.11", "P/N 123-456"
  const MODEL_LABEL = /\b(?:model(?:\s*(?:no|nr|number|nummer)\.?)?|mod\.|type(?:\s*(?:no|nr)\.?)?|typ|art\.?\s*(?:no|nr)\.?|p\/n|part\s*(?:no|number)\.?|ref\.?)\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-/.]{2,24})/i;
  const LOOKS_CODE = (s) => /\d/.test(s) && /[A-Za-z0-9]/.test(s) && !/^\d{1,3}$/.test(s) && !/^(19|20)\d\d$/.test(s);

  function modelFromLabels(lines) {
    for (const ln of lines || []) {
      const m = String(ln.text || ln).match(MODEL_LABEL);
      if (m && LOOKS_CODE(m[1])) return m[1].replace(/[.\-/]+$/, '');
    }
    return '';
  }

  function flatten(res) {
    const out = [];
    ((res && res.images) || []).forEach((im, idx) => (im.lines || []).forEach((l) => {
      const t = String(l.text || '').trim();
      if (t && /[A-Za-z0-9ÆØÅæøå]{2}/.test(t)) out.push({ text: t, conf: Number(l.conf) || 0, img: idx, box: l.box || null });
    }));
    return out;
  }

  /** Kort tekst til AI-prompten: de vigtigste læste linjer, uden dubletter. */
  function evidence(lines, maxChars) {
    maxChars = maxChars || 1200;
    const seen = new Set();
    let s = '';
    // Linjer med tal og bogstaver (koder, størrelser) først, derefter resten.
    const sorted = [...lines].sort((a, b) => (/\d/.test(b.text) && /[A-Za-z]/.test(b.text)) - (/\d/.test(a.text) && /[A-Za-z]/.test(a.text)));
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
    let best = null;
    ((res && res.images) || []).forEach((im, idx) => {
      const codeLines = (im.lines || []).filter((l) => l.box && /\d/.test(l.text) && /[A-Za-z]/.test(l.text));
      if (codeLines.length < 2 || !im.w || !im.h) return;
      const chars = codeLines.reduce((n, l) => n + String(l.text).length, 0);
      if (best && best.chars >= chars) return;
      let x1 = Infinity, y1 = Infinity, x2 = 0, y2 = 0;
      codeLines.forEach((l) => { const [x, y, w, h] = l.box; x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x + w); y2 = Math.max(y2, y + h); });
      const padX = (x2 - x1) * 0.12 + 20, padY = (y2 - y1) * 0.12 + 20;
      const r = { img: idx, chars, x: Math.max(0, x1 - padX), y: Math.max(0, y1 - padY), w0: im.w, h0: im.h };
      r.w = Math.min(im.w, x2 + padX) - r.x; r.h = Math.min(im.h, y2 + padY) - r.y;
      // Kun nyttigt hvis udsnittet er en tydelig del af billedet (ellers ser AI'en det allerede).
      if (r.w * r.h < im.w * im.h * 0.6) best = r;
    });
    return best;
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
    if (ident.model) {
      const r = findCode(ident.model, lines);
      if (r.status === 'exact') { ident.fieldSource.model = 'label'; ident.modelUnverified = false; }
      else if (r.status === 'close' || r.status === 'confusable') {
        // Mærkaten og AI'en er næsten enige. Vis mærkatens stavemåde, men lad brugeren bekræfte (kan være en anden variant).
        if (r.match && r.match !== ident.model) {
          const old = ident.model;
          ident.model = r.match;
          const esc = old.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
          const swap = (t) => String(t || '').replace(new RegExp(esc + '(?![A-Za-z0-9])', 'g'), r.match);
          ident.product = swap(ident.product); ident.vare = swap(ident.vare);
          ident.searchQuery = swap(ident.searchQuery); ident.searchQueryDa = swap(ident.searchQueryDa);
          ident.modelCorrectedFrom = old;
        }
        ident.labelModelText = r.match;
        ident.fieldSource.model = 'label-approx'; ident.modelUnverified = true;
      } else {
        ident.fieldSource.model = 'ai'; ident.modelUnverified = true;
      }
    } else {
      const found = modelFromLabels(lines);
      if (found) {
        ident.model = found;
        // Kun tekstlæseren har set koden (AI'en så den ikke). Én læser er ikke nok: brugeren bekræfter.
        ident.fieldSource.model = 'label-only';
        ident.labelModelText = found;
        ident.modelUnverified = true;
        ident.modelFromOcr = true;
        if (!norm(ident.searchQuery).includes(norm(found))) ident.searchQuery = [ident.maerke, found].filter(Boolean).join(' ') || ident.searchQuery;
        if (!norm(ident.searchQueryDa).includes(norm(found))) ident.searchQueryDa = [ident.maerke, found].filter(Boolean).join(' ') || ident.searchQueryDa;
      } else {
        ident.fieldSource.model = 'none'; ident.modelUnverified = false;
      }
    }
    if (ident.maerke) ident.fieldSource.brand = canon(lines.map((l) => l.text).join(' ')).includes(canon(ident.maerke)) ? 'label' : 'ai';
    else ident.fieldSource.brand = 'none';
    return ident;
  }

  const api = { norm, canon, lev, exactBounded, findCode, modelFromLabels, flatten, evidence, labelRegion, verify };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Ocr = api;
})(typeof window !== 'undefined' ? window : globalThis);
