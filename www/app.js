'use strict';

/* =====================================================================
   Salgsrobot – tag et billede, få en færdig annonce
   ===================================================================== */

const $ = (sel, el = document) => el.querySelector(sel);

/* ---------- små hjælpere ---------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'svg') el.innerHTML = v; // kun statiske ikoner
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const ICONS = {
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 9"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
  out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
};
const icon = (name) => h('span', { svg: ICONS[name], style: 'display:inline-flex' });

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

const account = window.SalgsAccount;
let storagePrefix = null;
const LS = {
  get(key, fallback) {
    if (storagePrefix === null) return fallback;
    try {
      const raw = localStorage.getItem(storagePrefix + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  },
  set(key, value) {
    if (storagePrefix === null) return false;
    try { localStorage.setItem(storagePrefix + key, JSON.stringify(value)); return true; }
    catch (e) { toast('Kunne ikke gemme på telefonen. Ryd historikken i Indstillinger.'); return false; }
  },
};

/* ---------- indstillinger ---------- */
const DEFAULTS = {
  provider: 'local',
  localModel: 'e4b',
  preferGpu: true,
  confirmFirst: false,
  anthropic: { key: '', model: 'claude-sonnet-5-5', baseUrl: 'https://api.anthropic.com' },
  openai: { key: '', model: '', baseUrl: 'https://openrouter.ai/api/v1' },
  strategy: 'marked',
  shipping: 'koeber',
  platforms: { ebay: true, dba: true, gul: true, tradera: false },
  rates: { USD: 6.6, EUR: 7.46, GBP: 8.7, SEK: 0.67, NOK: 0.63, DKK: 1 },
};

function mergeDeep(base, extra) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') out[k] = mergeDeep(base[k], v);
    else out[k] = v;
  }
  return out;
}

let settings = mergeDeep(DEFAULTS, LS.get('sr.settings', {}));
let history = LS.get('sr.history', []);
const saveSettings = () => LS.set('sr.settings', settings);
const saveHistory = () => LS.set('sr.history', history);
const saveDraftForm = () => LS.set('sr.draft-form', { stand: state.stand, notes: state.notes });

const PLATFORMS = {
  ebay: { name: 'eBay', lang: 'engelsk', maxTitle: 80, url: 'https://www.ebay.com/sl/sell', open: 'Åbn eBay' },
  dba: { name: 'DBA', lang: 'dansk', maxTitle: 60, url: 'https://www.dba.dk/', open: 'Åbn DBA' },
  gul: { name: 'GulogGratis', lang: 'dansk', maxTitle: 60, url: 'https://www.guloggratis.dk/', open: 'Åbn GulogGratis' },
  tradera: { name: 'Tradera', lang: 'svensk', maxTitle: 80, url: 'https://www.tradera.com/', open: 'Åbn Tradera' },
};
const STRATEGIES = {
  under: { label: 'Hurtigt salg', q: 0.25, factor: 0.9, hint: 'under prislejet' },
  marked: { label: 'Normalt salg', q: 0.5, factor: 1.0, hint: 'midt i prislejet' },
  over: { label: 'God tid', q: 0.75, factor: 1.1, hint: 'over prislejet' },
};
function strategyPrice(stats, key) {
  const st = STRATEGIES[key] || STRATEGIES.marked;
  if (key === 'marked' || stats.n < 4) return stats.median * st.factor;
  return key === 'under' ? stats.q1 : stats.q3;
}
const SHIPPING = {
  koeber: 'Køber betaler fragt',
  delt: 'Fragten deles',
  gratis: 'Jeg betaler fragten',
};
const STAND = ['', 'Ny', 'Som ny', 'Brugt, god stand', 'Brugt, slidt', 'Defekt eller til reservedele'];

/* ---------- tilstand ---------- */
const state = {
  photos: [],       // { dataUrl, ocrUrl, thumb }
  stand: '',
  notes: '',
  result: null,
  tab: 'ebay',
  pendingIdent: null,
  steps: {},
  visualRequested: false,
};

let draftReady = Promise.resolve();
let draftWrites = Promise.resolve();
let draftRevision = 0;
let autoRunTimer = null;

/* =====================================================================
   Billeder og Kladde
   ===================================================================== */
async function loadBitmap(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* prøv næste */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

function drawScaled(src, max, quality) {
  const w = src.width, ht = src.height;
  const scale = Math.min(1, max / Math.max(w, ht));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(ht * scale));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

async function addFiles(fileList) {
  if (!account.active || !onboarded) return;
  const owner = account.id;
  const files = [...fileList].filter((f) => f.type.startsWith('image/'));
  await draftReady;
  for (const f of files) {
    if (state.photos.length >= 4) { toast('Højst 4 billeder pr. vare.'); break; }
    try {
      const bmp = await loadBitmap(f);
      try {
        if (owner !== account.id) return;
        state.photos.push({
          dataUrl: drawScaled(bmp, 1024, 0.85),
          ocrUrl: drawScaled(bmp, 2560, 0.92),
          thumb: drawScaled(bmp, 160, 0.6),
        });
      } finally {
        bmp.close?.();
      }
    } catch (e) {
      toast('Billedet kunne ikke læses. Prøv et andet.');
    }
  }
  await saveDraft();
  // Nærbillede taget fra "Tjek modelnummeret": læs varen igen med det nye billede.
  if (state.rerunAfterPhoto && files.length) {
    state.rerunAfterPhoto = false;
    state.pendingIdent = null;
    running = false;
    return runPipeline();
  }
  render();
}

function saveDraft() {
  const photos = [...state.photos];
  const low = photos.map(({ dataUrl, thumb }) => ({ dataUrl, thumb }));
  const revision = draftRevision = Math.max(Date.now(), draftRevision + 1);
  let lowSaved = true;
  try {
    LS.set('sr.draft', { revision, photos: low });
  } catch { lowSaved = false; }
  const draftKey = account?.id ? 'draft-' + account.id : 'current';
  draftWrites = draftWrites.then(() => window.DraftPictures?.write({ revision, photos }, draftKey)).catch(() => {
    if (!lowSaved) toast('Kladden kunne ikke gemmes på telefonen.');
  });
  return draftWrites;
}

async function restoreDraft(photos) {
  try {
    const draftKey = account?.id ? 'draft-' + account.id : 'current';
    const stored = await window.DraftPictures?.read(draftKey);
    if (!stored || !Number.isSafeInteger(stored.revision) || !Array.isArray(stored.photos) || state.photos !== photos || stored.revision < draftRevision) return;
    draftRevision = stored.revision;
    state.photos = stored.photos;
    if (screen === 'home') render();
  } catch { /* Behold lavopløsningskopi hvis IndexedDB ikke er klar */ }
}

/* =====================================================================
   AI-kald (Anthropic eller OpenAI-kompatibel, fx OpenRouter)
   ===================================================================== */
function logError(step, err) {
  try {
    const list = LS.get('sr.errors', []);
    list.unshift({ t: new Date().toISOString(), step, kind: (err && err.kind) || '', msg: String((err && (err.detail || err.message)) || err).slice(0, 600), provider: settings.provider, backend: (typeof local !== 'undefined' && local.backend) || '' });
    LS.set('sr.errors', list.slice(0, 30));
  } catch (e) { /* fejllog må aldrig selv give fejl */ }
}
function errorReport() {
  const list = LS.get('sr.errors', []);
  return ['AI Salgs Agent fejlrapport', navigator.userAgent, ...list.map((e) => `${e.t} | ${e.step} | ${e.provider}/${e.backend} | ${e.kind} | ${e.msg}`)].join('\n');
}

class ApiError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

async function httpJson(url, opts) {
  let res;
  try { res = await fetch(url, opts); }
  catch (e) { throw new ApiError('network', 'Ingen kontakt til serveren. Tjek din internetforbindelse.'); }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    let detail = txt;
    try { const j = JSON.parse(txt); detail = (j.error && (j.error.message || j.error)) || txt; } catch (e) {}
    if (res.status === 401 || res.status === 403) throw new ApiError('auth', 'Nøglen blev afvist (' + res.status + '). Tjek den under Indstillinger. ' + detail);
    if (res.status === 404) throw new ApiError('nomodel', 'Modellen findes ikke (' + res.status + '). Tjek modelnavnet under Indstillinger.');
    if (res.status === 429) throw new ApiError('rate', 'Kontoen er midlertidigt overbelastet (429). Vent lidt og prøv igen.');
    throw new ApiError('http', `Serverfejl ${res.status}: ${detail.slice(0, 200)}`);
  }
  return res.json();
}

function cleanBase64(dataUrl) {
  const i = dataUrl.indexOf(',');
  return i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}
function mimeOf(dataUrl) {
  const m = dataUrl.match(/^data:([^;]+);/);
  return m ? m[1] : 'image/jpeg';
}

function extractJson(text) {
  let s = String(text || '').trim();
  const a = s.indexOf('```');
  if (a >= 0) {
    const b = s.indexOf('\n', a);
    const c = s.lastIndexOf('```');
    if (b >= 0 && c > b) s = s.slice(b + 1, c).trim();
  }
  const i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i < 0 || j <= i) throw new ApiError('parse', 'AI svarede ikke i det rigtige format. Prøv igen.');
  try { return JSON.parse(s.slice(i, j + 1)); }
  catch (e) { throw new ApiError('parse', 'AI-svaret indeholdt ugyldig tekst: ' + e.message); }
}

async function checkImages(images) {
  for (const image of images) {
    const res = await account.request('/v1/listings/check', { image, consent: true });
    if (!res || !res.allowed) throw new ApiError('restricted', 'Billedet kunne ikke godkendes til salgsopslag.');
  }
}

async function askAnthropic({ images, system, prompt, maxTokens, temperature }) {
  const key = settings.anthropic.key.trim();
  if (!key) throw new ApiError('nokey', 'Mangler Anthropic API-nøgle. Indtast den under Indstillinger.');
  const content = [];
  for (const img of images) content.push({ type: 'image', source: { type: 'base64', media_type: mimeOf(img), data: cleanBase64(img) } });
  content.push({ type: 'text', text: prompt });
  const data = await httpJson(`${settings.anthropic.baseUrl || 'https://api.anthropic.com'}/v1/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: settings.anthropic.model || 'claude-sonnet-5-5', max_tokens: maxTokens || 1200, temperature: temperature == null ? 0.2 : temperature, system, messages: [{ role: 'user', content }] }),
  });
  return (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
}

async function askOpenAi({ images, system, prompt, maxTokens, temperature }) {
  const key = settings.openai.key.trim();
  if (!key) throw new ApiError('nokey', 'Mangler API-nøgle til OpenAI/OpenRouter. Indtast den under Indstillinger.');
  const model = settings.openai.model.trim();
  if (!model) throw new ApiError('nomodel', 'Mangler modelnavn til OpenAI/OpenRouter. Vælg en under Indstillinger.');
  const content = [];
  for (const img of images) content.push({ type: 'image_url', image_url: { url: img } });
  content.push({ type: 'text', text: prompt });
  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  messages.push({ role: 'user', content });
  const base = (settings.openai.baseUrl || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');
  const data = await httpJson(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify({ model, max_tokens: maxTokens || 1200, temperature: temperature == null ? 0.2 : temperature, messages }),
  });
  return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
}

async function ask(opts) {
  const p = settings.provider;
  if (p === 'anthropic') return askAnthropic(opts);
  if (p === 'openai') return askOpenAi(opts);
  throw new ApiError('config', 'Ukendt AI-udbyder: ' + p);
}

async function identify(images, ocr) {
  const P = window.LocalPrompts;
  const prompt = P.identifyPrompt({ stand: state.stand, notes: state.notes, ...ocrPromptParts(ocr) });
  const text = await ask({ images: withCrop(images, ocr), system: P.IDENTIFY_SYSTEM, prompt, maxTokens: 1500, temperature: 0.1 });
  const j = extractJson(text);
  const safety = window.SaleGuard.check(j);
  if (!safety.allowed) throw new ApiError('restricted', safety.message);
  if (j.facts && !Array.isArray(j.data)) j.data = j.facts;
  if (j.data && !Array.isArray(j.facts)) j.facts = j.data;
  if (j.sikkerhed && !j.confidence) j.confidence = j.sikkerhed;
  if (Array.isArray(j.soegeord) && !j.search_en) j.search_en = j.soegeord[0];
  if (!j.model && !j.product) throw new ApiError('parse', 'AI kunne ikke se, hvad varen er. Prøv et skarpere billede i godt lys, gerne med mærke eller etiket.');
  const ident = applyLabelEvidence(Ocr.verify(normalizeIdent(j, String(j.product || '').trim()), ocr), ocr);
  ident.soegeord = [ident.searchQuery, ident.searchQueryDa].filter(Boolean);
  return ident;
}

function targetCondition(ident) {
  const s = (state.stand || ident.stand_gaet || '').toLowerCase();
  return s.startsWith('ny') || s.startsWith('som ny') ? 'ny' : 'brugt';
}

async function research(ident, allowVisual) {
  const safety = window.SaleGuard.check(ident);
  if (!safety.allowed) throw new ApiError('restricted', safety.message);
  const field = (value, length) => String(value || '').trim().slice(0, length);
  const input = {
    brand: field(ident.maerke, 80), model: field(ident.model, 80), itemType: field(ident.itemType, 40),
    variant: field(ident.color, 80), product: field(ident.product || ident.vare, 100), size: field(ident.size, 32),
  };
  let note = '';
  let visual = [];
  if (allowVisual && state.photos.length) {
    try {
      const result = await account.request('/v1/listings/visual', { ...input, image: state.photos[0].dataUrl, consent: true });
      visual = result.comps;
      if (ident.fieldSource?.model === 'label' || ident.fieldSource?.model === 'user') {
        const locked = (ident.model || '').toLowerCase();
        visual = visual.filter((hit) => (hit.model || '').toLowerCase() === locked);
      }
      ident.webSpecs = (result.specs || []).filter((s) => s.name && s.value);
    } catch (e) {
      logError('visual-research', e);
      note = 'Billedsøgning fejlede; priserne er fundet på teksten alene.';
    }
  }
  const query = field(ident.searchQuery || ident.vare, 100);
  const res = await account.request('/v1/listings/prices', { ...input, query });
  const rawComps = Array.isArray(res.comps) ? res.comps : visual;
  const comps = rawComps
    .map((c) => ({
      kilde: String(c.kilde || ''), titel: String(c.titel || ''), pris: Number(c.pris),
      valuta: String(c.valuta || '').toUpperCase(), url: /^https?:\/\//.test(c.url || '') ? c.url : '',
      type: c.type === 'solgt' ? 'solgt' : 'udbudt', stand: c.stand === 'ny' ? 'ny' : 'brugt',
      match: c.match || 'model', checkedAt: c.checkedAt || '',
    }))
    .filter((c) => Number.isFinite(c.pris) && c.pris > 0)
    .filter((c) => {
      if (!ident.model) return true;
      if (c.match === 'visual' || c.match === 'similar') return true;
      const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const m = norm(ident.model);
      return norm(c.titel || '').includes(m) || norm(c.kilde || '').includes(m);
    });
  return { comps, sources: res.sources || null, nypris: null, note: note || (comps.length ? '' : 'Ingen direkte sammenligninger fundet.') };
}

function toDkk(price, currency) {
  const rate = settings.rates[currency];
  return rate ? price * rate : null;
}

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function computeStats(comps, target) {
  const withDkk = comps.map((c) => ({ ...c, dkk: toDkk(c.pris, c.valuta) })).filter((c) => c.dkk);
  let pool = withDkk.filter((c) => c.stand === target);
  if (pool.length < 3) pool = withDkk;
  const sold = pool.filter((c) => c.type === 'solgt');
  if (sold.length >= 3) pool = sold;
  if (!pool.length) return null;
  let vals = pool.map((c) => c.dkk).sort((a, b) => a - b);
  if (vals.length >= 5) {
    const q1 = quantile(vals, 0.25), q3 = quantile(vals, 0.75), iqr = q3 - q1;
    const kept = vals.filter((v) => v >= q1 - 1.5 * iqr && v <= q3 + 1.5 * iqr);
    if (kept.length >= 3) vals = kept;
  }
  const median = quantile(vals, 0.5);
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  return { n: vals.length, median, mean, q1: quantile(vals, 0.25), q3: quantile(vals, 0.75), min: vals[0], max: vals[vals.length - 1], usedSold: pool === sold };
}

function niceDkk(v) {
  const step = v < 200 ? 5 : v < 1000 ? 10 : v < 5000 ? 50 : 100;
  return Math.max(step, Math.round(v / step) * step);
}
const fmt = (n) => Math.round(n).toLocaleString('da-DK');

function calcPrice(comps, strategyKey, target) {
  const stats = computeStats(comps, target);
  if (!stats) return 0;
  return niceDkk(strategyPrice(stats, strategyKey));
}

function platformPrice(pf, dkk) {
  if (pf === 'ebay') {
    const usd = dkk / settings.rates.USD;
    const step = usd < 100 ? 1 : 5;
    const price = Math.max(1, Math.round(usd / step) * step);
    const offer = Math.max(1, Math.round((price * 0.9) / step) * step);
    return { main: `${fmt(price)} USD`, extra: `Accepter bud fra ca. ${fmt(offer)} USD` };
  }
  if (pf === 'tradera') {
    const sek = dkk / settings.rates.SEK;
    const step = sek < 1000 ? 10 : 50;
    return { main: `${fmt(Math.round(sek / step) * step)} SEK`, extra: '' };
  }
  return { main: `${fmt(dkk)} kr.`, extra: '' };
}

function answeredFacts(ident) {
  return Object.entries(ident.answers || {}).filter(([, a]) => String(a).trim()).map(([q, a]) => `${q.replace(/\?$/, '')}: ${String(a).trim()}`);
}

async function writeListings(ident, draft = state) {
  const wanted = Object.keys(PLATFORMS).filter((k) => settings.platforms[k]);
  if (!wanted.length) return {};
  const drafts = danishDrafts(ident, draft);
  const foreign = wanted.filter((k) => k !== 'dba' && k !== 'gul');
  if (!foreign.length) return drafts;

  const rules = {
    ebay: 'engelsk. Titel højst 80 tegn, vigtigste søgeord først (mærke, model, type). Beskrivelse på engelsk.',
    tradera: 'svensk. Titel højst 80 tegn. Beskrivelse på svensk.',
  };
  const facts = groundedFacts(ident);
  const notes = listingNotes(ident, draft);
  const task = [
    `Du skal skrive annoncer for en privat sælger for: "${ident.vare}".`,
    ident.maerke ? `Mærke: ${ident.maerke}` : '',
    ident.model ? `Model: ${ident.model}` : '',
    facts.length ? `Fakta:\n- ${facts.join('\n- ')}` : '',
    notes ? `Sælgerens noter: ${notes}` : '',
    draft.stand ? `Stand: ${draft.stand}` : '',
    `Fragt: ${SHIPPING[draft.shipping || settings.shipping]}`,
    '',
    'Regler:',
    '- Vær ærlig og præcis. Opfind IKKE tilbehør, garanti, alder eller specifikationer.',
    '- Ingen udråbstegn i titler.',
    '- For tøj og sko: nævn ALDRIG kabler, opladere, batterier eller garanti.',
    ...foreign.map((k) => `- ${PLATFORMS[k].name}: ${rules[k]}`),
    '',
    'Svar med JSON i dette format:',
    JSON.stringify(Object.fromEntries(foreign.map((k) => [k, { titel: '', beskrivelse: '' }]))),
  ].filter(Boolean).join('\n');

  try {
    const text = await ask({
      images: [],
      system: 'Du er en professionel dansk salgstekstforfatter. Svar kun med gyldig JSON.',
      prompt: task,
      maxTokens: 2000,
      temperature: 0.3,
    });
    const j = extractJson(text);
    const out = {};
    for (const k of foreign) {
      if (j[k] && (j[k].titel || j[k].title)) {
        out[k] = { titel: String(j[k].titel || j[k].title || '').trim(), beskrivelse: String(j[k].beskrivelse || j[k].description || '').trim() };
      }
    }
    return orderedListings({ ...drafts, ...out });
  } catch (error) {
    error.drafts = drafts;
    throw error;
  }
}

/* =====================================================================
   Hovedforløb (Sky & Lokal)
   ===================================================================== */
function setStep(name, status) {
  state.steps[name] = status;
  const bar = $('#step-' + name);
  if (bar) {
    bar.className = 'step ' + status;
    const txt = bar.querySelector('.step-status');
    if (txt) txt.textContent = status === 'active' ? 'Kører…' : status === 'done' ? 'Færdig' : status === 'skipped' ? 'Sprunget over' : status === 'failed' ? 'Fejlede' : '';
  }
}

function fail(e) {
  running = false;
  logError('pipeline', e);
  state.error = e instanceof ApiError ? e : new ApiError('unknown', 'Noget gik galt: ' + ((e && e.message) || e));
  go('error');
}

let running = false;
let runId = 0;
function stopRun() {
  clearTimeout(autoRunTimer);
  runId++;
  running = false;
  toast('Stoppet');
  go('home');
}

async function runPipeline() {
  clearTimeout(autoRunTimer);
  if (running || !state.photos.length || !account.active || !onboarded) return;
  state.visualRequested = !!$('#home-visual')?.checked;
  if (!isLocal() && !window.confirm('Du bruger en AI i skyen. Salgsassistent sender varebillederne til Google til sikkerhedskontrol. Godkendte fotos sendes derefter til den AI-udbyder, du har valgt. Fortsæt?')) return;
  if (isLocal()) return runLocalIdentify();
  running = true;
  const id = ++runId;
  state.steps = {};
  state.stepSet = 'cloud';
  go('working');
  const images = state.photos.map((p) => p.dataUrl);
  try {
    await account.check();
    setStep('ocr', 'active');
    const ocr = await runOcr();
    if (id !== runId) return;
    setStep('ocr', ocr ? 'done' : 'skipped');
    setStep('see', 'active');
    await checkImages(withCrop(images, ocr));
    if (id !== runId) return;
    const ident = await identify(images, ocr);
    if (id !== runId) return;
    setStep('see', 'done');
    if (needsCheck(ident)) { state.pendingIdent = ident; running = false; return go('confirm'); }
    return runCloudContinue(ident, id, state.visualRequested);
  } catch (e) { if (id === runId) fail(e); }
}

async function runCloudContinue(ident, id, allowVisual = false) {
  if (!account.active) return;
  running = true;
  if (id == null) { id = ++runId; state.steps = {}; state.stepSet = 'cloud'; go('working'); setStep('ocr', 'done'); setStep('see', 'done'); }
  try {
    setStep('price', 'active');
    const price = Promise.allSettled([research(ident, allowVisual)]);
    let listings;
    if (!allowVisual) {
      setStep('write', 'active');
      listings = Promise.allSettled([writeListings(ident)]);
    }
    const [rs] = await price;
    if (id !== runId) return;
    if (rs.status === 'rejected' && rs.reason.kind === 'restricted') throw rs.reason;
    setStep('price', rs.status === 'fulfilled' ? 'done' : 'failed');
    setStep('write', 'active');
    const [ls] = await (listings || Promise.allSettled([writeListings(ident)]));
    if (id !== runId) return;
    setStep('write', ls.status === 'fulfilled' ? 'done' : 'failed');
    if (rs.status === 'rejected' && ls.status === 'rejected') throw rs.reason;
    showResult(buildResult(ident, rs, ls, { priceKind: 'udbudt' }));
  } catch (e) { if (id === runId) fail(e); }
}

/* =====================================================================
   Lokal AI på telefonen (Gemma 4 via LiteRT-LM)
   ===================================================================== */
const MODELS = {
  e4b: { label: 'Bedst: Gemma 4 E4B', size: 3659530240, fileName: 'gemma-4-E4B-it.litertlm', url: 'https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm/resolve/main/gemma-4-E4B-it.litertlm', hint: 'Læser typeskilte bedst. Kræver ca. 5 GB fri RAM.' },
  e2b: { label: 'Hurtig: Gemma 4 E2B', size: 2588147712, fileName: 'gemma-4-E2B-it.litertlm', url: 'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm', hint: 'Hurtigere og mindre, men laver flere fejl i modelnumre.' },
};
const gb = (b) => (b / 1e9).toLocaleString('da-DK', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' GB';
const isLocal = () => settings.provider === 'local';
const currentModel = () => MODELS[settings.localModel] || MODELS.e4b;

function localAi() {
  if (window.__LOCALAI_MOCK) return window.__LOCALAI_MOCK;
  const cap = window.capacitorExports;
  if (cap && cap.Capacitor && cap.Capacitor.isNativePlatform && cap.Capacitor.isNativePlatform()) {
    if (!localAi._p) localAi._p = cap.registerPlugin('LocalAi');
    return localAi._p;
  }
  return null;
}

const local = { status: null, loaded: false, backend: '', downloading: false, progress: null, error: '' };

async function refreshLocalStatus() {
  const ai = localAi();
  if (!ai) { local.status = null; return null; }
  try {
    local.status = await ai.status({ fileName: currentModel().fileName });
    local.loaded = !!local.status.loaded;
    local.backend = local.status.backend;
  } catch (e) { local.status = null; }
  return local.status;
}

const modelReady = () => !!(local.status && local.status.downloaded);

async function downloadModel() {
  const ai = localAi();
  if (!ai || local.downloading) return;
  const m = currentModel();
  local.downloading = true; local.error = '';
  local.progress = { bytes: (local.status && local.status.partialBytes) || 0, total: m.size };
  render();
  let sub = null;
  try {
    sub = await ai.addListener('downloadProgress', (p) => {
      local.progress = p;
      const bar = $('#dl-bar'), txt = $('#dl-txt');
      if (bar) bar.style.width = Math.min(100, (p.bytes / p.total) * 100).toFixed(1) + '%';
      if (txt) txt.textContent = `${gb(p.bytes)} af ${gb(p.total)}`;
    });
    await ai.download({ fileName: m.fileName, url: m.url, expectedBytes: m.size });
    toast('AI-modellen er hentet');
  } catch (e) {
    local.error = (e && e.message) || 'Download fejlede';
  } finally {
    if (sub && sub.remove) sub.remove();
    local.downloading = false;
    await refreshLocalStatus();
    render();
  }
}

async function ensureLocalLoaded() {
  const ai = localAi();
  if (!ai) throw new ApiError('nolocal', 'Lokal AI virker kun i appen på telefonen.');
  const st = await refreshLocalStatus();
  if (!st || !st.downloaded) throw new ApiError('nomodelfile', 'AI-modellen er ikke hentet endnu. Hent den under Indstillinger.');
  if (st.loaded) return st.backend;
  try {
    const r = await ai.load({ fileName: currentModel().fileName, preferGpu: settings.preferGpu !== false });
    local.loaded = true; local.backend = r.backend;
    return r.backend;
  } catch (e) {
    throw new ApiError('loadfail', 'AI-modellen kunne ikke starte. Luk andre apps og prøv igen, eller vælg den hurtige model i Indstillinger. (' + ((e && e.message) || '') + ')');
  }
}

async function localAsk({ system, images, prompt, maxTokens, temperature }) {
  const ai = localAi();
  try {
    let timer;
    const slow = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('den svarede ikke inden for 5 minutter')), 300000); });
    const r = await Promise.race([ai.generate({ system, prompt, images: images || [], maxTokens: maxTokens || 800, temperature: temperature == null ? 0.2 : temperature }), slow]);
    clearTimeout(timer);
    if (r.fallback) { logError('gpu-fallback', new Error(r.fallback)); local.backend = r.backend || 'cpu'; }
    return r.text || '';
  } catch (e) {
    const err = new ApiError('localgen', 'AI-modellen på telefonen fejlede. Prøv igen. Bliver det ved, så slå "Brug grafikchippen" fra under Indstillinger.');
    err.detail = (e && e.message) || String(e);
    throw err;
  }
}

const CONDITION_DA = { new: 'ny', 'like new': 'som ny', used: 'brugt', worn: 'slidt', broken: 'defekt' };
const PRIVATE_FACT = /serial|s\/n|\bsn\b|mac\b|imei|password|adgangskode/i;

function salvageJson(text) {
  const out = {};
  for (const k of ['label_text', 'item_type', 'brand', 'model', 'product', 'product_da', 'product_type_da', 'category', 'condition_guess', 'condition_notes', 'search_query', 'search_en', 'search_da']) {
    const m = String(text).match(new RegExp('"' + k + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"'));
    if (m) { try { out[k] = JSON.parse('"' + m[1] + '"'); } catch (e) { out[k] = m[1]; } }
  }
  if (!out.model) {
    const m = String(text).match(/\bMod(?:el|el\s*No\.?|el\s*nr\.?)?\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/\.]{2,30})/i);
    if (m && /\d/.test(m[1])) out.model = m[1];
  }
  if (!out.brand) {
    const b = String(text).match(/"label_text"\s*:\s*"([A-Za-z][A-Za-z&\- ]{1,30})(?:\\n|\n)/);
    if (b) out.brand = b[1].trim();
  }
  if (out.model && !out.product) out.product = [out.brand, out.model].filter(Boolean).join(' ');
  for (const k of ['weight_kg', 'confidence']) {
    const m = String(text).match(new RegExp('"' + k + '"\\s*:\\s*([0-9.]+)'));
    if (m) out[k] = Number(m[1]);
  }
  return out;
}

/* ---------- tekstlæser (OCR) ---------- */
async function runOcr() {
  const ai = localAi();
  if (!ai || typeof ai.ocr !== 'function') return null;
  const hi = state.photos.map((p) => p.ocrUrl || p.dataUrl);
  try {
    const res = await Promise.race([ai.ocr({ images: hi }), new Promise((_, rej) => setTimeout(() => rej(new Error('Tekstlæseren svarede ikke inden 60 sekunder')), 60000))]);
    const lines = Ocr.flatten(res);
    const fullSize = hi.map(url => !url.includes('resize=1024') && !url.includes('max=1024'));
    const pack = { lines, engine: res.engine || '', ms: res.ms || 0, crop: null, imageCount: hi.length, fullSize };
    const region = Ocr.labelRegion(res);
    if (region) { try { pack.crop = await cropImage(hi[region.img], region); } catch (e) { logError('ocr-crop', e); } }
    return pack;
  } catch (e) { logError('ocr', e); return null; }
}

function cropImage(dataUrl, r) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const sx = img.naturalWidth / (r.w0 || img.naturalWidth), sy = img.naturalHeight / (r.h0 || img.naturalHeight);
      const x = r.x * sx, y = r.y * sy, w = r.w * sx, hgt = r.h * sy;
      const scale = Math.min(1, 1024 / Math.max(w, hgt));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(hgt * scale));
      c.getContext('2d').drawImage(img, x, y, w, hgt, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => reject(new Error('Udsnit af mærkat kunne ikke laves'));
    img.src = dataUrl;
  });
}

function ocrPromptParts(ocr) {
  return { ocrText: ocr && ocr.lines.length ? Ocr.evidence(ocr.lines, 1200) : '', labelCrop: !!(ocr && ocr.crop) };
}
const withCrop = (images, ocr) => (ocr && ocr.crop ? [...images, ocr.crop] : images);

function pickLocalImages(images, ocr) {
  if (images.length <= 2) return images;
  const score = (i) => {
    if (!ocr) return 0;
    return Ocr.labelScore(ocr.lines.filter((l) => l.img === i));
  };
  let best = 1;
  for (let i = 2; i < images.length; i++) if (score(i) > score(best)) best = i;
  return [images[0], images[best]];
}

async function identifyLocal(images, ocr) {
  const P = window.LocalPrompts;
  const extra = { ...ocrPromptParts(ocr), labelCrop: false };
  images = pickLocalImages(images, ocr);
  const ask1 = () => localAsk({ system: P.IDENTIFY_SYSTEM, images, prompt: P.identifyPrompt({ stand: state.stand, notes: state.notes, ...extra }), maxTokens: 1500, temperature: 0.1 });
  let text = await ask1();
  let j;
  try { j = extractJson(text); } catch (e) { j = salvageJson(text); }
  let safety = window.SaleGuard.check(j);
  if (!safety.allowed) throw new ApiError('restricted', safety.message);
  if (!j.model && !j.product) {
    logError('identify-retry', new Error('Ulæseligt svar: ' + String(text).slice(0, 300)));
    text = await localAsk({ system: P.IDENTIFY_SYSTEM, images, prompt: P.identifyPrompt({ stand: state.stand, notes: state.notes, short: true, ocrText: extra.ocrText.slice(0, 500) }), maxTokens: 700, temperature: 0.1 });
    try { j = extractJson(text); } catch (e) { j = salvageJson(text); }
  }
  safety = window.SaleGuard.check(j);
  if (!safety.allowed) throw new ApiError('restricted', safety.message);
  if (!j.model && !j.product) { logError('identify', new Error('Ulæseligt svar: ' + String(text).slice(0, 300))); throw new ApiError('parse', 'AI kunne ikke se, hvad varen er. Prøv et skarpere billede i godt lys, gerne med mærke eller etiket.'); }
  const product = String(j.product || '').trim();
  return applyLabelEvidence(Ocr.verify(normalizeIdent(j, product), ocr), ocr);
}

const EMPTY_VAL = /^(empty|none|null|n\/?a|unknown|ukendt|ingen|-+|\?+)$/i;
const SPEC_ONLY = /^[\s\d.,/x×-]*(\d+(?:[.,]\d+)?\s*(v|volt|ah|mah|wh|w|kw|hk|gb|tb|mb|mm|cm|m|kg|g|l|ml|"|tommer|inch|in)\b[\s\d.,/x×-]*)+$/i;
const TYPE_WEIGHT = { electronics: 2, clothing: 1, shoes: 1.5, furniture: 20, tool: 3, kitchen: 2, toy: 1, sport: 3, vehicle: 0, vehicle_part: 5, book_media: 0.5, jewelry: 0.2, decor: 2, garden: 5, baby: 3, other: 2 };
function cleanVal(v) { const t = String(v == null ? '' : v).trim(); return EMPTY_VAL.test(t) ? '' : t; }

function normalizeIdent(j, product) {
  j = Object.assign({}, j);
  ['brand', 'model', 'condition_notes', 'search_en', 'search_da', 'product_da', 'product_type_da', 'category'].forEach((k) => { j[k] = cleanVal(j[k]); });
  if (j.attributes && typeof j.attributes === 'object') {
    const a = {}; Object.keys(j.attributes).forEach((k) => { a[k] = cleanVal(j.attributes[k]); }); j.attributes = a;
  }
  if (j.model && SPEC_ONLY.test(j.model)) {
    const spec = j.model;
    const strip = (t) => String(t || '').split(spec).join(' ').replace(/[:\s]+$/, '').replace(/\s+/g, ' ').trim();
    j.facts = [...(Array.isArray(j.facts) ? j.facts : []), spec];
    j.model = '';
    product = strip(product) || product;
    j.product_da = strip(j.product_da) || j.product_da;
  }
  const attrs = j.attributes && typeof j.attributes === 'object' ? j.attributes : {};
  const attrFacts = [['colour', 'Farve'], ['material', 'Materiale'], ['size', 'Størrelse'], ['fit', 'Pasform'], ['other', '']]
    .map(([k, label]) => (attrs[k] ? (label ? `${label}: ${attrs[k]}` : String(attrs[k])) : '')).filter(Boolean);
  const facts = [...attrFacts, ...(Array.isArray(j.facts) ? j.facts : []).map(String), j.condition_notes ? `Synligt slid: ${j.condition_notes}` : '']
    .filter((f) => f && !PRIVATE_FACT.test(f));
  const model = String(j.model || '').trim();
  const searchEn = String(j.search_en || j.search_query || [j.brand, model].filter(Boolean).join(' ') || product).trim();
  const itemType = String(j.item_type || 'other').toLowerCase();

  // Filtrer spørgsmål for tøj og sko så de aldrig spørger efter kabler, batterier, oplader eller garanti
  let rawMissing = (Array.isArray(j.missing) ? j.missing : []).map(String).filter(Boolean);
  if (itemType === 'clothing' || itemType === 'shoes') {
    rawMissing = rawMissing.filter(q => !/(?:kabel|kabler|oplader|batteri|strøm|ledning|volt|garanti|charger|cable|battery|power)/i.test(q));
  }
  const missing = window.SaleGuard.cleanFacts(rawMissing, itemType).slice(0, 3);

  return {
    vare: String(j.product_da || product || model).trim(),
    product: product || model,
    productDa: String(j.product_da || product || model).trim(),
    typeDa: String(j.product_type_da || '').trim(),
    itemType,
    listingAllowed: j.listing_allowed !== false,
    safetyCategory: String(j.safety_category || 'none'),
    maerke: String(j.brand || '').trim(),
    model,
    kategori: String(j.category || ''),
    observedColour: attrs.colour || '',
    observedWear: j.condition_notes || '',
    suggestedSize: attrs.size || '',
    attributes: attrs,
    stand_gaet: CONDITION_DA[String(j.condition_guess || '').toLowerCase()] || '',
    data: [...new Set(facts)].slice(0, 12),
    labelText: String(j.label_text || '').slice(0, 1500),
    modelOnLabel: !!model && (!j.label_text || String(j.label_text).toLowerCase().replace(/[^a-z0-9]/g, '').includes(model.toLowerCase().replace(/[^a-z0-9]/g, ''))),
    weightKg: (Number(j.weight_kg) > 0 && Number(j.weight_kg) < 500) ? Number(j.weight_kg) : (TYPE_WEIGHT[itemType] ?? 2),
    searchQuery: searchEn,
    searchQueryDa: String(j.search_da || j.product_da || searchEn).trim(),
    missing,
    answers: {},
    soegeord: [],
    sikkerhed: Number(j.confidence) || 0,
    usikkerhed: '',
  };
}

const DETAIL_LABELS = {
  size: 'Størrelse',
  material: 'Materiale',
  fit: 'Pasform',
  dimensions: 'Mål',
  capacity: 'Kapacitet',
  storage: 'Lagerplads',
  ram: 'RAM',
  voltage: 'Spænding',
  power: 'Effekt',
  speed: 'Omdrejningstal',
};

const DANISH_TYPES = {
  electronics: 'Elektronik', clothing: 'Beklædning', shoes: 'Sko', furniture: 'Møbel', tool: 'Værktøj',
  kitchen: 'Køkkenudstyr', toy: 'Legetøj', sport: 'Sportsudstyr', vehicle: 'Køretøj',
  vehicle_part: 'Reservedel', book_media: 'Bog eller medie', jewelry: 'Smykke', decor: 'Boligpynt',
  garden: 'Haveudstyr', baby: 'Babyudstyr',
};

function withoutIdentity(name, ...identifiers) {
  for (const value of identifiers.filter(Boolean)) {
    const index = name.toLocaleLowerCase('da-DK').indexOf(value.toLocaleLowerCase('da-DK'));
    if (index >= 0) name = (name.slice(0, index) + ' ' + name.slice(index + value.length)).trim();
  }
  return name.replace(/^[\s,;:/-]+|[\s,;:/-]+$/g, '').replace(/\s+/g, ' ');
}

function applyLabelEvidence(ident, ocr) {
  const label = Ocr.labelFacts(ocr?.lines || []);
  const seller = Ocr.labelFacts(String(state.notes || '').split(/\r?\n/).map(text => ({ text })));
  ident.typeDa = withoutIdentity(ident.typeDa || ident.vare, ident.model, ident.modelCorrectedFrom, ident.modelRejected, ident.maerke) ||
    DANISH_TYPES[ident.itemType] || 'Vare';
  ident.details = { ...label.values, ...seller.values };
  ident.detailConflicts = label.conflicts.filter(key => !seller.values[key]);
  for (const key of Object.keys(ident.details)) ident.fieldSource[key] = seller.values[key] ? 'user' : 'label';
  if (ident.details.brand) ident.maerke = ident.details.brand;
  if (ident.detailConflicts.includes('brand')) {
    ident.maerke = '';
    ident.fieldSource.brand = 'none';
  }
  if (ident.model && ident.fieldSource.model === 'ai') ident.modelUnverified = true;
  if (ident.fieldSource.model === 'label' && ocr?.fullSize && ocr.fullSize.includes(false) &&
      Ocr.findCode(ident.model, ocr.lines.filter(line => ocr.fullSize[line.img])).status !== 'exact') {
    ident.fieldSource.model = 'label-only';
    ident.labelModelText = ident.model;
    ident.modelUnverified = true;
    ident.lowResolutionLabel = true;
  }
  return ident;
}

function draftDetails(ident) {
  return Object.entries(DETAIL_LABELS).flatMap(([key, label]) => {
    const value = ident.details?.[key];
    return value ? [label + ': ' + value] : [];
  });
}

function listingNotes(ident, draft) {
  const parts = String(draft.notes || '').trim().split(/(\s*(?:[;|]|\r?\n)\s*)/);
  let notes = '';
  for (let i = 0; i < parts.length; i += 2) {
    const text = parts[i];
    const { values } = Ocr.labelFacts([{ text }]);
    const keep = Object.entries(values).every(([key, value]) => {
      const current = key === 'brand' ? ident.maerke : ident.details?.[key];
      return ident.fieldSource?.[key] !== 'user' || current === value;
    });
    if (keep && text) notes += (notes ? parts[i - 1] : '') + text;
  }
  return notes;
}

function groundedFacts(ident) {
  const facts = draftDetails(ident);
  if (ident.observedColour && !PRIVATE_FACT.test(ident.observedColour)) facts.push('Farve på billederne: ' + ident.observedColour);
  if (ident.observedWear && !/(?:virker|funktion|testet|garanti|medfølger|works?|tested|guarantee|included)/i.test(ident.observedWear) &&
      !PRIVATE_FACT.test(ident.observedWear)) facts.push('Synligt på billederne: ' + ident.observedWear);
  return [...new Set([...facts, ...answeredFacts(ident)])];
}

function danishTitle(ident) {
  if (ident.titleEdited && ident.vare) return ident.vare;
  const type = ident.typeDa || withoutIdentity(ident.vare || '', ident.maerke, ident.model) || 'Vare';
  const identity = [ident.maerke, ident.model].filter(Boolean).join(' ');
  const max = PLATFORMS.dba.maxTitle;
  const title = [type, identity].filter(Boolean).join(' ');
  if (title.length <= max) return title;
  const kept = identity.length <= max ? identity : ident.model?.length <= max ? ident.model : '';
  const room = max - (kept ? kept.length + 1 : 0);
  const short = type.length <= room ? type : type.slice(0, room + 1).replace(/\S+$/, '').trimEnd();
  return [short, kept].filter(Boolean).join(' ') || type.slice(0, max);
}

const COND_TXT = {
  'Ny': { en: ['New', 'Condition: New, unused.'], da: ['Ny', 'Stand: Ny, ubrugt.'], sv: ['Ny', 'Skick: Nytt, oanvänt.'] },
  'Som ny': { en: ['Like New', 'Condition: Like new.'], da: ['Som ny', 'Stand: Som ny.'], sv: ['Som ny', 'Skick: Som nytt.'] },
  'Brugt, god stand': { en: ['', 'Condition: Used, good condition.'], da: ['', 'Stand: Brugt, god stand.'], sv: ['', 'Skick: Begagnat, gott skick.'] },
  'Brugt, slidt': { en: ['', 'Condition: Used, signs of wear.'], da: ['', 'Stand: Brugt, med slid.'], sv: ['', 'Skick: Begagnat, slitage.'] },
  'Defekt eller til reservedele': { en: ['For Parts', 'Condition: For parts or not working.'], da: ['Defekt', 'Stand: Defekt eller til reservedele.'], sv: ['Defekt', 'Skick: Defekt, för reservdelar.'] },
};

const SHIP_TXT = {
  koeber: { en: 'Buyer pays shipping. Ships from Denmark.', da: 'Køber betaler fragt.', sv: 'Köparen betalar frakten. Skickas från Danmark.' },
  delt: { en: 'Shipping cost is shared. Ships from Denmark.', da: 'Fragten deles.', sv: 'Frakten delas. Skickas från Danmark.' },
  gratis: { en: 'Free shipping. Ships from Denmark.', da: 'Gratis fragt.', sv: 'Fri frakt. Skickas från Danmark.' },
};

function orderedListings(listings) {
  return Object.fromEntries(Object.keys(PLATFORMS).filter(key => listings[key]).map(key => [key, listings[key]]));
}

function danishDrafts(ident, draft) {
  const platforms = ['dba', 'gul'].filter(k => settings.platforms[k]);
  if (!platforms.length) return {};
  const titel = danishTitle(ident);
  const notes = listingNotes(ident, draft);
  let lines = [
    titel.replace(/[.!?]$/, '') + '.',
    !titel.includes(ident.maerke || '') && ident.maerke ? 'Mærke: ' + ident.maerke : '',
    !titel.includes(ident.model || '') && ident.model ? 'Model: ' + ident.model : '',
    notes,
    ...groundedFacts(ident).filter(line => !notes.includes(line)),
    COND_TXT[draft.stand]?.da[1],
    (SHIP_TXT[draft.shipping || settings.shipping] || SHIP_TXT.koeber).da,
  ].filter(Boolean);
  return Object.fromEntries(platforms.map(k => {
    let desc = lines.join('\n');
    desc = appendWebSpecs(desc, ident, k);
    return [k, { titel, beskrivelse: desc }];
  }));
}

function platformLangs() {
  const langs = [];
  if (settings.platforms.ebay) langs.push('en');
  if (settings.platforms.tradera) langs.push('sv');
  return langs;
}

function finishListing(raw, lang, stand, shipping) {
  const max = window.LocalPrompts.LANG[lang].maxTitle;
  let titel = String(raw.title || raw.titel || '').replace(/\s+/g, ' ').trim();
  const cond = COND_TXT[stand] && COND_TXT[stand][lang];
  if (cond && cond[0] && !titel.toLowerCase().includes(cond[0].toLowerCase()) && titel.length + cond[0].length + 3 <= max) titel = `${titel} - ${cond[0]}`;
  if (titel.length > max) titel = titel.slice(0, max).replace(/[\s,;-]+\S*$/, '').trim();
  const lines = String(raw.description || raw.beskrivelse || '').split('\n').map((l) => l.trim()).filter(Boolean)
    .filter((l) => !/fragt|frakt|shipping|køber betaler|buyer pays/i.test(l));
  if (cond) lines.push(cond[1]);
  lines.push((SHIP_TXT[shipping] || SHIP_TXT.koeber)[lang]);
  return { titel, beskrivelse: lines.join('\n') };
}

async function writeListingsLocal(ident, draft = state, seen = []) {
  const P = window.LocalPrompts;
  const drafts = danishDrafts(ident, draft);
  const langs = platformLangs();
  if (!langs.length) return drafts;
  try {
    const item = { type: ident.itemType, product: ident.typeDa || ident.vare, brand: ident.maerke, model: ident.model, category: ident.kategori, facts: groundedFacts(ident).concat((ident.webSpecs || []).filter((s) => s.name && s.value).map((s) => `${s.name}: ${s.value}`)) };
    const text = await localAsk({
      system: P.LISTING_SYSTEM,
      prompt: P.listingPrompt({ item, notes: listingNotes(ident, draft), langs, seen }),
      maxTokens: 1200, temperature: 0.3,
    });
    const j = extractJson(text);
    const out = {};
    const map = { ebay: 'en', tradera: 'sv' };
    for (const [pf, l] of Object.entries(map)) {
      if (settings.platforms[pf] && j[l] && (j[l].title || j[l].titel)) {
        out[pf] = finishListing(j[l], l, draft.stand || state.stand, draft.shipping || settings.shipping);
        out[pf].beskrivelse = appendWebSpecs(out[pf].beskrivelse, ident, pf);
      }
    }
    if (!Object.keys(out).length) throw new ApiError('parse', 'Annoncerne kunne ikke læses. Prøv igen.');
    return orderedListings({ ...drafts, ...out });
  } catch (error) {
    error.drafts = drafts;
    throw error;
  }
}

async function runLocalIdentify() {
  running = true;
  const id = ++runId;
  state.steps = {};
  state.stepSet = 'localSee';
  go('working');
  const images = state.photos.map((p) => p.dataUrl);
  try {
    await account.check();
    setStep('ocr', 'active');
    const ocr = await runOcr();
    if (id !== runId) return;
    setStep('ocr', ocr ? 'done' : 'skipped');
    setStep('load', 'active');
    await ensureLocalLoaded();
    setStep('load', 'done');
    setStep('see', 'active');
    const ident = await identifyLocal(images, ocr);
    if (id !== runId) return;
    setStep('see', 'done');
    state.pendingIdent = ident;
    running = false;
    // Sikker på varen: kør automatisk videre. Usikker: lad brugeren rette først.
    if (!needsCheck(ident)) return runLocalPriceAndWrite(state.visualRequested);
    go('confirm');
  } catch (e) { if (id === runId) fail(e); }
}

async function runLocalPriceAndWrite(allowVisual = false) {
  if (running || !state.pendingIdent || !account.active) return;
  running = true;
  const id = ++runId;
  const ident = state.pendingIdent;
  state.steps = {};
  state.stepSet = 'localPrice';
  go('working');
  try {
    setStep('price', 'active');
    const rs = (await Promise.allSettled([research(ident, allowVisual)]))[0];
    if (id !== runId) return;
    if (rs.status === 'rejected' && rs.reason.kind === 'restricted') throw rs.reason;
    setStep('price', rs.status === 'fulfilled' ? 'done' : 'failed');
    setStep('write', 'active');
    const seen = rs.status === 'fulfilled' ? rs.value.comps.slice(0, 6).map((c) => c.titel) : [];
    const ls = (await Promise.allSettled([writeListingsLocal(ident, state, seen)]))[0];
    if (id !== runId) return;
    setStep('write', ls.status === 'fulfilled' ? 'done' : 'failed');
    showResult(buildResult(ident, rs, ls, { priceKind: 'udbudt' }));
  } catch (e) { if (id === runId) fail(e); }
}

function needsCheck(ident) {
  if (settings.confirmFirst) return true;
  if (ident.maerke && !['label', 'user'].includes(ident.fieldSource?.brand)) return true;
  if (ident.modelUnverified || ident.detailConflicts?.length || (ident.suggestedSize && !ident.details?.size)) return true;
  if (ident.itemType === 'vehicle') return true;
  if ((ident.missing || []).length) return true;
  const sure = ident.model ? ident.sikkerhed >= 0.6 || ident.fieldSource?.model === 'label' || (!ident.ocr && ident.modelOnLabel) : ident.sikkerhed >= 0.7;
  return !sure;
}

function modelWarnText(ident) {
  const fs = ident.fieldSource?.model;
  if (fs === 'label-approx') {
    return `På mærkaten står der ${ident.labelModelText}, men AI'en læste ${ident.modelCorrectedFrom || ident.model}. De ligner hinanden, men kan være to forskellige varianter. Tjek nummeret på varen, eller tag et nærbillede.`;
  }
  if (fs === 'label-only') {
    return `Tekstlæseren fandt ${ident.labelModelText} på mærkaten, men AI'en så ikke noget modelnummer. Tjek at det er rigtigt, eller tag et nærbillede.`;
  }
  if (fs === 'label-conflict') {
    return `Modstridende oplysninger på billederne (${ident.labelModelText}). Tjek venligst feltet herunder eller tag et nærbillede.`;
  }
  if (ident.itemType === 'clothing' || ident.itemType === 'shoes') {
    return 'Tag et nærbillede af størrelsesmærket for at sikre det korrekte annonceudkast.';
  }
  return `Robotten mener, det er ${ident.model}, men kunne ikke finde det i teksten på billederne. Tag et nærbillede af typeskiltet eller mærkaten, eller ret modellen herunder.`;
}

function modelField(ident, hint, updateQueries) {
  let prev = ident.model || '';
  return h('div', { class: 'field' },
    h('label', { for: 'c-model' }, 'Model'),
    h('input', { type: 'text', id: 'c-model', value: prev, oninput: (e) => {
      const next = e.target.value;
      if (prev && !ident.titleEdited && ident.vare.includes(prev)) {
        ident.vare = ident.vare.split(prev).join(next);
        const el = $('#c-name');
        if (el) el.value = ident.vare;
      }
      if (updateQueries) updateQueries(prev, next);
      if (next !== prev) ident.webSpecs = [];
      ident.model = next;
      ident.fieldSource ||= {};
      ident.fieldSource.model = next ? 'user' : 'none';
      prev = next;
    } }),
    hint ? h('span', { class: 'hint' }, hint) : null);
}

/* ---------- ret varen (lokal) ---------- */
function viewConfirm() {
  const ident = state.pendingIdent;
  if (!ident) return viewHome();
  const queries = { searchQuery: 'c-query', searchQueryDa: 'c-query-da' };
  const updateQueries = (prev, next) => {
    if (!prev) return;
    const pattern = prev.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const word = new RegExp('(^|[^\\p{L}\\p{N}])' + pattern + '(?![\\p{L}\\p{N}])', 'giu');
    for (const [key, id] of Object.entries(queries)) {
      if (ident.customSearch?.[key]) continue;
      ident[key] = String(ident[key] || '').replace(word, (_, prefix) => prefix + next).replace(/\s+/g, ' ').trim();
      const el = $('#' + id);
      if (el) el.value = ident[key];
    }
  };
  const field = (id, label, value, key, hint) => h('div', { class: 'field' },
    h('label', { for: id }, label),
    h('input', { type: 'text', id, value: value || '', oninput: (e) => {
      if (key === 'maerke') {
        ident.webSpecs = [];
        updateQueries(ident.maerke, e.target.value);
        ident.fieldSource ||= {};
        ident.fieldSource.brand = e.target.value ? 'user' : 'none';
      }
      ident[key] = e.target.value;
      if (key === 'vare') ident.titleEdited = true;
      if (queries[key]) { ident.customSearch ||= {}; ident.customSearch[key] = true; }
    } }),
    hint ? h('span', { class: 'hint' }, hint) : null);

  const detailFields = Object.entries(DETAIL_LABELS).flatMap(([key, label]) => {
    const value = ident.details?.[key] || '';
    const conflict = ident.detailConflicts?.includes(key);
    const hint = conflict ? 'Modstridende værdier på billederne. Ret feltet, hvis du kender værdien.' :
      key === 'size' && !value && ident.suggestedSize ? 'AI foreslog ' + ident.suggestedSize + '. Indtast værdien, hvis du kan bekræfte den.' :
        ident.fieldSource?.[key] === 'user' ? 'Fra dine oplysninger.' : 'Aflæst på mærkaten.';
    if (!value && !conflict && !(key === 'size' && ident.suggestedSize)) return [];
    return [h('div', { class: 'field' },
      h('label', { for: 'c-' + key }, label),
      h('input', { type: 'text', id: 'c-' + key, value, oninput: e => {
        ident.details ||= {}; ident.details[key] = e.target.value.trim();
        ident.fieldSource ||= {}; ident.fieldSource[key] = 'user';
        if (key === 'brand') ident.maerke = e.target.value.trim();
      } }),
      h('span', { class: 'hint' }, hint))];
  });

  const questions = (ident.missing || []).map((q, i) => h('div', { class: 'field' },
    h('label', { for: `c-q${i}` }, q),
    h('input', { type: 'text', id: `c-q${i}`, value: (ident.answers || {})[q] || '', placeholder: 'Skriv svaret, eller lad stå tomt', oninput: (e) => { ident.answers = ident.answers || {}; ident.answers[q] = e.target.value; } })));

  return [
    topBar({ left: h('button', { class: 'icon-btn', 'aria-label': 'Tilbage', onclick: () => go('home') }, icon('back'), 'Tilbage'), right: h('span', { class: 'bar-title' }, 'Er det rigtigt?') }),
    h('div', { class: 'stack' },
      h('div', { class: 'shots' }, state.photos.slice(0, 4).map((p, i) => h('div', { class: 'shot' }, h('img', { src: p.thumb, alt: `Billede ${i + 1}` })))),
      ident.itemType === 'vehicle' ? h('div', { class: 'notice warn' }, h('strong', {}, 'Køretøjer'), 'Prisen afhænger især af årgang og kilometer. Skriv dem herunder. Appen udfylder ikke DBA Motor og Bilbasen endnu, men du får tekst og prisforslag.') : null,
      field('c-name', 'Varen', ident.vare, 'vare'),
      field('c-brand', 'Mærke', ident.maerke, 'maerke', 'Lad stå tomt, hvis der ikke er noget mærke.'),
      ident.modelUnverified ? h('div', { class: 'notice warn', id: 'model-warn' }, h('strong', {}, 'Tjek modelnummeret'),
        modelWarnText(ident),
        state.photos.length < 4 ? h('button', { class: 'btn quiet small', id: 'btn-closeup', style: 'margin-top:10px', onclick: () => { state.rerunAfterPhoto = true; $('#file-camera').click(); } }, icon('plus'), 'Tag nærbillede og læs igen') : null) : null,
      modelField(ident, ident.fieldSource?.model === 'label'
        ? 'Læst ens af både tekstlæser og AI.'
        : ident.model ? 'Tjek det mod etiketten. Priserne findes ud fra modellen.' : 'Udfyld, hvis du kender den. Ellers bruges mærke og type.', updateQueries),
      ...detailFields,
      questions.length ? h('h2', { class: 'section-title' }, 'Robotten mangler') : null,
      ...questions,
      field('c-query', 'Søgeord (eBay)', ident.searchQuery, 'searchQuery'),
      field('c-query-da', 'Søgeord til manuelt opslag på DBA', ident.searchQueryDa, 'searchQueryDa'),
      state.photos.length ? visualChoice('c-visual', state.visualRequested) : null,
      (ident.ocr && ident.ocr.text) || ident.labelText ? h('details', { class: 'comps' }, h('summary', {}, 'Tekst, robotten læste på billedet'), h('p', { class: 'hint', style: 'padding:0 16px 12px;white-space:pre-wrap' }, (ident.ocr && ident.ocr.text) || ident.labelText)) : null,
      h('button', { class: 'btn go', id: 'btn-confirm', onclick: () => {
        ident.vare = String(ident.vare || '').trim(); ident.model = String(ident.model || '').trim(); ident.maerke = String(ident.maerke || '').trim();
        ident.searchQuery = (ident.searchQuery || [ident.maerke, ident.model].filter(Boolean).join(' ') || ident.vare).trim();
        ident.searchQueryDa = (ident.searchQueryDa || ident.searchQuery).trim();
        ident.modelUnverified = false;
        if (ident.fieldSource) ident.fieldSource.model = ident.model ? (ident.fieldSource.model === 'label' ? 'label' : 'user') : 'none';
        ident.soegeord = [ident.searchQuery, ident.searchQueryDa].filter(Boolean);
        const allowVisual = !!$('#c-visual')?.checked;
        if (isLocal()) runLocalPriceAndWrite(allowVisual); else { state.pendingIdent = null; runCloudContinue(ident, undefined, allowVisual); }
      } }, 'Find pris og skriv annonce')),
  ];
}

/* ---------- AI-model (lokal) ---------- */
function viewModel(intro = false) {
  const m = currentModel();
  const st = local.status;
  const out = [intro ? topBar({ title: 'Kom godt i gang' }) :
    topBar({ left: h('button', { class: 'icon-btn', 'aria-label': 'Tilbage', onclick: () => go(state.backFromModel || 'home') }, icon('back'), 'Tilbage'), right: h('span', { class: 'bar-title' }, 'AI-model') })];
  const body = h('div', { class: 'stack' });
  body.append(h('div', { class: 'notice' },
    h('strong', {}, 'Gratis AI – kun i Salgsrobot'),
    'Vælg den lille eller store model. Den hentes én gang og gemmes i appens private lager. Modellen bruges kun i Salgsassistent og læser de varefotos, du vælger. Med en lokal model kan du få genkendelse og annoncetekst uden en AI-nøgle.'));
  if (intro) body.append(h('p', { class: 'hint' }, 'Tag et billede, tjek annoncen, og åbn salgssiden. Første gang logger du selv ind hos fx DBA. Salgsassistent gemmer ikke dine loginoplysninger til salgssiden. Siden kan huske login med cookies. Prisopslag og billedkontrol kræver internet.'));
  if (!localAi()) {
    body.append(h('div', { class: 'notice warn' }, h('strong', {}, 'Kun i appen'), 'Den lokale AI-model kan kun hentes og bruges i appen på telefonen.'));
    out.push(body); return out;
  }
  body.append(h('div', { class: 'field' }, h('label', { for: 'm-pick' }, 'Model'),
    h('select', { id: 'm-pick', disabled: local.downloading, onchange: async (e) => { settings.localModel = e.target.value; saveSettings(); local.loaded = false; await refreshLocalStatus(); render(); } },
      Object.entries(MODELS).map(([k, d]) => h('option', { value: k, selected: settings.localModel === k }, `${d.label} (${gb(d.size)})`))),
    h('span', { class: 'hint' }, m.hint)));
  if (st && st.totalRam) body.append(h('p', { class: 'hint' }, `Telefonen har ${gb(st.totalRam)} RAM og ${gb(st.freeBytes)} fri plads.`));

  if (local.downloading) {
    const p = local.progress || { bytes: 0, total: m.size };
    body.append(
      h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Download af AI-model' }, h('div', { id: 'dl-bar', class: 'progress-bar', style: `width:${Math.min(100, (p.bytes / p.total) * 100).toFixed(1)}%` })),
      h('p', { class: 'hint', id: 'dl-txt' }, `${gb(p.bytes)} af ${gb(p.total)}`),
      h('p', { class: 'hint' }, 'Hold appen åben. Skærmen holdes tændt imens.'),
      h('button', { class: 'btn quiet', onclick: () => localAi().cancelDownload() }, 'Stop download'));
  } else if (modelReady()) {
    body.append(h('div', { class: 'notice' }, h('strong', {}, 'AI-modellen er klar'), local.loaded ? `Kører på ${local.backend === 'gpu' ? 'grafikchippen (hurtig)' : 'processoren'}.` : 'Den starter, når du laver den første annonce.'),
      h('button', { class: 'btn quiet', id: 'btn-delete-model', onclick: async () => { if (!confirm(`Slette AI-modellen og frigøre ${gb(m.size)}?`)) return; await localAi().deleteModel({ fileName: m.fileName }); local.loaded = false; await refreshLocalStatus(); render(); toast('AI-modellen er slettet'); } }, 'Slet modellen'));
  } else {
    const partial = st && st.partialBytes > 0;
    body.append(
      h('div', { class: 'notice' }, h('strong', {}, `Hent AI-modellen (${gb(m.size)})`), 'Den hentes én gang og kører derefter på telefonen uden nøgle og abonnement. Brug wifi.'),
      local.error ? h('div', { class: 'notice warn' }, h('strong', {}, 'Download stoppede'), local.error) : null,
      h('button', { class: 'btn go', id: 'btn-download', onclick: downloadModel }, partial ? `Fortsæt download (${gb(st.partialBytes)} hentet)` : 'Hent AI-model'));
  }
  if (intro && !local.downloading) {
    const complete = () => { onboarded = true; LS.set('sr.onboarded', true); go('home'); };
    if (modelReady()) body.append(h('button', { class: 'btn go', id: 'btn-onboard', onclick: () => {
      settings.provider = 'local';
      saveSettings();
      complete();
    } }, 'Fortsæt til kamera'));
    if (!isLocal()) body.append(h('button', { class: 'btn quiet', onclick: complete }, 'Fortsæt med min eksisterende sky-AI'));
  }
  out.push(body);
  return out;
}

function openModelScreen(from) { state.backFromModel = from; refreshLocalStatus().then(() => go('model')); }

/* ---------- fejl ---------- */
function viewError() {
  const e = state.error || new ApiError('unknown', 'Noget gik galt.');
  const needsSettings = ['auth', 'nokey', 'nomodel'].includes(e.kind);
  const needsModel = ['nomodelfile', 'loadfail'].includes(e.kind);
  const restricted = e.kind === 'restricted';
  return [
    topBar({ title: 'Det lykkedes ikke', left: h('button', { class: 'icon-btn', 'aria-label': 'Tilbage', onclick: () => go('home') }, icon('back'), 'Tilbage') }),
    h('div', { class: 'stack' },
      h('div', { class: 'notice warn' }, h('strong', {}, 'Robotten stoppede'), e.message),
      restricted ? h('button', { class: 'btn go', onclick: () => { state.photos = []; saveDraft(); go('home'); } }, 'Tag billede af en anden vare') : needsModel
        ? h('button', { class: 'btn go', onclick: () => openModelScreen('home') }, 'Åbn AI-model')
        : needsSettings
          ? h('button', { class: 'btn go', onclick: () => go('settings') }, 'Åbn indstillinger')
          : h('button', { class: 'btn go', onclick: () => (state.stepSet === 'localPrice' ? (running = false, runLocalPriceAndWrite()) : runPipeline()) }, 'Prøv igen'),
      e.detail ? h('p', { class: 'hint' }, 'Teknisk: ' + e.detail) : null,
      h('button', { class: 'btn quiet', onclick: async () => { try { await navigator.clipboard.writeText(errorReport()); toast('Fejlrapporten er kopieret'); } catch (x) { toast('Kunne ikke kopiere'); } } }, icon('copy'), 'Kopiér fejlrapport'),
      h('button', { class: 'btn quiet', onclick: () => go('home') }, 'Tilbage til billederne')),
  ];
}

/* ---------- resultat ---------- */
function setPrice(dkk, { tick = true } = {}) {
  const r = state.result;
  if (!r) return;
  r.priceDkk = Math.max(0, Math.round(dkk));
  r.userPriceEdited = true;
  const input = $('#price-input');
  if (input && document.activeElement !== input) input.value = r.priceDkk || '';
  const tag = $('.tag');
  if (tag && tick) { tag.classList.remove('tick'); void tag.offsetWidth; tag.classList.add('tick'); }
  const el = $('#panel-price');
  if (el) fillPanelPrice(el);
  persistResult();
}

function persistResult(result = state.result) {
  if (!result) return;
  const i = history.findIndex((x) => x.id === result.id);
  if (i >= 0) { history[i] = result; saveHistory(); }
}

function applyDraftEdit(result, platform, field, value) {
  result.listingEdits ||= Object.fromEntries(Object.entries(result.listings).map(([key, listing]) => [key, { ...listing }]));
  result.listingEdits[platform] ||= {};
  result.listingEdits[platform][field] = value;
  result.listings[platform][field] = value;
  persistResult(result);
}

function fillPanelPrice(el) {
  const r = state.result;
  if (!el || !r) return;
  const p = platformPrice(state.tab, r.priceDkk);
  el.textContent = r.priceDkk ? `Pris: ${p.main}` : 'Pris: Ikke valgt endnu';
}

function stepPrice(direction) {
  const r = state.result;
  const v = r.priceDkk || 0;
  const step = v < 200 ? 5 : v < 1000 ? 10 : v < 5000 ? 50 : 100;
  setPrice(Math.max(0, v + direction * step));
}

function viewResult() {
  const r = state.result;
  const out = [
    topBar({
      left: h('button', { class: 'icon-btn', id: 'btn-home', 'aria-label': 'Tilbage til forsiden', onclick: () => { state.photos = []; state.stand = ''; state.notes = ''; saveDraft(); go('home'); } }, icon('back'), 'Ny vare'),
      right: h('button', { class: 'icon-btn', 'aria-label': 'Indstillinger', onclick: () => go('settings') }, icon('gear')),
    }),
  ];

  out.push(h('h1', { class: 'item-name' }, r.name),
    h('p', { class: 'item-sub' }, [r.ident.kategori, r.stand || (state.stand || r.ident.stand_gaet)].filter(Boolean).join(' · ')));

  if (isLocal() && localAi()) {
    out.push(h('button', { class: 'btn quiet small', id: 'btn-fix', style: 'margin-top:10px', onclick: () => {
      state.pendingIdent = structuredClone(r.ident);
      if (state.photosFor !== r.id || !state.photos.length) state.photos = listingThumbs(r).map((t) => ({ dataUrl: t, thumb: t }));
      state.photosFor = null;
      state.stand = r.stand || '';
      state.notes = r.notes || '';
      saveDraft();
      saveDraftForm();
      go('confirm');
    } }, 'Forkert vare? Ret og søg igen'));
  }

  // prisskiltet
  const suggestion = () => r.stats ? niceDkk(strategyPrice(r.stats, r.strategy)) : 0;
  const suggestionText = h('span', { id: 'price-suggestion' }, suggestion() ? 'Forslag: ' + fmt(suggestion()) + ' kr.' : '');
  const priceInput = h('input', {
    id: 'price-input', class: 'tag-input', type: 'text', inputmode: 'numeric', 'aria-label': 'Pris i kroner', placeholder: '–',
    value: r.priceDkk || '',
    oninput: (e) => { const n = Number(e.target.value.replace(/\D/g, '')); e.target.value = n ? String(n) : ''; setPrice(n || 0, { tick: false }); },
  });
  out.push(h('section', { class: 'tag-wrap', 'aria-label': 'Salgspris' },
    h('div', { class: 'tag' },
      h('span', { class: 'tag-hole' }),
      h('div', { class: 'tag-shape' },
        h('div', { class: 'tag-body' }, h('div', { class: 'tag-label' }, 'Sælg til'),
          h('div', { class: 'tag-price' }, priceInput, h('span', { class: 'tag-cur' }, 'kr.'))))),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Prisstrategi' },
      Object.entries(STRATEGIES).map(([k, s]) => h('button', {
        'aria-pressed': String(r.strategy === k),
        onclick: () => {
          r.strategy = k;
          suggestionText.textContent = suggestion() ? 'Forslag: ' + fmt(suggestion()) + ' kr.' : '';
          persistResult(r);
          for (const b of document.querySelectorAll('.seg button')) b.setAttribute('aria-pressed', String(b.textContent === s.label));
        },
      }, s.label))),
    r.stats ? h('div', { class: 'row' }, suggestionText,
      h('button', { class: 'btn quiet small', id: 'btn-use-price', onclick: () => setPrice(suggestion()) }, 'Brug prisforslag')) : null,
    h('div', { class: 'row', style: 'width:100%' },
      h('button', { class: 'btn quiet small', 'aria-label': 'Sænk prisen', onclick: () => stepPrice(-1) }, '− Billigere'),
      h('button', { class: 'btn quiet small', 'aria-label': 'Hæv prisen', onclick: () => stepPrice(1) }, '+ Dyrere'))));

  // beviser for prisen
  if (r.stats) {
    const s = r.stats;
    out.push(h('p', { class: 'stats' },
      'Midtpris ', h('b', {}, `${fmt(s.median)} kr.`), ` af ${s.n} ${s.usedSold ? 'solgte' : 'annoncer'} · gennemsnit `, h('b', {}, `${fmt(s.mean)} kr.`),
      ` · fra ${fmt(s.min)} til ${fmt(s.max)} kr.`));
    if (s.n < 3) out.push(h('div', { class: 'notice warn', style: 'margin-top:10px' }, h('strong', {}, 'Få sammenligninger'), 'Prisen er et groft bud. Tjek listen herunder, før du bruger den.'));
  } else {
    out.push(h('div', { class: 'notice warn' }, h('strong', {}, 'Ingen priser fundet'),
      r.errors?.research || r.note || 'Skriv din egen pris på skiltet.'));
  }
  if (r.sources) {
    const names = { ebay: 'eBay', dba: 'DBA' };
    out.push(h('p', { class: 'stats' }, Object.entries(r.sources).map(([k, v]) => v.ok ? `${names[k] || k}: ${v.matched} af ${v.found} annoncer ${r.ident.model ? "var samme model" : "lignede din vare"}` : `${names[k] || k}: ${v.error}`).join(' · ') + '.'));
  }
  if (r.priceKind === 'udbudt' && r.stats) out.push(h('p', { class: 'stats' }, 'Udbudspriser: Priserne er fra annoncer til salg lige nu, ikke solgte varer. Solgte går typisk lidt billigere.'));
  if (r.nypris) out.push(h('p', { class: 'stats' }, `Ny pris: ca. ${fmt(r.nypris.pris)} ${r.nypris.valuta || ''}${r.nypris.kilde ? ' hos ' + r.nypris.kilde : ''}.`));
  if (r.note && r.stats) out.push(h('p', { class: 'stats' }, r.note));
  if (r.ident.webSpecs?.length) out.push(h('details', { class: 'comps' }, h('summary', {}, 'Produktdata med kilder'),
    h('ul', {}, r.ident.webSpecs.map(({ name, value, sources }) => h('li', {}, `${name}: ${value} · `,
      sources.map((url, i) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, `Kilde ${i + 1} `)))))));

  if (r.comps.length) {
    out.push(h('details', { class: 'comps' }, h('summary', {}, `Se de ${r.comps.length} sammenligninger`),
      h('ul', { class: 'comp-list' }, r.comps.map((c) => {
        const dkk = toDkk(c.pris, c.valuta);
        return h('li', { class: 'comp' },
          h('span', { class: 'comp-title' }, c.url ? h('a', { href: c.url, target: '_blank', rel: 'noopener' }, c.titel || c.kilde) : (c.titel || c.kilde)),
          h('span', { class: 'comp-price' }, `${fmt(c.pris)} ${c.valuta}`),
          h('span', { class: 'comp-meta' }, [c.kilde, c.type, c.stand,
            c.google ? 'Google fandt billedet' : c.match === 'visual' || c.visual ? 'Billedmatch' : c.match === 'similar' ? 'Lignende vare' : '',
            c.checkedAt ? 'Tjekket ' + new Date(c.checkedAt).toLocaleDateString('da-DK') : '',
            dkk ? `ca. ${fmt(dkk)} kr.` : ''].filter(Boolean).join(' · ')));
      }))));
  }
  const dbaQuery = r.ident.searchQueryDa || r.name;
  if (dbaQuery) out.push(h('a', { class: 'btn quiet small', href: 'https://www.dba.dk/recommerce/forsale/search?q=' + encodeURIComponent(dbaQuery),
    target: '_blank', rel: 'noopener noreferrer' }, 'Søg selv på DBA'));

  // Faner til salgssteder
  const wanted = Object.keys(PLATFORMS).filter((k) => r.listings[k]);
  if (wanted.length) {
    if (!r.listings[state.tab]) state.tab = wanted[0];
    out.push(h('button', { class: 'btn go', id: 'btn-publish-all', style: 'margin-top:22px', onclick: publishAll }, icon('out'), `Lav opslag på alle ${wanted.length} sider`));
    const tabs = h('div', { class: 'tabs', role: 'tablist' },
      ...wanted.map((k) => h('button', { class: 'tab' + (state.tab === k ? ' active' : ''), role: 'tab', 'aria-selected': state.tab === k, onclick: () => { state.tab = k; render(); } }, PLATFORMS[k].name)));
    out.push(tabs);
    out.push(listingPanel(state.tab));
    if (!r.errors?.listings) out.push(h('button', { class: 'btn quiet small', id: 'btn-regenerate-listings', onclick: regenerateListings }, 'Skriv udkastet igen'));
  }
  return out;
}

const PUB_ORDER = ['dba', 'gul', 'tradera', 'ebay'];

function listingThumbs(result) {
  if (Array.isArray(result.thumbs) && result.thumbs.length) return result.thumbs;
  return result.thumb ? [result.thumb] : [];
}

function publishData(pf) {
  const r = state.result;
  const l = r.listings[pf] || { titel: '', beskrivelse: '' };
  const images = (state.photosFor === r.id && state.photos.length)
    ? state.photos.map((p) => p.dataUrl)
    : listingThumbs(r);
  return {
    platform: pf,
    title: l.titel,
    description: l.beskrivelse,
    price: r.priceDkk || 0,
    priceSek: r.priceDkk ? Math.round(r.priceDkk / settings.rates.SEK / 10) * 10 : 0,
    priceForeign: r.priceDkk ? Math.round(r.priceDkk / settings.rates.USD) : 0,
    condition: r.stand || '',
    weightKg: r.ident.weightKg || 0,
    categoryHint: [r.ident.kategori, r.ident.typeDa || r.ident.product, r.ident.vare].filter(Boolean).join(' '),
    searchQuery: r.ident.searchQuery || r.ident.model || r.name,
    images,
  };
}

let publishing = false;
async function openPublisher(pf, site = window.Publishers?.SITES[pf], d = publishData(pf)) {
  const ai = localAi();
  if (!ai || typeof ai.openPublisher !== 'function') {
    window.open(site.url, '_blank');
    return;
  }
  await ai.openPublisher({ url: site.start, title: site.name, script: window.Publishers.script(pf, d) });
}

async function publish(platforms) {
  if (publishing) return;
  const r = state.result;
  const sites = window.Publishers && window.Publishers.SITES;
  if (!sites) return;
  const data = platforms.map((pf) => ({ pf, site: sites[pf], d: publishData(pf) })).filter((x) => x.site && r.listings[x.pf]);
  if (!data.length) return;
  const images = data[0].d.images;
  if (!images.length) { toast('Tag et nyt varefoto for at åbne salgssiden.'); return; }
  if (!window.confirm('Inden salgssiden åbnes, sender Salgsassistent varefotos til Google til sikkerhedskontrol. Fortsæt?')) return;
  publishing = true;
  const owner = account.id;
  try {
    toast('Tjekker varebilleder…');
    await checkImages(images);
    for (const { pf, site, d } of data) {
      if (account.id !== owner || state.result !== r) return;
      await account.check();
      if (account.id !== owner || state.result !== r) return;
      await openPublisher(pf, site, d);
    }
  } catch (e) {
    toast((e && e.message) || 'Salgssiden kunne ikke åbnes');
  } finally {
    publishing = false;
  }
}

function publishAll() {
  return publish(PUB_ORDER.filter((k) => state.result?.listings[k]));
}

function listingPanel(pf) {
  const r = state.result;
  const l = r.listings[pf] || { titel: '', beskrivelse: '' };
  const def = PLATFORMS[pf];
  const max = def.maxTitle;
  const counter = h('span', { class: 'counter' }, `${l.titel.length} / ${max}`);
  const updateCounter = (val) => {
    counter.textContent = `${val.length} / ${max}`;
    counter.classList.toggle('over', val.length > max);
  };
  updateCounter(l.titel);

  const priceEl = h('div', { class: 'panel-price', id: 'panel-price' });
  fillPanelPrice(priceEl);

  return h('section', { class: 'panel', role: 'tabpanel' },
    priceEl,
    h('div', { class: 'field' },
      h('label', { for: 'l-title' }, `Overskrift (${def.lang})`),
      h('textarea', { id: 'l-title', class: 'title-area', rows: '2', oninput: (e) => { applyDraftEdit(r, pf, 'titel', e.target.value); updateCounter(e.target.value); } }, l.titel),
      counter),
    h('button', { class: 'btn quiet', onclick: () => copy(l.titel, 'Overskriften') }, icon('copy'), 'Kopiér overskrift'),
    h('div', { class: 'field' },
      h('label', { for: 'l-desc' }, `Beskrivelse (${def.lang})`),
      h('textarea', { id: 'l-desc', oninput: (e) => { applyDraftEdit(r, pf, 'beskrivelse', e.target.value); } }, l.beskrivelse)),
    h('button', { class: 'btn quiet', onclick: () => copy(l.beskrivelse, 'Beskrivelsen') }, icon('copy'), 'Kopiér beskrivelse'),
    h('button', { class: 'btn quiet', onclick: () => copy(l.titel + '\n\n' + l.beskrivelse, 'Opslaget') }, icon('copy'), 'Kopiér opslag'),
    h('button', { class: 'btn go', id: 'btn-publish', onclick: () => publish([pf]) }, icon('out'), `Lav opslaget på ${def.name}`),
    h('p', { class: 'hint' }, 'Første gang logger du selv ind på salgssiden. Appen gemmer ikke dine brugernavne eller adgangskoder; siden kan huske login med cookies. Du kontrollerer og udgiver selv annoncen.'));
}

const regeneratingDrafts = new WeakSet();
async function regenerateListings() {
  const r = state.result;
  if (!r || regeneratingDrafts.has(r)) return;
  regeneratingDrafts.add(r);
  try {
    toast('Skriver annoncerne…');
    const draft = { stand: r.stand, notes: r.notes || '', shipping: r.shipping || settings.shipping };
    if (isLocal() && platformLangs().length) await ensureLocalLoaded();
    const generated = await (isLocal() ? writeListingsLocal(r.ident, draft) : writeListings(r.ident, draft));
    const edits = r.listingEdits || r.listings;
    for (const [key, fields] of Object.entries(edits)) {
      generated[key] = { ...r.listings[key], ...generated[key], ...fields };
    }
    r.listings = orderedListings(generated);
    r.errors ||= {};
    r.errors.listings = '';
    persistResult(r);
    if (state.result === r && screen === 'result') {
      render();
      toast('Udkastet er opdateret');
    }
  } catch (e) {
    if (state.result === r && screen === 'result') toast(e.message || 'Det lykkedes ikke. Prøv igen.');
  } finally {
    regeneratingDrafts.delete(r);
  }
}

function appendWebSpecs(description, ident, platform) {
  const specs = (ident.webSpecs || []).filter((s) => s.name && s.value);
  if (!specs.length) return description;
  const lines = specs.map((s) => `${s.name}: ${s.value}`);
  const heading = platform === 'ebay' ? 'Specifications:' : 'Specifikationer:';
  return description + `\n\n${heading}\n` + lines.join('\n');
}

function copy(text, label) {
  navigator.clipboard.writeText(text).then(
    () => toast(`${label} er kopieret`),
    () => toast('Kunne ikke kopiere. Vælg teksten manuelt.'),
  );
}

function buildResult(ident, rs, ls, extra) {
  const comps = rs.status === 'fulfilled' ? rs.value.comps : [];
  const target = targetCondition(ident);
  const stats = computeStats(comps, target);
  const strategy = settings.strategy;

  return {
    id: 'r' + Date.now(),
    ts: Date.now(),
    thumb: state.photos[0].thumb,
    thumbs: state.photos.map((p) => p.thumb),
    name: ident.vare,
    stand: state.stand,
    notes: state.notes,
    shipping: settings.shipping,
    ident, target, comps, stats, strategy, priceDkk: 0,
    listingEdits: {},
    nypris: rs.status === 'fulfilled' ? (rs.value.nypris || null) : null,
    note: rs.status === 'fulfilled' ? (rs.value.note || '') : '',
    sources: rs.status === 'fulfilled' ? (rs.value.sources || null) : null,
    priceKind: extra && extra.priceKind,
    listings: ls.status === 'fulfilled' ? ls.value : ls.reason?.drafts || {},
    errors: {
      research: rs.status === 'rejected' ? (rs.reason.message || 'Prissøgningen fejlede.') : '',
      listings: ls.status === 'rejected' ? (ls.reason.message || 'Annoncerne kunne ikke skrives.') : '',
    },
  };
}

function showResult(result) {
  state.result = result;
  state.photosFor = result.id;
  state.tab = Object.keys(result.listings)[0] || 'ebay';
  history.unshift(result);
  history = history.slice(0, 30);
  saveHistory();
  running = false;
  go('result');
}

/* ---------- indstillinger ---------- */
function viewSettings() {
  const p = settings.provider;
  const section = (title, ...kids) => h('div', { class: 'settings-section' }, h('h2', { class: 'section-title' }, title), ...kids);
  const field = (label, input, hint) => h('div', { class: 'field' }, h('label', {}, label), input, hint ? h('span', { class: 'hint' }, hint) : null);

  const providerField = field('Hvem skal finde priser og skrive tekst?',
    h('select', { id: 's-provider', onchange: (e) => { settings.provider = e.target.value; saveSettings(); render(); } },
      h('option', { value: 'local', selected: p === 'local' }, 'Lokal på telefonen (gratis) – anbefalet'),
      h('option', { value: 'anthropic', selected: p === 'anthropic' }, 'Anthropic (Claude) med API-nøgle'),
      h('option', { value: 'openai', selected: p === 'openai' }, 'OpenAI-kompatibel (fx OpenRouter)')),
    p === 'local' ? 'AI-modellen kører på telefonen. Prisopslag bruger eBay.' : 'Vælg en model, der kan se billeder. Priser hentes separat fra eBay.');

  let aiFields;
  if (p === 'local') {
    aiFields = [
      h('button', { class: 'btn quiet', id: 'btn-open-model', onclick: () => openModelScreen('settings') },
        modelReady() ? `AI-model (${currentModel().label}) – klar` : 'Hent AI-modellen'),
      field('Brug grafikchippen (GPU)',
        h('label', { class: 'checkbox' },
          h('input', { type: 'checkbox', checked: settings.preferGpu !== false, onchange: (e) => { settings.preferGpu = e.target.checked; saveSettings(); local.loaded = false; } }),
          'Hurtigere, men virker ikke på alle telefoner. Slå fra, hvis appen fryser under analyse.')),
    ];
  } else if (p === 'anthropic') {
    aiFields = [
      field('Anthropic API-nøgle',
        h('input', { type: 'password', id: 's-anthropic-key', value: settings.anthropic.key, placeholder: 'sk-ant-...', oninput: (e) => { settings.anthropic.key = e.target.value.trim(); saveSettings(); } })),
      field('Model',
        h('input', { type: 'text', id: 's-anthropic-model', value: settings.anthropic.model, oninput: (e) => { settings.anthropic.model = e.target.value.trim(); saveSettings(); } }),
        'claude-sonnet-5-5 er hurtig og god til priser.'),
      h('button', { class: 'btn quiet', id: 'btn-test', onclick: testConnection }, 'Test forbindelsen'),
    ];
  } else {
    aiFields = [
      field('API-nøgle',
        h('input', { type: 'password', id: 's-openai-key', value: settings.openai.key, placeholder: 'sk-...', oninput: (e) => { settings.openai.key = e.target.value.trim(); saveSettings(); } })),
      field('Adresse (Base URL)',
        h('input', { type: 'text', id: 's-openai-base', value: settings.openai.baseUrl, oninput: (e) => { settings.openai.baseUrl = e.target.value.trim(); saveSettings(); } }),
        'Brug https://openrouter.ai/api/v1 eller din egen server.'),
      field('Model',
        h('input', { type: 'text', id: 's-openai-model', value: settings.openai.model, placeholder: 'google/gemini-flash-1.5-exp', oninput: (e) => { settings.openai.model = e.target.value.trim(); saveSettings(); } }),
        'Skal kunne se billeder.'),
      h('button', { class: 'btn quiet', id: 'btn-test', onclick: testConnection }, 'Test forbindelsen'),
    ];
  }

  const platforms = section('Hvor vil du sælge?',
    ...Object.entries(PLATFORMS).map(([k, d]) => h('label', { class: 'checkbox' },
      h('input', { type: 'checkbox', checked: !!settings.platforms[k], onchange: (e) => { settings.platforms[k] = e.target.checked; saveSettings(); } }),
      d.name)));

  const strategy = section('Pris',
    field('Standard-strategi',
      h('select', { onchange: (e) => { settings.strategy = e.target.value; saveSettings(); } },
        ...Object.entries(STRATEGIES).map(([k, d]) => h('option', { value: k, selected: settings.strategy === k }, `${d.label} (${d.hint})`)))),
    field('Fragt',
      h('select', { onchange: (e) => { settings.shipping = e.target.value; saveSettings(); } },
        ...Object.entries(SHIPPING).map(([k, l]) => h('option', { value: k, selected: settings.shipping === k }, l)))),
    field('Spørg altid før pris og annonce',
      h('label', { class: 'checkbox' },
        h('input', { type: 'checkbox', checked: !!settings.confirmFirst, onchange: (e) => { settings.confirmFirst = e.target.checked; saveSettings(); } }),
        'Vis fundet mærke og model og lad mig svare på manglende oplysninger')));

  return [
    topBar({ left: h('button', { class: 'icon-btn', 'aria-label': 'Tilbage', onclick: () => go(state.backFromSettings || 'home') }, icon('back'), 'Tilbage'), right: h('span', { class: 'bar-title' }, 'Indstillinger') }),
    h('div', { class: 'stack' },
      section('AI-tjeneste', providerField, ...aiFields),
      strategy,
      platforms,
      section('Fejllog og historik',
        h('pre', { class: 'hint', style: 'white-space:pre-wrap;font-size:12px;max-height:240px;overflow:auto' }, errorReport()),
        h('button', { class: 'btn quiet small', onclick: async () => { try { await navigator.clipboard.writeText(errorReport()); toast('Fejlloggen er kopieret'); } catch (x) { toast('Kunne ikke kopiere'); } } }, 'Kopiér fejllog')),
      localAi() && localAi().resetEngine ? h('button', { class: 'btn quiet', onclick: async () => { await localAi().resetEngine(); local.loaded = false; toast('AI-motoren er nulstillet'); } }, 'Nulstil AI-motoren') : null,
      h('button', { class: 'btn quiet', id: 'btn-clear', onclick: () => { if (confirm('Slette alle gemte varer på telefonen?')) { history = []; saveHistory(); toast('Historikken er ryddet'); } } }, 'Ryd historik'),
      h('button', { class: 'btn quiet', id: 'btn-logout', onclick: () => account.logout().catch(() => toast('Appen er låst. Serverens session udløber automatisk.')) }, 'Log ud af Salgsassistent')),
  ];
}

async function testConnection() {
  toast('Tester forbindelse…');
  try {
    const reply = await ask({ system: 'Svar kun med OK', prompt: 'Sig OK', maxTokens: 10 });
    if (/ok/i.test(reply)) toast('Forbindelsen virker');
    else toast('Forbindelse OK, men svaret var uventet: ' + reply.slice(0, 60));
  } catch (e) {
    toast(e.message || 'Forbindelsen fejlede');
  }
}

/* =====================================================================
   Brugerflade: visninger (views)
   ===================================================================== */
let screen = 'home';
const screenStack = ['home'];

function go(name) {
  if (name !== screen) {
    if (name === 'settings' && screen !== 'settings') state.backFromSettings = screen;
    screenStack.push(name);
    screen = name;
    render();
  }
}

function goBack() {
  if (screenStack.length > 1) {
    screenStack.pop();
    screen = screenStack[screenStack.length - 1];
  } else {
    screen = 'home';
  }
  render();
}

function topBar({ left, right, title }) {
  return h('header', { class: 'top-bar' },
    left || h('span'),
    title ? h('span', { class: 'bar-title' }, title) : h('span'),
    right || h('span'));
}

function visualChoice(id, checked) {
  return h('div', { class: 'field' },
    h('label', { class: 'checkbox', for: id },
      h('input', { type: 'checkbox', id, checked, onchange: (e) => { state.visualRequested = e.target.checked; } }),
      'Søg også med foto på eBay (bruger billedgodkendelse)'));
}

/* ---------- forside ---------- */
function viewHome() {
  const needsKey = isLocal() ? !modelReady() : !settings[settings.provider]?.key;
  const out = [
    topBar({
      left: h('span', { class: 'logo' }, 'Salgsrobot'),
      right: h('button', { class: 'icon-btn', id: 'btn-settings', 'aria-label': 'Indstillinger', onclick: () => { state.backFromSettings = 'home'; go('settings'); } }, icon('gear')),
    }),
  ];

  const body = h('div', { class: 'stack' });

  if (needsKey && isLocal()) {
    body.append(h('div', { class: 'notice warn' },
      h('strong', {}, local.downloading ? 'AI-modellen hentes' : 'Hent AI-modellen for at starte'),
      h('span', {}, `Første gang: Vælg en af de to gratis AI-modeller og hent den på wifi (${gb(currentModel().size)}). Modellen gemmes kun i appen og analyserer de varebilleder, du selv vælger. `),
      h('button', { class: 'btn small quiet', id: 'btn-open-model', style: 'margin-top:10px', onclick: () => openModelScreen('home') }, local.downloading ? 'Se download' : 'Hent AI-model')));
  } else if (needsKey) {
    body.append(h('div', { class: 'notice warn' },
      h('strong', {}, 'Mangler opsætning'),
      `Du har valgt ${settings.provider === 'anthropic' ? 'Anthropic' : 'OpenAI'}, men mangler en API-nøgle.`,
      h('button', { class: 'btn quiet small', style: 'margin-top:8px', onclick: () => go('settings') }, 'Åbn indstillinger')));
  }

  // Billedvælger
  const shots = h('div', { class: 'shots' });
  state.photos.forEach((photo, idx) => {
    shots.append(h('div', { class: 'shot' },
      h('img', { src: photo.thumb, alt: `Billede ${idx + 1}` }),
      h('button', { class: 'shot-del', 'aria-label': 'Fjern billede', onclick: () => {
        clearTimeout(autoRunTimer);
        state.photos.splice(idx, 1);
        saveDraft();
        render();
      } }, '×')));
  });

  if (state.photos.length < 4) {
    shots.append(h('button', { class: 'shot-add', id: 'btn-camera', onclick: () => $('#file-camera').click() }, icon('camera'), h('span', {}, 'Kamera')));
    shots.append(h('button', { class: 'shot-add', id: 'btn-gallery', onclick: () => $('#file-gallery').click() }, icon('image'), h('span', {}, 'Galleri')));
  }
  body.append(shots);

  const canRun = state.photos.length > 0 && !needsKey;

  body.append(
    h('div', { class: 'field' },
      h('label', { for: 'f-stand' }, 'Stand (valgfrit)'),
      h('select', { id: 'f-stand', onchange: (e) => { state.stand = e.target.value; saveDraftForm(); } },
        STAND.map((s) => h('option', { value: s, selected: state.stand === s }, s || 'Vælg stand…')))),
    h('div', { class: 'field' },
      h('label', { for: 'f-notes' }, 'Egne noter (valgfrit)'),
      h('textarea', { id: 'f-notes', rows: '2', placeholder: 'Fx: kvittering haves, brugt 2 gange, lille ridse foran…', oninput: (e) => { state.notes = e.target.value; saveDraftForm(); } }, state.notes)),
    visualChoice('home-visual', state.visualRequested),
    h('button', { class: 'btn go', id: 'btn-run', disabled: !canRun, onclick: () => { clearTimeout(autoRunTimer); runPipeline(); } }, icon('out'), 'Start salgsrobot'),
    h('p', { class: 'hint', style: 'text-align:center' }, 'Et foto er nok. Tag gerne mærke eller typeskilt med.'));

  out.push(body);

  // Historik
  if (history.length) {
    out.push(h('h2', { class: 'section-title' }, 'Seneste varer'),
      h('div', { class: 'hist history-list' }, history.slice(0, 10).map((it) =>
        h('button', { class: 'hist-item history-item', onclick: () => openHistory(it.id) },
          it.thumb ? h('img', { class: 'history-thumb', src: it.thumb, alt: '' }) : h('div', { class: 'history-thumb' }),
          h('span', { class: 'history-info' },
            h('span', { class: 'hist-name history-name' }, it.name),
            h('span', { class: 'hist-date history-meta' }, new Date(it.ts).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' }))),
          h('span', { class: 'hist-price' }, it.priceDkk ? `${fmt(it.priceDkk)} kr.` : '–')))));
  }

  return out;
}

function openHistory(id) {
  const it = history.find((x) => x.id === id);
  if (!it) return;
  state.result = it;
  state.tab = Object.keys(it.listings || {})[0] || 'ebay';
  go('result');
}

/* ---------- arbejder (working) ---------- */
function viewWorking() {
  const steps = state.stepSet === 'cloud'
    ? [
        ['ocr', '1. Læser tekst på mærkater (offline på telefonen)'],
        ['see', '2. Billedgenkendelse (ser varen, mærke og model)'],
        ['price', '3. Prissøgning (finder lignende annoncer)'],
        ['write', '4. Skriver salgsannoncer på dansk og engelsk'],
      ]
    : state.stepSet === 'localSee'
      ? [
          ['ocr', '1. Læser tekst på mærkater (offline)'],
          ['load', '2. Starter AI-modellen på telefonen'],
          ['see', '3. Finder varen, mærke og model'],
        ]
      : [
          ['price', '1. Finder priser på eBay og DBA'],
          ['write', '2. Skriver salgsannoncer på telefonen'],
        ];

  return [
    topBar({ title: 'Arbejder…' }),
    h('div', { class: 'stack' },
      h('div', { class: 'steps' },
        ...steps.map(([id, label]) => h('div', { class: 'step ' + (state.steps[id] || 'pending'), id: 'step-' + id },
          h('span', { class: 'step-bullet' }),
          h('span', { class: 'step-label' }, label),
          h('span', { class: 'step-status' }, (state.steps[id] === 'active' ? 'Kører…' : state.steps[id] === 'done' ? 'Færdig' : ''))))),
      h('button', { class: 'btn quiet', id: 'btn-stop', onclick: stopRun }, 'Stop')),
  ];
}

/* ---------- login ---------- */
const login = { ready: false, busy: false, message: '' };

async function loginAction(action) {
  if (login.busy) return;
  login.message = '';
  login.busy = true;
  render();
  try {
    if (action === 'finish') onLogin(await account.finish());
    else if (action === 'open') await account.open();
    else await account.start();
  } catch (e) {
    login.message = e.status === 409 ? 'Login er ikke færdigt eller er udløbet. Tjek browseren, eller start login igen.' :
      e.status === 429 ? 'Der er prøvet for mange gange. Vent lidt og prøv igen.' : (e.message || 'Login kunne ikke gennemføres');
  } finally {
    login.busy = false;
    render();
  }
}

function onLogin(id) {
  let legacyOwner;
  try {
    legacyOwner = localStorage.getItem('sr.legacyOwner');
    if (!legacyOwner) {
      localStorage.setItem('sr.legacyOwner', id);
      legacyOwner = id;
    }
  } catch { /* local storage is unavailable */ }
  storagePrefix = legacyOwner === id ? '' : id + '.';
  settings = mergeDeep(DEFAULTS, LS.get('sr.settings', {}));
  history = LS.get('sr.history', []);
  const savedDraft = LS.get('sr.draft', []) || [];
  state.photos = Array.isArray(savedDraft) ? savedDraft : Array.isArray(savedDraft.photos) ? savedDraft.photos : [];
  draftRevision = Number.isSafeInteger(savedDraft.revision) ? savedDraft.revision : 0;
  const savedForm = LS.get('sr.draft-form', {}) || {};
  state.stand = STAND.includes(savedForm.stand) ? savedForm.stand : '';
  state.notes = typeof savedForm.notes === 'string' ? savedForm.notes : '';
  draftReady = restoreDraft(state.photos);
  onboarded = LS.get('sr.onboarded', false);
  screen = 'home';
  if (localAi()) refreshLocalStatus().then(render);
}

function viewLogin() {
  return [
    topBar({ title: 'Salgsassistent' }),
    h('div', { class: 'stack', id: 'login-screen' },
      h('div', { class: 'notice' }, h('strong', {}, 'Log ind for at komme i gang'),
        'Login åbner i din browser. Brug din egen konto hos loginudbyderen. Du logger separat ind på DBA, eBay og andre salgssider.'),
      login.message ? h('p', { class: 'hint', role: 'status' }, login.message) : null,
      account.pending ? h('div', { class: 'notice' }, h('strong', { id: 'login-pairing' }, account.pairing),
        'Indtast koden i din browser. Brug kun koden fra din egen app.') : null,
      account.pending ? h('button', { class: 'btn go', id: 'btn-login-open', disabled: login.busy, onclick: () => loginAction('open') }, 'Åbn browseren') : null,
      account.pending ? h('button', { class: 'btn quiet', id: 'btn-login-finish', disabled: login.busy, onclick: () => loginAction('finish') }, 'Jeg har logget ind') : null,
      h('button', { class: account.pending ? 'btn quiet' : 'btn go', id: 'btn-login', disabled: !login.ready || login.busy, onclick: () => loginAction('start') },
        account.pending ? 'Start login igen' : 'Start login')),
  ];
}

window.addEventListener('salgs:locked', () => {
  localAi()?.closePublisherWindow?.().catch(() => {});
  runId++;
  running = false;
  storagePrefix = null;
  settings = mergeDeep(DEFAULTS, {});
  history = [];
  Object.assign(state, { photos: [], stand: '', notes: '', result: null, pendingIdent: null, photosFor: null, error: null, steps: {} });
  state.visualRequested = false;
  onboarded = false;
  screen = 'home';
  login.message = 'Log ind for at fortsætte.';
  render();
});

let onboarded = false;

/* ---------- render ---------- */
function render() {
  const rootEl = $('#app');
  if (!rootEl) return;
  rootEl.replaceChildren();

  if (!account.active) {
    rootEl.append(...viewLogin());
    return;
  }
  if (!onboarded) {
    rootEl.append(...viewModel(true));
    return;
  }

  let nodes;
  if (screen === 'home') nodes = viewHome();
  else if (screen === 'working') nodes = viewWorking();
  else if (screen === 'confirm') nodes = viewConfirm();
  else if (screen === 'result') nodes = viewResult();
  else if (screen === 'settings') nodes = viewSettings();
  else if (screen === 'model') nodes = viewModel(false);
  else if (screen === 'error') nodes = viewError();
  else nodes = viewHome();

  rootEl.append(...nodes);
}

/* ---------- Android tilbage-knap ---------- */
document.addEventListener('backbutton', (e) => {
  e.preventDefault();
  if (screen === 'home') {
    const cap = window.capacitorExports;
    if (cap && cap.App && cap.App.exitApp) cap.App.exitApp();
  } else if (screen === 'working') {
    stopRun();
  } else {
    goBack();
  }
});

/* ---------- start ---------- */
$('#file-camera').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
$('#file-gallery').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
render();

account.initialize().then((ready) => {
  login.ready = ready;
  if (!ready) login.message = 'Loginserveren er ikke sat op i denne udgave.';
  if (account.active) onLogin(account.id);
  render();
}).catch(() => {
  login.message = 'Login kunne ikke åbnes.';
  render();
});
