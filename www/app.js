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
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* Selvopdatering: kun Test-appen, via Firebase App Distribution (se docs/TEST-APP-OPDATERING.md). */
const appUpdate = (() => {
  const cap = window.capacitorExports;
  return cap && cap.Capacitor && cap.Capacitor.isNativePlatform && cap.Capacitor.isNativePlatform() ? cap.registerPlugin('AppUpdate') : null;
})();
let updateInfo = { enabled: false };
async function runUpdate(btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Søger efter opdatering…'; }
  try {
    await appUpdate.update(); // ved ny version: Android henter, viser "Installer", og appen genstarter i den nye version
    if (btn) toast('Du har den nyeste version');
  } catch (e) {
    if (btn) toast((e && e.message) || 'Opdateringen lykkedes ikke'); // automatisk tjek ved start er tavst
  } finally { if (btn) { btn.disabled = false; btn.textContent = 'Søg efter opdatering'; } }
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
  ratesAt: '',        // dato for kurserne ('' = indbyggede ca.-kurser)
  ratesSource: '',    // fx 'exchangerate-api.com'
  ratesFetchedAt: '', // sidste vellykkede hentning (højst én gang om dagen)
};

function mergeDeep(base, extra) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') out[k] = mergeDeep(base[k], v);
    else out[k] = v;
  }
  return out;
}

const storedSettings = LS.get('sr.settings', {});
let settings = mergeDeep(DEFAULTS, storedSettings && typeof storedSettings === 'object' && !Array.isArray(storedSettings) ? storedSettings : {});
// Beskyt mod korrupte gemte data: historikken skal være en liste af varer med id.
let history = (Array.isArray(LS.get('sr.history', [])) ? LS.get('sr.history', []) : []).filter((it) => it && typeof it === 'object' && it.id);
const saveSettings = () => LS.set('sr.settings', settings);
// Historikken indeholder billeder og kan være stor. At skrive den ved hvert
// tastetryk giver jank på telefonen, så skrivningen debounce'es og flushes
// øjeblikkeligt når siden forlades (pagehide), så intet går tabt ved reload/luk.
let saveHistoryTimer = null;
function flushSaveHistory() {
  clearTimeout(saveHistoryTimer);
  saveHistoryTimer = null;
  LS.set('sr.history', history);
}
function saveHistory() {
  clearTimeout(saveHistoryTimer);
  saveHistoryTimer = setTimeout(flushSaveHistory, 400);
}
window.addEventListener('pagehide', flushSaveHistory);
// Android sender ikke altid pagehide, når systemet dræber appen i baggrunden.
// Flush også når appen bliver skjult, så en ændring lige før den lægges væk ikke går tabt.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSaveHistory(); });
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
// Med 4+ sammenligninger bruges selve prislejet (nederste/øverste fjerdedel). Med færre: midtpris -/+ 10 %.
function strategyPrice(stats, key) {
  const st = STRATEGIES[key] || STRATEGIES.marked;
  if (key === 'marked' || stats.n < 4) return stats.median * st.factor;
  return key === 'under' ? stats.q1 : stats.q3;
}
function resultStrategyPrice(r, key) {
  if (r.previewQuote) {
    const field = key === 'under' ? 'low' : key === 'over' ? 'high' : 'suggested';
    return toDkk(r.previewQuote[field], r.previewQuote.currency);
  }
  return r.stats ? strategyPrice(r.stats, key) : null;
}
const SHIPPING = {
  koeber: 'Køber betaler fragt',
  delt: 'Fragten deles',
  gratis: 'Jeg betaler fragten',
};
const STAND = ['', 'Ny', 'Som ny', 'Brugt, god stand', 'Brugt, slidt', 'Defekt eller til reservedele'];

/* ---------- tilstand ---------- */
const state = {
  photos: [],       // { dataUrl, thumb }
  stand: '',
  notes: '',
  result: null,
  tab: 'ebay',
  pendingIdent: null,
  steps: {},
};

/* =====================================================================
   Billeder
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

let draftReady = Promise.resolve();
let draftWrites = Promise.resolve();
let draftRevision = 0;

async function addFiles(fileList, { camera = false, rerun = false } = {}) {
  if (!account.active || !onboarded) return;
  const owner = account.id;
  // Camera providers can return a readable image without a MIME type.
  const files = [...fileList].filter(f => camera || f.type.startsWith('image/'));
  await draftReady;
  if (!account.active || owner !== account.id) return;
  const photos = state.photos;
  const sameDraft = () => account.active && owner === account.id && state.photos === photos;
  let added = false;
  for (const f of files) {
    if (photos.length >= 4) { toast('Højst 4 billeder pr. vare.'); break; }
    try {
      const bmp = await loadBitmap(f);
      try {
        if (!sameDraft()) return;
        if (photos.length >= 4) { toast('Højst 4 billeder pr. vare.'); break; }
        photos.push({ dataUrl: drawScaled(bmp, 1024, 0.85),
          ocrUrl: drawScaled(bmp, 2560, 0.92), thumb: drawScaled(bmp, 160, 0.6) });
        added = true;
      } finally {
        bmp.close?.();
      }
    } catch (e) {
      if (!sameDraft()) return;
      toast('Billedet kunne ikke læses. Prøv et andet.');
    }
  }
  if (!added) return;
  await saveDraft();
  if (!sameDraft()) return;
  // Nærbillede taget fra "Tjek modelnummeret": læs varen igen med det nye billede.
  if (rerun) { state.pendingIdent = null; running = false; return runPipeline(); }
  render();
}
function saveDraft() {
  const photos = [...state.photos];
  const low = photos.map(({ dataUrl, thumb }) => ({ dataUrl, thumb }));
  const revision = draftRevision = Math.max(Date.now(), draftRevision + 1);
  const lowSaved = LS.set('sr.draft', { revision, photos: low });
  const draftKey = account?.id ? 'draft-' + account.id : 'current';
  draftWrites = draftWrites.then(() => window.DraftPictures?.write({ revision, photos }, draftKey)).catch(() => {
    if (!lowSaved) toast('Kladden kunne ikke gemmes på telefonen.');
  });
  // Show the preview as soon as the recoverable copy has been saved.
  return lowSaved ? Promise.resolve() : draftWrites;
}

async function restoreDraft(photos) {
  try {
    const draftKey = account?.id ? 'draft-' + account.id : 'current';
    const stored = await window.DraftPictures?.read(draftKey);
    if (!stored || !Number.isSafeInteger(stored.revision) || !Array.isArray(stored.photos) || state.photos !== photos || stored.revision < draftRevision) return;
    draftRevision = stored.revision;
    state.photos = stored.photos;
    if (screen === 'home') render();
  } catch { /* Behold lavopløsningskopien, hvis IndexedDB ikke er klar. */ }
}

function logError(step, err) {
  try {
    const list = LS.get('sr.errors', []);
    list.unshift({ t: new Date().toISOString(), step, kind: (err && err.kind) || '', msg: String((err && (err.detail || err.message)) || err).slice(0, 600), provider: settings.provider, backend: (typeof local !== 'undefined' && local.backend) || '' });
    LS.set('sr.errors', list.slice(0, 30));
  } catch (e) { /* fejllog må aldrig selv give fejl */ }
}
function errorReport() {
  const raw = LS.get('sr.errors', []);
  const list = Array.isArray(raw) ? raw : [];
  return ['AI Salgs Agent fejlrapport', navigator.userAgent, ...list.map((e) => `${e.t} | ${e.step} | ${e.provider}/${e.backend} | ${e.kind} | ${e.msg}`)].join('\n');
}

class ApiError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

async function httpJson(url, opts) {
  let res;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 120000);
  try { res = await fetch(url, { ...opts, signal: ctl.signal }); }
  catch (e) {
    clearTimeout(timer);
    if (e && e.name === 'AbortError') throw new ApiError('timeout', 'AI-tjenesten svarede ikke inden for 2 minutter. Prøv igen.'); throw new ApiError('network', 'Der er ingen forbindelse til AI-tjenesten. Tjek netværket og prøv igen.'); }
  const text = await res.text();
  clearTimeout(timer);
  let data = null;
  try { data = JSON.parse(text); } catch (e) { /* ikke JSON */ }
  if (!res.ok) {
    const detail = (data && (data.error?.message || (typeof data.error === 'string' ? data.error : ''))) || text.slice(0, 160);
    if (res.status === 401 || res.status === 403) throw new ApiError('auth', 'API-nøglen blev afvist. Tjek nøglen i Indstillinger.');
    if (res.status === 429) throw new ApiError('rate', 'Du har ramt en grænse hos AI-tjenesten. Vent lidt og prøv igen.');
    throw new ApiError('http', `AI-tjenesten svarede med fejl ${res.status}. ${detail}`);
  }
  if (!data) throw new ApiError('parse', 'AI-tjenesten gav et svar, der ikke kunne læses.');
  return data;
}

async function askAnthropic({ system, images, text, search, maxTokens }) {
  const c = settings.anthropic;
  if (!c.key) throw new ApiError('nokey', 'Der mangler en API-nøgle. Indsæt den i Indstillinger.');
  const content = [
    ...images.map((d) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: d.split(',')[1] } })),
    { type: 'text', text },
  ];
  const messages = [{ role: 'user', content }];
  const body = { model: c.model, max_tokens: maxTokens || 2000, system };
  if (search) body.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }];
  const url = c.baseUrl.replace(/\/+$/, '') + '/v1/messages';
  const parts = [];
  for (let turn = 0; turn < 4; turn++) {
    const data = await httpJson(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': c.key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ ...body, messages }),
    });
    const blocks = data.content || [];
    parts.push(blocks.filter((b) => b.type === 'text').map((b) => b.text).join(''));
    if (data.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: blocks });
      continue;
    }
    break;
  }
  return parts.join('\n');
}

async function askOpenAI({ system, images, text, maxTokens }) {
  const c = settings.openai;
  if (!c.key) throw new ApiError('nokey', 'Der mangler en API-nøgle. Indsæt den i Indstillinger.');
  if (!c.model) throw new ApiError('nomodel', 'Skriv et modelnavn i Indstillinger. Vælg en model, der kan se billeder.');
  const content = [...images.map((d) => ({ type: 'image_url', image_url: { url: d } })), { type: 'text', text }];
  const data = await httpJson(c.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.key },
    body: JSON.stringify({
      model: c.model,
      max_tokens: maxTokens || 2000,
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
    }),
  });
  const m = data.choices?.[0]?.message?.content;
  return Array.isArray(m) ? m.map((p) => p.text || '').join('') : (m || '');
}

const ask = (opts) => (settings.provider === 'anthropic' ? askAnthropic(opts) : askOpenAI(opts));

function extractJson(text) {
  const candidates = [];
  const fences = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)];
  if (fences.length) candidates.push(fences[fences.length - 1][1]);
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a >= 0 && b > a) candidates.push(text.slice(a, b + 1));
  for (const c of candidates) {
    try { return JSON.parse(c); } catch (e) {
      try { return JSON.parse(c.replace(/,\s*([}\]])/g, '$1')); } catch (e2) { /* næste */ }
    }
  }
  throw new ApiError('parse', 'AI-svaret kunne ikke læses som data. Prøv igen.');
}

/* ---------- de tre opgaver ---------- */
async function identify(images, ocr) {
  const P = window.LocalPrompts;
  const text = await ask({ images: withCrop(images, ocr), maxTokens: 1500, system: P.IDENTIFY_SYSTEM, text: P.identifyPrompt({ stand: state.stand, notes: state.notes, ...ocrPromptParts(ocr) }) });
  let j;
  try { j = extractJson(text); } catch (e) { j = salvageJson(text); }
  // Tåler også ældre/danske feltnavne (vare, maerke, kategori, data)
  j.product = j.product || j.vare; j.product_da = j.product_da || j.vare; j.brand = j.brand || j.maerke; j.category = j.category || j.kategori;
  if (!j.facts && Array.isArray(j.data)) j.facts = j.data;
  if (!j.condition_guess && j.stand_gaet) j.condition_guess = ({ ny: 'new', 'som ny': 'like new', brugt: 'used', slidt: 'worn', defekt: 'broken' })[j.stand_gaet] || '';
  if (j.sikkerhed && !j.confidence) j.confidence = j.sikkerhed;
  if (Array.isArray(j.soegeord) && !j.search_en) j.search_en = j.soegeord[0];
  const safety = window.SaleGuard.check(j);
  if (!safety.allowed) throw new ApiError('restricted', safety.message);
  if (!j.model && !j.product) throw new ApiError('parse', 'AI kunne ikke se, hvad varen er. Prøv et skarpere billede i godt lys, gerne med mærke eller etiket.');
  const ident = applyLabelEvidence(Ocr.verify(normalizeIdent(j, String(j.product || '').trim()), ocr), ocr);
  ident.soegeord = [ident.searchQuery, ident.searchQueryDa].filter(Boolean);
  return ident;
}

function targetCondition(ident, stand=state.stand) {
  const s = (stand || ident.stand_gaet || '').toLowerCase();
  return s.startsWith('ny') || s.startsWith('som ny') ? 'ny' : 'brugt';
}

async function research(ident, allowVisual) {
  const safety = window.SaleGuard.check(ident);
  if (!safety.allowed) throw new ApiError('restricted', safety.message);
  if (!account.server) return researchWithoutServer(ident);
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
        const localFacts = [state.notes, ...(ident.data || []), ...Object.values(ident.answers || {})].join(' ');
        ident.webSpecs = (result.specs || []).filter(({ name }) => {
          const existing = name === 'Maks. opløsning' ? /opløsning|resolution|\b\d{3,5}\s*[x×]\s*\d{3,5}\b/i :
            /effekt|rated power|\b\d[\d.,]*\s*k?w\b/i;
          return !existing.test(localFacts);
        });
      }
      note = visual.some((item) => item.google) ? 'Google genfandt et billede i en af de viste kilder.' :
        visual.length ? 'Billedsøgningen fandt varer til sammenligning.' :
          'Billedsøgningen fandt ingen sikre sammenligninger. Prøv et skarpere foto.';
    } catch (e) {
      if (e.code === 'restricted_image') throw new ApiError('restricted', 'Billedet blev afvist af sikkerhedskontrollen. Prøv et andet varefoto.');
      if (e.status === 401) throw e;
      note = 'Billedsøgningen kunne ikke gennemføres. Vi prøvede også med mærke og varetype.';
    }
  }
  try {
    const query = field(ident.searchQuery || ident.vare, 100);
    const { comps } = await account.request('/v1/listings/prices', { ...input, query });
    const seen = new Set(comps.map((c) => c.id));
    const imageMatches = new Map(visual.map((c) => [c.id, c]));
    return { comps: [...comps.map((c) => ({ ...c, visual: imageMatches.has(c.id), google: imageMatches.get(c.id)?.google })), ...visual.filter((c) => !seen.has(c.id))], note };
  } catch (e) {
    if (e.status === 401) throw e;
    if (allowVisual) return { comps: visual, note: note + ' Prisopslaget kunne ikke gennemføres.' };
    throw new ApiError('price', e.status === 429 ? 'Dagens grænse for prisopslag er nået.' : 'Prisopslaget kunne ikke gennemføres. Du kan skrive din egen pris.');
  }
}

function previewPriceInput(ident) {
  if (ident.itemType === 'clothing') {
    return window.PreviewPricing.requestInput(ident) ||
      (localAi()?.fetchPage ? window.PreviewPricing.browserInputWithoutSize(ident) : null);
  }
  if (ident.detailConflicts?.length || ident.modelUnverified) return null;
  const query = localMarketQuery(ident);
  return query ? {query, model: ident.model, publicOnly: true} : null;
}

function previewBrowserQueries(ident, input) {
  const clean = q => typeof q === 'string' && q.length <= 100 && /^[\p{L}\p{M}\p{N}.,+'’ /&()-]+$/u.test(q) ? q : '';
  const alt = input.publicOnly && !input.sizeUnconfirmed
    ? [ident.typeDa || ident.product, ident.maerke, ident.model].filter(Boolean).join(' ')
    : [input.product, input.brand, input.model, input.size].filter(Boolean).join(' ');
  return [...new Set([input.query, alt].map(clean).filter(Boolean))];
}

function previewQueriesForMarket(ident, input, key, deep) {
  const followup = ['dba','ebay','tradera','vinted'].every(m => account.previewBrowserMarkets?.includes(m))
    ? window.PreviewPricing.browserFallback(input,key) : '';
  return [...new Set([input.query,followup,...(deep ? previewBrowserQueries(ident,input) : [])].filter(Boolean))];
}

async function researchPreviewPublicGul(ident, input, condition, {deep = false} = {}) {
  const ai = localAi();
  const result = (comps, state, note, deepQueries) => ({comps, note, gulState: state, deepQueries,
    previewSources: window.PreviewPricing.sourceLabels({gul:state, ebay:'disabled', tradera:'disabled'})});
  if (!ai?.fetchPage) return result([], 'unavailable', 'Denne enhed har ingen lokal søgebrowser til Gul & Gratis.');
  const attempted = [], found = [];
  const queries = previewQueriesForMarket(ident,input,'gul',deep);
  for (const query of queries) {
    if (!deep && found.length) break;
    const lookup = window.Market.searchUrls(query).gul;
    attempted.push(query);
    try {
      const page = await ai.fetchPage({url:lookup, strictPublicGul:true, timeoutMs:12000, settleMs:700});
      const final = new URL(page.finalUrl);
      if (final.origin !== 'https://www.guloggratis.dk' || final.pathname.replace(/\/$/,'') !== new URL(lookup).pathname ||
          final.username || final.password || final.search || final.hash || window.Market.looksBlocked(page))
        return result(window.Market.dedupComps(found), 'blocked', 'Gul & Gratis bad om adgang eller blokerede opslaget. Appen gjorde ikke et nyt forsøg.', deep ? attempted : undefined);
      const rows = window.Market.parseGul(page.html,{publicEvidence:true});
      const comps = input.itemType === 'clothing'
        ? window.PreviewPricing.readGulComparables(rows, input, condition)
        : window.PreviewPricing.readGulProductComparables(rows, ident, input, condition);
      found.push(...comps);
    } catch (e) {
      const blocked = e?.code === 'PUBLIC_MARKET_BLOCKED';
      return result(window.Market.dedupComps(found), blocked ? 'blocked' : 'unavailable', blocked
        ? 'Gul & Gratis bad om adgang eller blokerede opslaget. Appen gjorde ikke et nyt forsøg.'
        : (account.server ? 'Gul & Gratis kunne ikke læses anonymt.'
          : 'TEST-prisserver er ikke tilsluttet, og Gul & Gratis kunne ikke læses anonymt. Udkastet er klar uden pris.'), deep ? attempted : undefined);
    }
  }
  const comps = window.Market.dedupComps(found);
  return result(comps, comps.length >= 4 ? 'ready' : 'insufficient', comps.length >= 4
    ? 'Tre forslag fra Gul & Gratis. Beløbene er udbudspriser, ikke bekræftede salg.'
    : 'For få dokumenterede sammenligninger fra Gul & Gratis. Du kan stadig redigere udkastet.', deep ? attempted : undefined);
}

async function researchPreviewLegacyBrowser(ident, input, condition, sourceKeys, deep) {
  const market = window.Market, ai = localAi();
  const routes = await Promise.all(sourceKeys.map(async key => {
    const comps = [], attempted = [];
    let state = 'unavailable';
    for (const query of previewQueriesForMarket(ident,input,key,deep)) {
      if (!deep && comps.length) break;
      attempted.push(query);
      const rs = await market.research({...ident, model: input.model || '', searchQuery:query,searchQueryDa:query},
        async (url) => {
          const page = await ai.fetchPage({url,strictPublicMarket:key,timeoutMs:12000,settleMs:1500});
          const expected = new URL(url), final = new URL(page.finalUrl);
          const queryKey = {dba:'q',ebay:'_nkw',tradera:'q',vinted:'search_text'}[key];
          if (final.origin!==expected.origin || final.pathname.replace(/\/$/,'')!==expected.pathname.replace(/\/$/,'') ||
              final.username || final.password || final.hash ||
              final.searchParams.get(queryKey)!==expected.searchParams.get(queryKey)) {
            throw Object.assign(new Error('Søgesiden omdirigerede uden for opslaget'), {code:'PUBLIC_MARKET_BLOCKED'});
          }
          return page;
        },{sourceKeys:[key],retryNetwork:false});
      const result = rs.sources[key];
      const rows = window.PreviewPricing.readLegacyBrowserComparables(rs.comps,input,condition);
      comps.push(...rows);
      state = result?.blocked ? 'blocked' : comps.length ? 'ready' : result?.ok ? 'insufficient' : 'unavailable';
      if (!result?.ok) break;
    }
    return {key,comps,attempted,state};
  }));
  const statuses = Object.fromEntries(routes.map(r=>[r.key,r.state]));
  return {comps:market.dedupComps(routes.flatMap(r=>r.comps)),
    previewSources:window.PreviewPricing.sourceLabels(statuses),deepQueries:routes.flatMap(r=>r.attempted)};
}

function previewSizeNotice(input, note) {
  return input.sizeUnconfirmed ? 'Størrelse er ikke bekræftet. Sammenligningerne kan være i andre størrelser. ' + (note || '') : note;
}

function previewLikeNew(ident, stand=state.stand) {
  return account.preview && account.previewBrowserMarkets?.length && ident.itemType === 'clothing' &&
    (stand || ident.stand_gaet || '').toLowerCase().startsWith('som ny') &&
    (!account.server || previewPriceInput(ident)?.publicOnly);
}

function previewTargetCondition(ident, stand=state.stand) {
  return previewLikeNew(ident,stand) ? 'brugt' : targetCondition(ident,stand);
}

async function researchPreview(ident, condition=previewTargetCondition(ident), {deep = false} = {}) {
  const safety = window.SaleGuard.check(ident);
  if (!safety.allowed) throw new ApiError('restricted', safety.message);
  const input = previewPriceInput(ident);
  const sources = account.previewBrowserMarkets || [];
  if (!account.preview || !input || !sources.length || !localAi()?.fetchPage)
    return researchPreviewDefault(ident,condition,{deep});
  const [legacy, standard] = await Promise.allSettled([
    researchPreviewLegacyBrowser(ident,input,condition,sources,deep),
    researchPreviewDefault(ident,condition,{deep}),
  ]);
  if (legacy.status !== 'fulfilled') {
    if (standard.status === 'fulfilled') return standard.value;
    throw standard.reason;
  }
  const route=legacy.value, primary=standard.status==='fulfilled' ? standard.value : null;
  const labels = new Map((primary?.previewSources || standard.reason?.previewSources || []).map(x=>[x.name,x]));
  for (const label of route.previewSources) labels.set(label.name,label);
  const previewSources=[...labels.values()];
  const deepQueries = deep ? [...new Set([...(primary?.deepQueries || []),...route.deepQueries])] : undefined;
  if (primary?.previewQuote || (account.server && primary && previewStats(primary.comps,condition)))
    return {...primary,previewSources,deepQueries};
  const comps = window.Market.dedupComps([...(primary?.comps || []),...route.comps]);
  if (!comps.length && standard.status==='rejected') {
    standard.reason.previewSources=previewSources;
    throw standard.reason;
  }
  return {comps,previewSources,deepQueries,note:previewStats(comps,condition)
    ? previewSizeNotice(input,'Forslagene er udbudspriser fra de viste annoncer, ikke bekræftede salg.')
    : previewSizeNotice(input,'For få dokumenterede sammenligninger på tværs af markedspladserne. Udkastet er klar uden pris.')};
}

async function researchPreviewDefault(ident, condition, {deep = false} = {}) {
  const safety = window.SaleGuard.check(ident);
  if (!safety.allowed) throw new ApiError('restricted', safety.message);
  const input = previewPriceInput(ident);
  if (!input) return { comps: [], note: 'Der mangler bekræftede vareoplysninger. Ret dem for at søge priser.' };
  if (!account.server || input.publicOnly) {
    const result = await researchPreviewPublicGul(ident,input,condition,{deep});
    return {...result,note:previewSizeNotice(input,result.note)};
  }
  let remote, error;
  try {
    const { comps: evidence, soldQuote, sources } = await account.request('/v1/listings/test-prices', { ...input, condition });
    const comps = window.PreviewPricing.readComparables(evidence, input, condition);
    const previewQuote = condition === 'brugt' ? window.PreviewPricing.readSoldQuote(soldQuote) : null;
    remote = { comps, previewQuote, previewSources: window.PreviewPricing.sourceLabels(sources), note: previewQuote ? '' : comps.length < 4
      ? 'For få dokumenterede sammenligninger med samme mærke, type, størrelse og stand. Der vises ikke gættede priser.'
      : 'Prisforslag fra kontrollerede, aktive eBay-annoncer med samme mærke, type, størrelse og stand. Det er udbudspriser, ikke bekræftede salg.' };
    if (!deep && (previewQuote || previewStats(comps, condition))) return remote;
  } catch (e) {
    error = new ApiError('price', e.status === 401 ? 'TEST-login er udløbet. Log ind igen for at hente priser.' :
      e.status === 429 ? 'Grænsen for TEST-prisopslag er nået. Prøv senere.' :
      e.status === 404 || e.code === 'test_price_not_configured' ? 'Der er ingen godkendt priskilde på TEST-serveren endnu.' :
      'Den godkendte TEST-priskilde svarede ikke. Kladden er gemt uden pris.');
    error.previewSources = window.PreviewPricing.sourceLabels(e.sources);
    if (e.status === 401 || !localAi()?.fetchPage) throw error;
  }
  const local = await researchPreviewPublicGul(ident,input,condition,{deep});
  const previewSources = [...(remote?.previewSources || error?.previewSources || []),
    ...window.PreviewPricing.sourceLabels({gul:local.gulState})];
  // Hold eBay-udbud, Gul & Gratis-udbud og Tradera-salg adskilt. Brug lokale
  // sammenligninger, hvis den foretrukne kilde ikke har et brugbart prisgrundlag.
  if (remote?.previewQuote || (remote && previewStats(remote.comps, condition)))
    return {...remote, previewSources, deepQueries: local.deepQueries};
  if (previewStats(local.comps, condition) || (!remote && local.comps.length))
    return {...local, previewSources};
  if (remote) return {...remote, previewSources, deepQueries: local.deepQueries};
  error.previewSources = previewSources;
  throw error;
}

// Lokal tilstand (ingen server): priser hentes direkte fra eBay og DBA via telefonens usynlige browser,
// som i 2.5.1. Uden telefonbrowser (fx på en computer) bruges sky-AI'ens websøgning, hvis en sky-AI er valgt.
async function researchWithoutServer(ident) {
  const ai = localAi();
  if (ai && ai.fetchPage) {
    const fetchPage = (url) => ai.fetchPage({ url, timeoutMs: 25000, settleMs: 1500 });
    const r = await window.Market.research(ident, fetchPage);
    const anyOk = Object.values(r.sources).some((src) => src.ok);
    if (!anyOk) throw new ApiError('scrape', 'Ingen af søgesiderne kunne læses: ' + Object.entries(r.sources).map(([k, v]) => `${({ ebay: 'eBay', dba: 'DBA', gul: 'GulogGratis' })[k] || k}: ${v.error}`).join(', '));
    const comps = r.comps.map((c) => ({ ...c, match: ident.model ? 'model' : 'similar', id: c.url || c.titel }));
    return { comps, sources: r.sources, nypris: null, note: '' };
  }
  if (!isLocal()) return researchWebSearch(ident);
  throw new ApiError('price', 'Prissøgning kræver telefonen. Du kan skrive din egen pris.');
}

async function researchWebSearch(ident) {
  const target = targetCondition(ident);
  const text = await ask({
    images: [],
    search: true,
    maxTokens: 3000,
    system: 'Du er prisanalytiker for brugte varer. Du må ALDRIG opfinde priser eller links. Brug kun tal, du faktisk har set på en side eller i et søgeresultat. Svar til sidst med gyldig JSON.',
    text: `Find ud af, hvad "${ident.vare}" koster lige nu på det brugte marked, og hvad den koster ny. Brug websøgning (3-5 søgninger). Prioritér SOLGTE eBay-auktioner og annoncer på eBay, DBA.dk, GulogGratis.dk, Tradera og lignende. Tag kun med, hvis det er præcis samme model. Sælgerens vare er i stand: ${target}.
Forslag til søgninger: ${(ident.soegeord || []).join('; ') || ident.vare}.
Svar til sidst med JSON i dette format:
{"comps":[{"kilde":"eBay","titel":"...","pris":123.45,"valuta":"USD","url":"https://...","type":"solgt|udbudt","stand":"ny|brugt"}],"nypris":{"pris":0,"valuta":"DKK","kilde":"","url":""},"note":"kort om markedet, fx få solgte"}
Hvis du intet finder, svar {"comps":[],"nypris":null,"note":"hvad du ledte efter"}.`,
  });
  const j = extractJson(text);
  const comps = (Array.isArray(j.comps) ? j.comps : [])
    .map((c) => ({
      kilde: String(c.kilde || ''), titel: String(c.titel || ''), pris: Number(c.pris),
      valuta: String(c.valuta || '').toUpperCase(), url: /^https:\/\//.test(c.url || '') ? c.url : '',
      type: c.type === 'solgt' ? 'solgt' : 'udbudt', stand: c.stand === 'ny' ? 'ny' : 'brugt',
    }))
    .filter((c) => Number.isFinite(c.pris) && c.pris > 0)
    .map((c) => ({ ...c, match: ident.model ? 'model' : 'similar', id: c.url || c.titel }));
  return { comps, nypris: j.nypris && Number(j.nypris.pris) > 0 ? j.nypris : null, note: String(j.note || '') };
}

async function checkImages(images) {
  // Billedkontrollen ligger på serveren. I lokal tilstand forlader billederne kun telefonen til den AI, brugeren selv har valgt;
  // det lokale sikkerhedsfilter (SaleGuard) kører stadig før prissøgning og salgsside.
  if (!account.server) return;
  try {
    const result = await account.request('/v1/listings/check', { images, consent: true });
    if (result?.allowed === true) return;
  } catch (e) {
    if (e.code === 'restricted_image') throw new ApiError('restricted', 'Billedet blev afvist af sikkerhedskontrollen. Prøv et andet varefoto.');
    if (e.code === 'invalid_image') throw new ApiError('moderation', 'Billedet kunne ikke læses. Tag et nyt varefoto.');
    if (e.status === 429) throw new ApiError('moderation', 'Dagens grænse for billedkontrol er nået.');
  }
  throw new ApiError('moderation', 'Billedkontrollen kunne ikke gennemføres. Prøv igen senere.');
}

// Svar fra "Robotten mangler" bliver til fakta i annoncen (både lokal og sky).
function answeredFacts(ident) {
  const answers = Object.entries(ident.answers || {}).filter(([, a]) => String(a).trim()).map(([q, a]) => `${q.replace(/\?$/, '')}: ${String(a).trim()}`);
  return [...answers, ...(ident.webSpecs || []).map(({ name, value }) => `${name}: ${value}`)];
}

function appendWebSpecs(description, ident, platform) {
  const labels = platform === 'ebay' ? { 'Maks. opløsning': 'Max. resolution', Mærkeeffekt: 'Rated power' } :
    platform === 'tradera' ? { 'Maks. opløsning': 'Max. upplösning', Mærkeeffekt: 'Märkeffekt' } : {};
  const text = description.toLowerCase().replace(/\s+/g, '').replace(/×/g, 'x');
  const additions = (ident.webSpecs || []).filter(({ value }) => !text.includes(value.replace(/\s+/g, '').replace(/×/g, 'x')))
    .map(({ name, value }) => `${labels[name] || name}: ${value}`);
  return [description, ...additions].filter(Boolean).join('\n');
}

function visualChoice(id, checked = false) {
  if (account.preview && isLocal()) return null;
  if (!account.server) return null; // billedsøgning kræver serveren
  return h('div', {},
    h('label', { class: 'check' }, h('input', { type: 'checkbox', id, checked }), 'Krydstjek varen med billedsøgning'),
    h('p', { class: 'hint' }, 'Det første foto sikkerhedstjekkes hos Google. Ved godkendelse kan det bruges til billedsøgning hos Google og eBay.'));
}

async function writeListings(ident, draft = state) {
  const drafts = danishDrafts(ident, draft);
  const wanted = Object.keys(PLATFORMS).filter(k => settings.platforms[k] && !drafts[k]);
  if (!wanted.length) return drafts;
  try {
    const rules = {
      ebay: 'engelsk. Titel højst 80 tegn, vigtigste søgeord først (mærke, model, type). Beskrivelse på engelsk.',
      dba: 'dansk. Titel højst 60 tegn. Beskrivelse på dansk.',
      gul: 'dansk. Titel højst 60 tegn. Beskrivelse på dansk.',
      tradera: 'svensk. Titel højst 80 tegn. Beskrivelse på svensk.',
    };
    const text = await ask({
      images: [],
      maxTokens: 2500,
      system: 'Du skriver salgsannoncer for private sælgere. Skriv kun fakta, der står i oplysningerne. Opfind aldrig tilbehør, garanti, alder eller tilstand. Ingen overdrivelser og ingen udråbstegn i titlen. Svar kun med gyldig JSON.',
      text: `Skriv annoncer til disse sider: ${wanted.map((k) => PLATFORMS[k].name).join(', ')}.
Oplysninger om varen: ${JSON.stringify({ vare: ident.titleEdited ? ident.vare : ident.typeDa || ident.vare, maerke: ident.maerke, model: ident.model, kategori: ident.kategori, fakta: window.SaleGuard.cleanFacts(groundedFacts(ident), ident.itemType) })}
Stand: ${draft.stand || 'ikke oplyst'}.
Sælgerens noter (skal med, hvis relevante): ${listingNotes(ident, draft) || 'ingen'}.
Fragt: ${SHIPPING[draft.shipping || settings.shipping]}. Skriv det som en kort linje til sidst i beskrivelsen.
Sprog og længde pr. side: ${wanted.map((k) => `${k} = ${rules[k]}`).join(' | ')}
Beskrivelsen er 4-8 korte linjer med fakta. Nævn ikke pris.
Svar med JSON, kun nøglerne ${wanted.join(', ')}:
{"${wanted[0]}":{"titel":"","beskrivelse":""}}`,
    });
    const j = extractJson(text);
    const out = {};
    for (const k of wanted) {
      if (j[k] && j[k].titel) {
        const clean = window.SaleGuard.cleanListing(j[k], ident.itemType);
        out[k] = { titel: String(clean.titel), beskrivelse: appendWebSpecs(String(clean.beskrivelse || ''), ident, k) };
      }
    }
    if (!Object.keys(out).length) throw new ApiError('parse', 'Annoncerne kunne ikke læses. Prøv igen.');
    return orderedListings({ ...drafts, ...out });
  } catch (error) {
    error.drafts = drafts;
    throw error;
  }
}

/* ---------- valutakurser ---------- */
// Indbyggede kurser er kun en fallback. Med netværk hentes dagens kurser
// (uden nøgle og uden persondata) og gemmes med dato, så prisberegningen
// ikke driver med måneder gamle tal. Fejler kaldet, beholdes de gamle kurser.
let fxRefreshing = false;
async function refreshFx() {
  if (fxRefreshing || !window.Fx) return;
  const today = new Date().toISOString().slice(0, 10);
  if (settings.ratesFetchedAt === today) return;
  fxRefreshing = true;
  try {
    const r = await window.Fx.refresh(fetch);
    if (!r) return;
    settings.rates = mergeDeep(settings.rates, r.rates);
    settings.ratesAt = r.ratesAt;
    settings.ratesSource = r.source;
    settings.ratesFetchedAt = today;
    saveSettings();
    if (state.result && state.result.comps?.some((c) => c.valuta && c.valuta !== 'DKK')) render();
  } finally { fxRefreshing = false; }
}

/* =====================================================================
   Pris
   ===================================================================== */
function toDkk(price, currency) {
  const rate = settings.rates[currency];
  return rate ? price * rate : null;
}

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function computeStats(comps, target, trackSources=false) {
  const withDkk = comps.map((c) => ({ ...c, dkk: toDkk(c.pris, c.valuta) })).filter((c) => c.dkk);
  let pool = withDkk.filter((c) => c.stand === target);
  if (pool.length < 3) pool = withDkk;
  const sold = pool.filter((c) => c.type === 'solgt');
  const usedSold = sold.length >= 3;
  if (usedSold) pool = sold;
  if (!pool.length) return null;
  let vals = pool.map((c) => c.dkk).sort((a, b) => a - b);
  if (vals.length >= 5) {
    const q1 = quantile(vals, 0.25), q3 = quantile(vals, 0.75), iqr = q3 - q1;
    const kept = vals.filter((v) => v >= q1 - 1.5 * iqr && v <= q3 + 1.5 * iqr);
    if (kept.length >= 3) {
      vals = kept;
      if (trackSources) pool = pool.filter(c => c.dkk >= q1 - 1.5 * iqr && c.dkk <= q3 + 1.5 * iqr);
    }
  }
  const sourceCounts = trackSources ? Object.fromEntries([...new Set(pool.map(c=>c.kilde))]
    .map(source=>[source,pool.filter(c=>c.kilde===source).length])) : undefined;
  const median = quantile(vals, 0.5);
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  return { n: vals.length, median, mean, q1: quantile(vals, 0.25), q3: quantile(vals, 0.75), min: vals[0], max: vals[vals.length - 1], usedSold, ...(trackSources ? {sourceCounts} : {}) };
}

function niceDkk(v) {
  const step = v < 200 ? 5 : v < 1000 ? 10 : v < 5000 ? 50 : 100;
  return Math.max(step, Math.round(v / step) * step);
}
const fmt = (n) => Math.round(n).toLocaleString('da-DK');

function platformPrice(pf, dkk) {
  if (!(dkk > 0)) return { main: 'Ikke valgt' };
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

/* =====================================================================
   Skærme
   ===================================================================== */
const app = $('#app');
let screen = 'home';
let onboarded = false;
const login = { ready: false, busy: false, message: '' };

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
  refreshFx(); // dagens valutakurser i baggrunden; fejler det, beholdes ca.-kurserne
}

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
      e.status === 429 ? 'Der er prøvet for mange gange. Vent lidt og prøv igen.' : e.message;
  } finally {
    login.busy = false;
    render();
  }
}

function viewLogin() {
  return [
    topBar({ title: 'Salgsassistent' }),
    h('div', { class: 'stack' },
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

let navDepth = 0;
function go(next) {
  if (next === 'settings' && screen !== 'settings') state.back = screen;
  // Hver skærm får sin egen plads i browserens historik, så Androids tilbage-knap virker
  if (next !== screen) { window.history.pushState({ s: next }, ''); navDepth++; }
  screen = next;
  render();
  window.scrollTo(0, 0);
}

window.addEventListener('popstate', (e) => {
  navDepth = Math.max(0, navDepth - 1);
  let s = (e.state && e.state.s) || 'home';
  const wasWorking = screen === 'working';
  if (s === 'working' || (s === 'error' && !state.error) || (s === 'result' && !state.result) || (s === 'confirm' && !state.pendingIdent)) s = 'home';
  // Tilbage under en kørsel afbryder den (ellers fortsætter den i baggrunden).
  if (wasWorking && s === 'home') { runId++; running = false; }
  screen = s;
  render();
  window.scrollTo(0, 0);
});
window.history.replaceState({ s: 'home' }, '');

/* ---------- swipe-navigation ---------- */
// Højre-swipe = tilbage. Venstre-swipe på resultatet = næste platformsfane.
// Systemets tilbage-knap/gesture håndteres native i MainActivity: WebView-historik
// først, derefter baggrund - appen lukkes aldrig ved tilbage/swipe.
function navigateBack() {
  if (navDepth > 0) { window.history.back(); return; }
  if (screen !== 'home') { go('home'); return; }
  toast('Du er på forsiden – appen lukkes ikke ved swipe.');
}

let swipeStart = null;
document.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1) { swipeStart = null; return; }
  const t = e.touches[0];
  swipeStart = { x: t.clientX, y: t.clientY, time: Date.now() };
}, { passive: true });
document.addEventListener('touchend', (e) => {
  if (!swipeStart) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - swipeStart.x, dy = t.clientY - swipeStart.y;
  const dt = Date.now() - swipeStart.time;
  const el = e.target;
  swipeStart = null;
  if (dt > 700 || Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
  // Kapr ikke vandret scroll eller tryk på interaktive elementer.
  if (el && el.closest && el.closest('.tabs, .seg, .shots, .comp-list, details.comps, input, textarea, select, button, a')) return;
  if (dx > 0) navigateBack();
  else if (screen === 'result' && state.result) {
    const keys = Object.keys(state.result.listings || {});
    const i = keys.indexOf(state.tab);
    if (i >= 0 && keys.length > 1) { state.tab = keys[(i + 1) % keys.length]; render(); }
  }
}, { passive: true });

function render() {
  const views = { home: viewHome, working: viewWorking, result: viewResult, settings: viewSettings, error: viewError, confirm: viewConfirm, model: viewModel, overview: viewOverview };
  let view;
  try {
    view = account.mode === 'pending' ? [topBar({ title: 'Salgsassistent' })] : !account.active ? viewLogin() : !onboarded ? viewModel(true) : views[screen]();
  } catch (e) {
    // En uventet fejl i en visning (fx en korrupt gemt vare) må ikke give hvid
    // skærm. Log fejlen og vis en sikker skærm, så brugeren kan komme videre.
    logError('render-' + screen, e);
    view = [
      topBar({ title: 'Salgsassistent' }),
      h('div', { class: 'stack' },
        h('div', { class: 'notice warn' }, h('strong', {}, 'Noget gik galt ved visningen'), 'Dine gemte varer er ikke slettet. Gå til forsiden, eller fjern varen fra historikken.'),
        h('button', { class: 'btn go', onclick: () => { screen = 'home'; render(); } }, 'Til forsiden')),
    ];
  }
  app.replaceChildren(...view);
}

function topBar({ title, left, right }) {
  return h('header', { class: 'bar' }, left || h('span', { class: 'brand' }, title), right || h('span'));
}

/* ---------- forside ---------- */
function viewHome() {
  const needsKey = isLocal() ? !modelReady() : !settings[settings.provider].key;
  const out = [
    topBar({
      title: 'Salgsrobot',
      right: h('button', { class: 'icon-btn', 'aria-label': 'Indstillinger', onclick: () => go('settings') }, icon('gear')),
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
      h('strong', {}, 'Indsæt din API-nøgle for at starte'),
      h('span', {}, 'Robotten bruger en AI-tjeneste til at se billedet og søge priser. '),
      h('button', { class: 'btn small quiet', style: 'margin-top:10px', onclick: () => go('settings') }, 'Åbn indstillinger')));
  }

  if (needsKey && isLocal()) body.append(h('p', { class: 'hint' }, 'Sådan virker det: 1. Tag et billede. 2. Vælg salgsside og godkend annoncen. Første gang logger du ind på salgssiden som normalt. Robotten gemmer ikke brugernavn eller adgangskode; salgssiden kan huske login med cookies.'));

  if (!state.photos.length) {
    body.append(
      h('button', { class: 'capture', id: 'btn-camera', onclick: () => $('#file-camera').click() },
        h('span', { svg: ICONS.camera }), h('strong', {}, 'Tag billede'), h('span', {}, 'Tag et billede af varen, så laver robotten resten')),
      h('button', { class: 'btn quiet', id: 'btn-gallery', onclick: () => $('#file-gallery').click() }, icon('image'), 'Vælg fra galleri'));
  } else {
    const shots = h('div', { class: 'shots' },
      state.photos.map((p, i) => h('div', { class: 'shot' },
        h('img', { src: p.thumb, alt: `Billede ${i + 1}` }),
        h('button', { 'aria-label': `Fjern billede ${i + 1}`, onclick: () => { state.photos.splice(i, 1); saveDraft(); render(); } }, '×'))),
      state.photos.length < 4 ? h('button', { class: 'shot-add', onclick: () => $('#file-camera').click() }, h('span', {}, icon('plus'), h('br'), 'Tag flere')) : null);
    body.append(shots,
      h('div', { class: 'row' },
        h('button', { class: 'btn quiet small', onclick: () => $('#file-gallery').click() }, icon('image'), 'Galleri')),
      h('div', { class: 'field' },
        h('label', { for: 'f-stand' }, 'Stand'),
        h('select', { id: 'f-stand', onchange: (e) => { state.stand = e.target.value; saveDraftForm(); } },
          STAND.map((s) => h('option', { value: s, selected: s === state.stand }, s || 'Ikke oplyst')))),
      h('div', { class: 'field' },
        h('label', { for: 'f-notes' }, 'Noter til annoncen'),
        h('input', { type: 'text', id: 'f-notes', value: state.notes, placeholder: 'Fx: følger med strømkabel, aldrig brugt', oninput: (e) => { state.notes = e.target.value; saveDraftForm(); } })),
      visualChoice('home-visual'),
      h('button', { class: 'btn go', id: 'btn-run', onclick: runPipeline, disabled: needsKey }, 'Lav annonce'));
  }
  out.push(body);

  out.push(h('button', { class: 'btn quiet', id: 'btn-overview', style: 'margin-top:16px', onclick: () => go('overview') }, 'Mine opslag – overblik'));
  if (history.length) {
    out.push(h('h2', { class: 'section-title' }, 'Seneste varer'),
      h('div', { class: 'hist' }, history.map((it) =>
        h('button', { class: 'hist-item', onclick: () => openHistory(it.id) },
          h('img', { src: it.thumb || '', alt: '' }),
          h('span', {}, h('span', { class: 'hist-name' }, it.name), h('span', { class: 'hist-date' }, new Date(it.ts).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' }))),
          h('span', { class: 'hist-price' }, it.priceDkk ? `${fmt(it.priceDkk)} kr.` : '–')))),
      h('button', { class: 'btn quiet small', id: 'btn-remove-last', style: 'margin-top:8px', onclick: () => removeHistory(history[0].id) }, 'Fjern seneste vare'));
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

function removeHistory(id) {
  const it = history.find((x) => x.id === id);
  if (!it) return;
  if (!confirm(`Fjern "${it.name}" fra historikken? Det kan ikke fortrydes.`)) return;
  history = history.filter((x) => x.id !== id);
  saveHistory();
  if (state.result && state.result.id === id) state.result = null;
  render();
  toast('Fjernet fra historikken');
}

/* ---------- mine opslag (overblik) ---------- */
// Ærligt overblik: appen ved, hvornår salgssiden blev åbnet med kladden, men IKKE
// om brugeren selv har trykket Udgiv på platformen. Derfor vises "åbnet"/"kladde"
// og aldrig et opdigtet "udgivet".
function viewOverview() {
  const out = [
    topBar({ left: h('button', { class: 'icon-btn', id: 'btn-overview-back', 'aria-label': 'Tilbage', onclick: () => go('home') }, icon('back'), 'Tilbage'), right: h('span', { class: 'bar-title' }, 'Mine opslag') }),
    h('p', { class: 'hint' }, 'Alle dine varer fra robotten. "Åbnet" betyder, at salgssiden blev åbnet med kladden – du udgiver selv på siden, og appen ved ikke, om du har trykket Udgiv.'),
  ];
  if (!history.length) {
    out.push(h('div', { class: 'notice' }, h('strong', {}, 'Ingen opslag endnu'), 'Tag et billede af en vare for at lave dit første opslag.'));
    return out;
  }
  out.push(h('div', { class: 'overview' }, history.map((it) => {
    const platforms = Object.keys(it.listings || {});
    return h('div', { class: 'overview-row' },
      h('button', { class: 'hist-item', onclick: () => openHistory(it.id) },
        h('img', { src: it.thumb || '', alt: '' }),
        h('span', {}, h('span', { class: 'hist-name' }, it.name), h('span', { class: 'hist-date' }, new Date(it.ts).toLocaleDateString('da-DK', { day: 'numeric', month: 'short', year: 'numeric' }))),
        h('span', { class: 'hist-price' }, it.priceDkk ? `${fmt(it.priceDkk)} kr.` : '–')),
      h('div', { class: 'overview-chips' }, platforms.length ? platforms.map((pf) => {
        const opened = it.listingOpened && it.listingOpened[pf];
        const name = (PLATFORMS[pf] || {}).name || pf;
        return h('span', { class: 'chip' + (opened ? ' chip-open' : '') }, opened
          ? `${name}: åbnet ${new Date(opened).toLocaleDateString('da-DK', { day: 'numeric', month: 'short' })}`
          : `${name}: kladde`);
      }) : [h('span', { class: 'chip' }, 'Ingen kladder')]),
      h('button', { class: 'btn quiet small overview-del', 'aria-label': `Fjern ${it.name}`, onclick: () => removeHistory(it.id) }, 'Fjern'));
  })));
  return out;
}

/* ---------- arbejder ---------- */
const STEP_DEFS = {
  cloud: [
    ['ocr', 'Læser tekst på mærkater', 'Modelnumre, størrelser og typeskilte'],
    ['see', 'Kigger på billederne', 'Finder mærke og model'],
    ['price', 'Søger priser på eBay', 'Sammenligner aktive annoncer'],
    ['write', 'Skriver annoncerne', 'Overskrift og tekst til hver side'],
  ],
  localSee: [
    ['ocr', 'Læser tekst på mærkater', 'Modelnumre, størrelser og typeskilte'],
    ['load', 'Starter AI-modellen', 'Kun første gang efter appen er åbnet'],
    ['see', 'Kigger på billederne', 'Læser typeskilt, mærke og model'],
  ],
  localPrice: [
    ['price', 'Søger priser på eBay', 'Sammenligner aktive annoncer'],
    ['write', 'Skriver annoncerne', 'Overskrift og tekst til hver side'],
  ],
};

function viewWorking() {
  const phoneSearch = !account.preview && !account.server && !!(localAi() && localAi().fetchPage);
  const steps = state.stepSet === 'localFull' ? [...STEP_DEFS.localSee, ...STEP_DEFS.localPrice] : STEP_DEFS[state.stepSet || 'cloud'];
  const defs = steps.map(d => {
    if(d[0] !== 'price') return d;
    if (account.preview && localAi()?.fetchPage && account.previewBrowserMarkets?.length) {
      const names = {dba:'DBA',ebay:'eBay',tradera:'Tradera',vinted:'Vinted'};
      const markets = [...account.previewBrowserMarkets.map(key=>names[key]).filter(Boolean), 'Gul & Gratis'];
      return ['price', 'Søger offentlige priser', markets.join(' · ') + '. Kun vareoplysninger, ingen fotos eller login.'];
    }
    if(account.preview && isLocal() && !account.server)
      return ['price', 'Søger offentlige priser på Gul & Gratis', 'Kun vareoplysninger, uden login eller fotos'];
    return phoneSearch ? ['price', 'Søger priser på eBay, DBA og GulogGratis', 'Sammenligner aktive annoncer'] : d;
  });
  return [
    topBar({ title: 'Arbejder' }),
    h('p', { class: 'hint' }, isLocal() ? 'AI-modellen kører på telefonen. Det kan tage et minut eller to. Lad appen stå åben.' : 'Det kan tage op til et minut. Lad appen stå åben.'),
    h('ol', { class: 'steps' }, defs.map(([key, title, sub]) =>
      h('li', { class: 'step', 'data-step': key, 'data-state': state.steps[key] || 'wait' },
        h('span', { class: 'dot' }), h('span', {}, h('strong', {}, title), h('small', {}, sub))))),
    h('button', { class: 'btn quiet', id: 'btn-stop', onclick: stopRun }, 'Stop'),
  ];
}

function setStep(key, value) {
  state.steps[key] = value;
  const el = $(`.step[data-step="${key}"]`);
  if (el) el.setAttribute('data-state', value);
}

function previewStats(comps, target) {
  const stats = computeStats(comps.filter(c => !c.manual && c.stand === target), target, true);
  return stats?.n >= 4 ? stats : null;
}

function buildResult(ident, rs, ls, extra) {
  const comps = rs.status === 'fulfilled' ? rs.value.comps : [];
  const target = extra?.priceKind === 'preview-evidence' ? previewTargetCondition(ident) : targetCondition(ident);
  const exact = comps.filter((c) => !c.sandbox && (c.match === 'model' || !c.match));
  const similar = comps.filter((c) => !c.sandbox && c.match === 'similar' && c.stand === target);
  const verifiedPreview = extra?.priceKind === 'preview-evidence';
  const stats = verifiedPreview ? previewStats(comps, target) : computeStats(ident.model ? exact : similar.length >= 3 ? similar : [], target);
  const strategy = settings.strategy;
  const previewQuote = verifiedPreview && rs.status === 'fulfilled' ? rs.value.previewQuote || null : null;
  const estimate = resultStrategyPrice({ previewQuote, stats }, strategy);
  const priceDkk = estimate ? niceDkk(estimate) : 0;
  return {
    id: 'r' + Date.now(),
    ts: Date.now(),
    thumb: state.photos[0]?.thumb || '',
    thumbs: state.photos.map((p) => p.thumb),
    name: account.preview && ident.itemType === 'clothing' ? danishTitle(ident) : ident.vare,
    stand: state.stand,
    notes: state.notes,
    shipping: settings.shipping,
    ident, target, comps, stats, strategy, priceDkk, ...(verifiedPreview ? { previewQuote, previewManualPrice: false,
      previewSources: (rs.status === 'fulfilled' ? rs.value.previewSources : rs.reason?.previewSources) || [] } : {}),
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

function fail(e) {
  logError(state.stepSet || 'ukendt', e);
  running = false;
  state.error = e instanceof ApiError ? e : new ApiError('unknown', 'Noget gik galt: ' + ((e && e.message) || e));
  go('error');
}

let running = false;
let runId = 0;
function stopRun() { runId++; running = false; toast('Stoppet'); go('home'); }
async function runPipeline() {
  await draftReady;
  if (running || !state.photos.length || !account.active || !onboarded) return;
  state.visualRequested = !!$('#home-visual')?.checked;
  if (!isLocal() && account.server && !window.confirm('Du bruger en AI i skyen. Salgsassistent sender varebillederne til Google til sikkerhedskontrol. Godkendte fotos sendes derefter til den AI-udbyder, du har valgt. Fortsæt?')) return;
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
    if (needsCheck(ident)) return reviewIdentification(ident);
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
    // Hvis begge dele fejler med samme årsag (fx nøgle), vis fejlen i stedet for et tomt resultat
    if (id !== runId) return;
    if (rs.status === 'rejected' && ls.status === 'rejected' && !Object.keys(ls.reason?.drafts || {}).length) throw rs.reason;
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
  let timer;
  try {
    const slow = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('den svarede ikke inden for 5 minutter')), 300000); });
    const r = await Promise.race([ai.generate({ system, prompt, images: images || [], maxTokens: maxTokens || 800, temperature: temperature == null ? 0.2 : temperature }), slow]);
    if (r.fallback) { logError('gpu-fallback', new Error(r.fallback)); local.backend = r.backend || 'cpu'; }
    return r.text || '';
  } catch (e) {
    const err = new ApiError('localgen', 'AI-modellen på telefonen fejlede. Prøv igen. Bliver det ved, så slå "Brug grafikchippen" fra under Indstillinger.');
    err.detail = (e && e.message) || String(e);
    throw err;
  } finally { clearTimeout(timer); }
}

const CONDITION_DA = { new: 'ny', 'like new': 'som ny', used: 'brugt', worn: 'slidt', broken: 'defekt' };
const PRIVATE_FACT = /serial|s\/n|\bsn\b|mac\b|imei|password|adgangskode/i;

// Redder felterne ud af et svar, der er klippet over eller ikke er gyldig JSON.
function salvageJson(text) {
  const out = {};
  for (const k of ['label_text', 'item_type', 'brand', 'model', 'product', 'product_da', 'category', 'condition_guess', 'condition_notes', 'search_query', 'search_en', 'search_da']) {
    const m = String(text).match(new RegExp('"' + k + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"'));
    if (m) { try { out[k] = JSON.parse('"' + m[1] + '"'); } catch (e) { out[k] = m[1]; } }
  }
  // Svaret blev klippet over inde i den aflæste tekst: find "Model: XYZ" direkte i teksten.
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
// Kører Googles tekstlæser på telefonen. Fejler den, fortsætter appen uden (og er så mere forsigtig med modelnumre).
async function readOcrBatch(ai, images, timeoutMs) {
  let timer;
  try {
    return await Promise.race([ai.ocr({ images }), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Tekstlæseren svarede ikke i tide.')), timeoutMs);
    })]);
  } finally { clearTimeout(timer); }
}

function needsLabelZoom(lines, region) {
  return lines.some(({ box, conf, img }) => {
    if (img !== region.img || !Array.isArray(box) || !box.every(Number.isFinite)) return false;
    const [x, y, w, h] = box;
    return w > 0 && h > 0 && x < region.x + region.w && y < region.y + region.h &&
      x + w > region.x && y + h > region.y && (h < 20 || (conf > 0 && conf < 0.85));
  });
}

async function runOcr() {
  await draftReady;
  const ai = localAi();
  if (!ai || typeof ai.ocr !== 'function') return null;
  const photos = state.photos.slice();
  const id = runId;
  const hi = photos.map((p) => p.ocrUrl || p.dataUrl);
  try {
    const res = await readOcrBatch(ai, hi, 60000);
    const lines = Ocr.flatten(res);
    const pack = { lines, engine: res.engine || '', ms: res.ms || 0, crop: null, imageCount: hi.length,
      fullSize: photos.map(photo => Boolean(photo.ocrUrl)) };
    const region = Ocr.labelRegion(res);
    if (region) {
      try {
        pack.crop = await cropImage(hi[region.img], region);
        // TEST: med små eller usikkert læste bogstaver, læs ét forstørret
        // mærkat på telefonen. Brug kun et udsnit af det originale store foto.
        if (account.preview && isLocal() && pack.fullSize[region.img] && id === runId && needsLabelZoom(lines, region)) {
          const zoom = await cropImage(hi[region.img], region, { scaleUp: 2 });
          if (id !== runId) return pack;
          const second = await readOcrBatch(ai, [zoom], 8000);
          const reread = Ocr.flatten(second);
          pack.ms += Number(second.ms) || 0;
          // Bevar første aflæsning. Forskellige værdier skal vises til kontrol,
          // ikke afgøres ud fra hvilket svar der kom sidst. Isolér udsnittet så
          // en løs overskrift ikke matches med næste linje på det andet foto.
          if (reread.length && reread.every(line => line.conf >= 0.85)) {
            pack.fullSize.push(true);
            pack.lines.push(...reread.map(line => ({ ...line, img: hi.length })));
          }
        }
      } catch (e) { logError('ocr-crop', e); }
    }
    return pack;
  } catch (e) { logError('ocr', e); return null; }
}

function cropImage(dataUrl, r, { scaleUp = 1 } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      // Boksene er målt på det billede, tekstlæseren fik. Skaler, hvis browseren ser en anden størrelse.
      const sx = img.naturalWidth / (r.w0 || img.naturalWidth), sy = img.naturalHeight / (r.h0 || img.naturalHeight);
      const x = r.x * sx, y = r.y * sy, w = r.w * sx, hgt = r.h * sy;
      const scale = Math.min(scaleUp, 1024 / Math.max(w, hgt));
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
  const scores = images.map((_, i) => Ocr.labelScore(ocr?.lines.filter(l => l.img === i) || []));
  let best = 1;
  for (let i = 2; i < images.length; i++) if (scores[i] > scores[best]) best = i;
  return [images[0], images[best]];
}

async function identifyLocal(images, ocr) {
  const P = window.LocalPrompts;
  // Den lokale model bliver meget langsom med mange billeder (målt: 1 billede ≈ 1–5 min på en svag CPU, 2+ billeder > 10 min).
  // Send oversigtsfotoet og det bedste mærkatfoto. Den aflæste tekst sendes særskilt.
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

// Samler AI'ens svar til én fast form, uanset varetype.
const EMPTY_VAL = /^(empty|none|null|n\/?a|unknown|ukendt|ingen|-+|\?+)$/i;
const SPEC_ONLY = /^[\s\d.,/x×-]*(\d+(?:[.,]\d+)?\s*(v|volt|ah|mah|wh|w|kw|hk|gb|tb|mb|mm|cm|m|kg|g|l|ml|"|tommer|inch|in)\b[\s\d.,/x×-]*)+$/i;
// Vægt pr. type, når AI ikke giver et brugbart skøn (bruges kun til at foreslå forsendelse).
const TYPE_WEIGHT = { electronics: 2, clothing: 1, shoes: 1.5, furniture: 20, tool: 3, kitchen: 2, toy: 1, sport: 3, vehicle: 0, vehicle_part: 5, book_media: 0.5, jewelry: 0.2, decor: 2, garden: 5, baby: 3, other: 2 };
function cleanVal(v) { const t = String(v == null ? '' : v).trim(); return EMPTY_VAL.test(t) ? '' : t; }

function normalizeIdent(j, product) {
  j = Object.assign({}, j);
  ['brand', 'model', 'condition_notes', 'search_en', 'search_da', 'product_da', 'category'].forEach((k) => { j[k] = cleanVal(j[k]); });
  if (j.attributes && typeof j.attributes === 'object') {
    const a = {}; Object.keys(j.attributes).forEach((k) => { a[k] = cleanVal(j.attributes[k]); }); j.attributes = a;
  }
  // En "model" der kun er en specifikation (fx 16V-3.0Ah) er ikke et modelnummer.
  if (j.model && SPEC_ONLY.test(j.model)) {
    const spec = j.model;
    const strip = (t) => String(t || '').split(spec).join(' ').replace(/[:\s]+$/, '').replace(/\s+/g, ' ').trim();
    j.facts = [...(Array.isArray(j.facts) ? j.facts : []), spec];
    j.model = '';
    product = strip(product) || product;
    j.product_da = strip(j.product_da) || j.product_da;
  }
  const attrs = j.attributes && typeof j.attributes === 'object' ? j.attributes : {};
  const attrFacts = [['colour', 'Farve'], ['material', 'Materiale'], ['size', 'Størrelse'], ['other', '']]
    .map(([k, label]) => (attrs[k] ? (label ? `${label}: ${attrs[k]}` : String(attrs[k])) : '')).filter(Boolean);
  const facts = [...attrFacts, ...(Array.isArray(j.facts) ? j.facts : []).map(String), j.condition_notes ? `Synligt slid: ${j.condition_notes}` : '']
    .filter((f) => f && !PRIVATE_FACT.test(f));
  const model = String(j.model || '').trim();
  const searchEn = String(j.search_en || j.search_query || [j.brand, model].filter(Boolean).join(' ') || product).trim();
  return {
    vare: String(j.product_da || product || model).trim(),
    product: product || model,
    itemType: String(j.item_type || 'other').toLowerCase(),
    listingAllowed: j.listing_allowed !== false,
    safetyCategory: String(j.safety_category || 'none'),
    typeDa: cleanVal(j.product_type_da),
    observedColour: attrs.colour || '',
    observedWear: j.condition_notes || '',
    suggestedSize: attrs.size || '',
    maerke: String(j.brand || '').trim(),
    model,
    kategori: account.preview && String(j.item_type || '').toLowerCase() === 'clothing' ? 'Tøj' : String(j.category || ''),
    color: attrs.colour || '',
    size: attrs.size || '',
    stand_gaet: CONDITION_DA[String(j.condition_guess || '').toLowerCase()] || '',
    data: [...new Set(facts)].slice(0, 12),
    labelText: String(j.label_text || '').slice(0, 1500),
    modelOnLabel: !!model && !!j.label_text && (String(j.label_text).toLowerCase().replace(/[^a-z0-9]/g, '').includes(model.toLowerCase().replace(/[^a-z0-9]/g, ''))),
    weightKg: (Number(j.weight_kg) > 0 && Number(j.weight_kg) < 500) ? Number(j.weight_kg) : (TYPE_WEIGHT[String(j.item_type || 'other').toLowerCase()] ?? 2),
    searchQuery: searchEn,
    searchQueryDa: String(j.search_da || j.product_da || searchEn).trim(),
    missing: window.SaleGuard.cleanFacts((Array.isArray(j.missing) ? j.missing : []).map(String).filter(Boolean), j.item_type).slice(0, 3),
    answers: {},
    soegeord: [],
    sikkerhed: Number(j.confidence) || 0,
    usikkerhed: '',
  };
}

const DETAIL_LABELS = {
  size: 'Størrelse', capacity: 'Kapacitet', storage: 'Lagerplads', ram: 'RAM',
  voltage: 'Spænding', power: 'Effekt', speed: 'Omdrejningstal',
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
  if (ident.fieldSource.model === 'label' && ocr?.fullSize.includes(false) &&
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

// Strip a model's inline apparel-size guess before composing the Danish title.
const APPAREL_LETTER_SIZE = /(?:^|[\s,;/–—-])(?:størrelse\s*|str\.?\s*|size\s*)?(?:X{0,4}[SL]|M|[2-5]X[SL])\s*$/i;
function clothingTitle(ident, max) {
  const sizeSource = ident.fieldSource?.size;
  const size = (sizeSource === 'user' || (sizeSource === 'label' && !ident.detailConflicts?.includes('size')))
    ? String(ident.details?.size || '').trim() : '';
  const brand = String(ident.maerke || '').trim();
  let type = withoutIdentity(ident.typeDa || ident.vare || '', brand, ident.model);
  for (const suffix of [ident.suggestedSize, size]) {
    const value = String(suffix || '').trim();
    if (value && type.toLocaleLowerCase('da-DK').endsWith(value.toLocaleLowerCase('da-DK'))) {
      const prefix = type.slice(0, -value.length);
      if (prefix && /[\s,;:/–—-]$/.test(prefix)) type = prefix.trimEnd();
    }
  }
  type = type.replace(APPAREL_LETTER_SIZE, '').replace(/(?:[\s,;:/–—-]|(?:\b(?:str\.?|størrelse|size))\s*)+$/i, '').trim() || 'Tøj';
  // With a brand first, ordinary garment nouns follow Danish sentence casing.
  if (brand && !/^[A-ZÆØÅ](?:[-.]|[A-ZÆØÅ])/.test(type)) {
    type = type[0].toLocaleLowerCase('da-DK') + type.slice(1);
  }
  const model = String(ident.model || '').trim();
  const titleModel = model && !APPAREL_LETTER_SIZE.test(model) && ['label', 'user'].includes(ident.fieldSource?.model) ? model : '';
  const base = [brand, type, titleModel].filter(Boolean).join(' ');
  // Never abbreviate or partially include the size. It also remains in the details.
  const ending = size && size.length <= 20 && base.length + size.length + 3 <= max ? ' – ' + size : '';
  if (base.length <= max) return base + ending;
  const shortened = base.slice(0, max + 1).replace(/\s+\S*$/, '');
  return shortened && shortened.length <= max ? shortened : base.slice(0, max).trimEnd();
}

function danishTitle(ident) {
  if (ident.titleEdited && ident.vare) return ident.vare;
  if (account.preview && ident.itemType === 'clothing') return clothingTitle(ident, PLATFORMS.dba.maxTitle);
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

function orderedListings(listings) {
  return Object.fromEntries(Object.keys(PLATFORMS).filter(key => listings[key]).map(key => [key, listings[key]]));
}

function danishDrafts(ident, draft, platforms=['dba', 'gul'].filter(k => settings.platforms[k])) {
  if (!platforms.length) return {};
  const titel = danishTitle(ident);
  const notes = listingNotes(ident, draft);
  const lines = [
    titel.replace(/[.!?]$/, '') + '.',
    !titel.includes(ident.maerke || '') ? 'Mærke: ' + ident.maerke : '',
    !titel.includes(ident.model || '') ? 'Model: ' + ident.model : '',
    notes,
    ...groundedFacts(ident).filter(line => !notes.includes(line)),
    COND_TXT[draft.stand]?.da[1],
    (SHIP_TXT[draft.shipping || settings.shipping] || SHIP_TXT.koeber).da,
  ].filter(Boolean);
  return Object.fromEntries(platforms.map(k => [k, { titel, beskrivelse: lines.join('\n') }]));
}

function platformLangs() {
  const langs = [];
  if (settings.platforms.ebay) langs.push('en');
  if (settings.platforms.tradera) langs.push('sv');
  return langs;
}

const COND_TXT = {
  'Ny': { en: ['New', 'Condition: New, unused.'], da: ['Ny', 'Stand: Ny.'], sv: ['Ny', 'Skick: Nytt, oanvänt.'] },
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
    const item = { type: ident.itemType, product: ident.typeDa || ident.vare, brand: ident.maerke, model: ident.model, category: ident.kategori, facts: window.SaleGuard.cleanFacts(groundedFacts(ident), ident.itemType) };
    const text = await localAsk({
      system: P.LISTING_SYSTEM,
      prompt: P.listingPrompt({ item, notes: listingNotes(ident, draft), langs, seen }),
      maxTokens: 1200, temperature: 0.3,
    });
    const j = extractJson(text);
    const stand = draft.stand || ({ ny: 'Ny', 'som ny': 'Som ny', brugt: 'Brugt, god stand', slidt: 'Brugt, slidt', defekt: 'Defekt eller til reservedele' })[ident.stand_gaet] || '';
    const out = {};
    const map = { ebay: 'en', tradera: 'sv' };
    for (const [pf, l] of Object.entries(map)) {
      if (settings.platforms[pf] && j[l] && (j[l].title || j[l].titel)) {
        const listing = window.SaleGuard.cleanListing(j[l], ident.itemType);
        listing.description = appendWebSpecs(String(listing.description || listing.beskrivelse || ''), ident, pf);
        out[pf] = finishListing(listing, l, stand, draft.shipping || settings.shipping);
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
    try { await account.check(); }
    catch (e) {
      // A temporary TEST server outage must not prevent on-device OCR and an editable draft.
      if (!account.preview || !account.active || e.status === 401) throw e;
    }
    setStep('ocr', 'active');
    const ocr = await runOcr();
    if (id !== runId) return;
    setStep('ocr', ocr ? 'done' : 'skipped');
    setStep('load', 'active');
    await ensureLocalLoaded();
    if (id !== runId) return;
    setStep('load', 'done');
    setStep('see', 'active');
    const ident = await identifyLocal(images, ocr);
    if (id !== runId) return;
    setStep('see', 'done');
    if (needsCheck(ident)) return reviewIdentification(ident);
    state.pendingIdent = ident;
    return runLocalPriceAndWrite(state.visualRequested, id);
  } catch (e) { if (id === runId) fail(e); }
}

async function runLocalPriceAndWrite(allowVisual = false, id) {
  if ((id == null && running) || !state.pendingIdent || !account.active) return;
  running = true;
  const ident = state.pendingIdent;
  if (id == null) {
    id = ++runId;
    state.steps = {};
    state.stepSet = 'localPrice';
  } else {
    state.stepSet = 'localFull';
  }
  go('working');
  try {
    // The local-only pilot never runs legacy unattended marketplace requests.
    // A configured backend retains its separate previously existing workflow.
    const priceAvailable = account.server || (account.preview && !!localAi()?.fetchPage);
    setStep('price', priceAvailable ? 'active' : 'skipped');
    const rs = account.preview ? (await Promise.allSettled([researchPreview(ident)]))[0] :
      account.server ? (await Promise.allSettled([research(ident, allowVisual)]))[0] : {
        status: 'fulfilled', value: { comps: [], note: 'Intet prisopslag er startet. Brug søgelinkene, eller skriv din egen pris.' },
      };
    if (id !== runId) return;
    if (rs.status === 'rejected' && rs.reason.kind === 'restricted') throw rs.reason;
    if (priceAvailable) setStep('price', rs.status === 'fulfilled' ? 'done' : 'failed');
    setStep('write', 'active');
    const seen = !account.preview && rs.status === 'fulfilled' ? rs.value.comps.slice(0, 6).map((c) => c.titel) : [];
    const ls = (await Promise.allSettled([writeListingsLocal(ident, state, seen)]))[0];
    if (id !== runId) return;
    setStep('write', ls.status === 'fulfilled' ? 'done' : 'failed');
    showResult(buildResult(ident, rs, ls, { priceKind: account.preview ? 'preview-evidence' : 'udbudt' }));
  } catch (e) { if (id === runId) fail(e); }
}

function reviewIdentification(ident) {
  state.pendingIdent = ident;
  running = false;
  go('confirm');
}

// Skal brugeren se varen, før appen går videre? Aldrig et modelnummer, der ikke står på mærkaten, uden at spørge.
function needsCheck(ident) {
  if (settings.confirmFirst) return true;
  if (account.preview && isLocal() && ident.itemType === 'clothing' && !ident.model &&
      !ident.lowResolutionLabel && !ident.modelUnverified && ident.sikkerhed >= 0.7 && !(ident.missing || []).length &&
      window.PreviewPricing.requestInput(ident)) return false;
  if (!ident.model) return true;
  if (ident.maerke && !['label', 'user'].includes(ident.fieldSource?.brand)) return true;
  if (ident.modelUnverified || ident.lowResolutionLabel || ident.detailConflicts?.length || (ident.suggestedSize && !ident.details?.size)) return true;
  if (ident.itemType === 'vehicle') return true;
  if ((ident.missing || []).length) return true;
  return ident.fieldSource?.model !== 'label';
}

function modelWarnText(ident) {
  const fs = ident.fieldSource?.model;
  if (ident.lowResolutionLabel) return 'Kladden har et lille billede af mærkaten. Bekræft modelnummeret, eller tag et nærbillede.';
  if (fs === 'label-conflict') return 'Billederne viser forskellige modelnumre. Tjek nummeret på varen, eller lad feltet stå tomt.';
  if (fs === 'label-approx') return `På mærkaten står der ${ident.labelModelText}, men AI'en læste ${ident.modelCorrectedFrom || ident.model}. De ligner hinanden, men kan være to forskellige varianter. Tjek nummeret på varen, eller tag et nærbillede.`;
  if (fs === 'label-only') return `Tekstlæseren fandt ${ident.labelModelText} på mærkaten, men AI'en så ikke noget modelnummer. Tjek at det er rigtigt, eller tag et nærbillede.`;
  return `Robotten mener, det er ${ident.model}, men kunne ikke finde det i teksten på billederne. Tag et nærbillede af typeskiltet eller mærkaten, eller ret modellen herunder.`;
}

// Modelfeltet: retter brugeren modellen, rettes den også i varenavn og søgeord (hvis den stod der).
function modelField(ident, hint, updateQueries) {
  let prev = ident.model || '';
  return h('div', { class: 'field' },
    h('label', { for: 'c-model' }, 'Model'),
    h('input', { type: 'text', id: 'c-model', value: prev, oninput: (e) => {
      const next = e.target.value;
      if (prev && !ident.titleEdited && ident.vare.includes(prev)) {
        ident.vare = ident.vare.split(prev).join(next);
        $('#c-name').value = ident.vare;
      }
      updateQueries(prev, next);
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
      $('#' + id).value = ident[key];
    }
  };
  const field = (id, label, value, key, hint) => h('div', { class: 'field' },
    h('label', { for: id }, label),
    h('input', { type: 'text', id, value: value || '', oninput: (e) => {
      if (key === 'maerke') { ident.webSpecs = []; updateQueries(ident.maerke, e.target.value); }
      ident[key] = e.target.value;
      if (key === 'vare') ident.titleEdited = true;
      if (key === 'maerke') { ident.fieldSource ||= {}; ident.fieldSource.brand = 'user'; }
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
      } }), h('span', { class: 'hint' }, hint))];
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
      field('c-brand', 'Mærke', ident.maerke, 'maerke', ident.detailConflicts?.includes('brand') ? 'Forskellige mærker på billederne. Tjek mærket.' :
        ident.fieldSource?.brand === 'label' ? 'Aflæst på mærkaten.' : 'Tjek mærket, eller lad feltet stå tomt.'),
      ident.modelUnverified ? h('div', { class: 'notice warn', id: 'model-warn' }, h('strong', {}, 'Tjek modelnummeret'),
        modelWarnText(ident),
        state.photos.length < 4 ? h('button', { class: 'btn quiet small', id: 'btn-closeup', style: 'margin-top:10px', onclick: () => { state.rerunAfterPhoto = true; $('#file-camera').click(); } }, icon('plus'), 'Tag nærbillede og læs igen') : null) : null,
      modelField(ident, ident.fieldSource?.model === 'label'
        ? 'Læst ens af både tekstlæser og AI.'
        : ident.model ? 'Tjek det mod etiketten. Priserne findes ud fra modellen.' : 'Udfyld, hvis du kender den. Ellers bruges mærke og type.', updateQueries),
      ...detailFields,
      ident.observedColour ? field('c-colour', 'Synlig farve', ident.observedColour, 'observedColour', 'Visuelt forslag fra billederne.') : null,
      ident.observedWear ? field('c-wear', 'Synlige spor eller fejl', ident.observedWear, 'observedWear', 'Visuelt forslag fra billederne.') : null,
      questions.length ? h('h2', { class: 'section-title' }, 'Robotten mangler') : null,
      ...questions,
      field('c-query', 'Søgeord (eBay)', ident.searchQuery, 'searchQuery'),
      field('c-query-da', 'Søgeord til manuelt opslag på DBA', ident.searchQueryDa, 'searchQueryDa'),
      state.photos.length ? visualChoice('c-visual', state.visualRequested) : null,
      (ident.ocr && ident.ocr.text) || ident.labelText ? h('details', { class: 'comps' }, h('summary', {}, 'Tekst, robotten læste på billedet'), h('p', { class: 'hint', style: 'padding:0 16px 12px;white-space:pre-wrap' }, (ident.ocr && ident.ocr.text) || ident.labelText)) : null,
      h('button', { class: 'btn go', id: 'btn-confirm', onclick: () => {
        ident.vare = String(ident.vare || '').trim(); ident.model = String(ident.model || '').trim(); ident.maerke = String(ident.maerke || '').trim();
        if (!ident.titleEdited) ident.vare = danishTitle(ident);
        ident.searchQuery = (ident.searchQuery || [ident.maerke, ident.model].filter(Boolean).join(' ') || ident.vare).trim();
        ident.searchQueryDa = (ident.searchQueryDa || ident.searchQuery).trim();
        ident.modelUnverified = false; // brugeren har set og godkendt modellen
        if (ident.fieldSource) {
          ident.fieldSource.model = ident.model ? (ident.fieldSource.model === 'label' ? 'label' : 'user') : 'none';
          if (ident.maerke && ident.fieldSource.brand !== 'label') ident.fieldSource.brand = 'user';
        }
        ident.soegeord = [ident.searchQuery, ident.searchQueryDa].filter(Boolean); // sky-prissøgningen bruger de godkendte søgeord
        const allowVisual = !!$('#c-visual')?.checked;
        if (isLocal()) runLocalPriceAndWrite(allowVisual); else { state.pendingIdent = null; runCloudContinue(ident, undefined, allowVisual); }
      } }, isLocal() && !account.server && !account.preview ? 'Skriv annonce på telefonen' : 'Find pris og skriv annonce')),
  ];
}

/* ---------- AI-model (lokal) ---------- */
function viewModel(intro = false) {
  const m = currentModel();
  const st = local.status;
  const out = [intro ? topBar({ title: 'Kom godt i gang' }) :
    topBar({ left: h('button', { class: 'icon-btn', 'aria-label': 'Tilbage', onclick: () => go(state.backFromModel || 'home') }, icon('back'), 'Tilbage'), right: h('span', { class: 'bar-title' }, 'AI-model') })];
  const body = h('div', { class: 'stack' });
  if (intro) {
    body.append(h('div', { class: 'notice' },
      h('strong', {}, 'Din AI kører på telefonen'),
      'Den lokale AI genkender varen, læser mærkater og skriver annoncen på din telefon. Dine fotos og kladder gemmes på telefonen.',
      h('p', {}, 'Vælg én af de to gratis modeller nedenfor. Du henter den én gang, gerne på Wi-Fi. Derefter er den klar uden abonnement eller AI-nøgle.')),
      h('p', { class: 'hint' }, (account.server ? 'Prisopslag bruger nettet og sender oplysninger om varen. ' :
        (account.preview ? 'TEST kan søge offentlige annoncer på Gul & Gratis, anonymt. Kun gennemgåede søgeord sendes, ikke fotos. ' : 'Prisopslag bruger nettet, men den lokale kladde starter ikke et opslag. Når du selv åbner et søgelink, får salgssiden kun søgeordene. ')) +
        'Hvis du opretter et opslag, så log ind direkte på salgssiden. Salgsassistent beder ikke om din adgangskode til salgssiden. Siden kan modtage annoncetekst og billeder til kladden. Du gør selv annoncen offentlig ved at trykke Udgiv på salgssiden.'));
    if (account.server || !isLocal()) {
      body.append(h('p', { class: 'hint' }, 'Hvis du vælger Sky-AI eller frivillig billedsøgning, kan varefotos blive sendt til den valgte tjeneste. Hvis din konto kræver billedkontrol, får du besked, før billederne sendes.'));
    }
  } else {
    body.append(h('div', { class: 'notice' },
      h('strong', {}, 'Gratis AI på telefonen'),
      'Vælg den lille eller store model. Den hentes én gang og gemmes i appens private lager. Modellen læser de varefotos, du vælger, og skriver annoncetekst uden en AI-nøgle.'));
  }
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
    body.append(h('div', { class: 'notice' }, h('strong', {}, `Hent AI-modellen (${gb(m.size)})`), 'Den hentes én gang og kører derefter på telefonen uden nøgle og abonnement. Brug wifi.'));
    if (local.error) body.append(h('div', { class: 'notice warn' }, h('strong', {}, 'Download stoppede'), local.error));
    body.append(h('button', { class: 'btn go', id: 'btn-download', onclick: downloadModel }, partial ? `Fortsæt download (${gb(st.partialBytes)} hentet)` : 'Hent AI-model'));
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
function setPrice(dkk, { tick = true, manual = true } = {}) {
  const r = state.result;
  if (r.priceKind === 'preview-evidence') r.previewManualPrice = manual;
  r.priceDkk = Math.max(0, Math.round(dkk));
  const input = $('#price-input');
  if (input && document.activeElement !== input) input.value = r.priceDkk || '';
  const tag = $('.tag');
  if (tag && tick) { tag.classList.remove('tick'); void tag.offsetWidth; tag.classList.add('tick'); }
  const el = $('#panel-price');
  if (el) fillPanelPrice(el);
  const facebook = $('#facebook-export-text');
  if (facebook) facebook.value = facebookDraftText(r);
  persistResult();
}

function persistResult(result = state.result) {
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
  const p = platformPrice(state.tab, state.result.priceDkk);
  const nodes = [h('b', {}, `Pris: ${p.main}`)];
  if (p.extra) nodes.push(h('span', {}, ` · ${p.extra}`));
  el.replaceChildren(...nodes);
}

function stepPrice(direction) {
  const r = state.result;
  const v = r.priceDkk || 0;
  const step = v < 200 ? 5 : v < 1000 ? 10 : v < 5000 ? 50 : 100;
  setPrice(Math.max(0, v + direction * step));
}

function localMarketQuery(ident) {
  const part = (value) => String(value || '').trim().replace(/\s+/gu, ' ');
  const query = [ident.maerke, ident.model, ident.typeDa || ident.product, ident.size].map(part).filter(Boolean).join(' ');
  return query.length <= 100 && /^[\p{L}\p{M}\p{N}\s.,+()'’/\-]+$/u.test(query) ? query : '';
}

function viewResult() {
  const r = state.result;
  const out = [
    topBar({
      left: h('button', { class: 'icon-btn', id: 'btn-home', 'aria-label': 'Tilbage til forsiden', onclick: () => { state.photos = []; state.stand = ''; state.notes = ''; saveDraftForm(); saveDraft(); go('home'); } }, icon('back'), 'Ny vare'),
      right: h('button', { class: 'icon-btn', 'aria-label': 'Indstillinger', onclick: () => go('settings') }, icon('gear')),
    }),
  ];

  const clothing = account.preview && r.ident.itemType === 'clothing';
  out.push(h('h1', { class: 'item-name' }, clothing ? danishTitle(r.ident) : r.name),
    h('p', { class: 'item-sub' }, [clothing ? 'Tøj' : r.ident.kategori, r.stand].filter(Boolean).join(' · ')));

  if (!isLocal() || localAi()) {
    out.push(h('button', { class: 'btn quiet small', id: 'btn-fix', style: 'margin-top:10px', onclick: () => {
      state.pendingIdent = structuredClone(r.ident);
      if (state.photosFor !== r.id || !state.photos.length) state.photos = listingThumbs(r).map((t) => ({ dataUrl: t, thumb: t }));
      state.photosFor = null;
      state.stand = r.stand || '';
      state.notes = r.notes || '';
      state.visualRequested = false;
      go('confirm');
    } }, isLocal() && !account.server ? 'Forkert vare? Ret oplysningerne' : 'Forkert vare? Ret og søg igen'));
  }
  if (!r.ident.model) out.push(h('p', { class: 'hint', style: 'margin-top:10px' }, 'Intet modelnummer fundet. Sammenlign varer med samme mærke og type. Tjek pris og detaljer før udgivelse.'));

  if (r.ident.sikkerhed && r.ident.sikkerhed < 0.6) {
    out.push(h('div', { class: 'notice warn', style: 'margin-top:12px' },
      h('strong', {}, 'Robotten er usikker på varen'),
      r.ident.usikkerhed || 'Tjek navnet og modelnummeret, før du bruger prisen.'));
  }

  // Varer uden mærke/model (møbler, tøj ...) har ofte en meget bred prisspredning.
  if (r.stats && r.stats.n >= 4 && r.stats.q1 > 0 && r.stats.q3 / r.stats.q1 >= 4) {
    out.push(h('div', { class: 'notice', style: 'margin-top:12px' },
      h('strong', {}, 'Priserne svinger meget'),
      `Lignende varer sælges fra ${fmt(r.stats.q1)} til ${fmt(r.stats.q3)} kr. Mærke, størrelse og stand betyder meget her, så se på de fundne annoncer og ret prisen, hvis din vare er finere eller mere almindelig.`));
  }

  // prisskiltet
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
        'data-strategy': k,
        'aria-pressed': String(r.strategy === k),
        disabled: r.priceKind === 'preview-evidence' && !r.stats && !r.previewQuote,
        onclick: () => {
          r.strategy = k;
          const estimate = resultStrategyPrice(r, k);
          if (estimate) setPrice(niceDkk(estimate), { manual: false });
          else persistResult(r);
          for (const b of document.querySelectorAll('.seg button')) b.setAttribute('aria-pressed', String(b.dataset.strategy === k));
        },
      }, s.label, (r.stats || r.previewQuote) ? h('small', { class: 'seg-price' }, fmt(niceDkk(resultStrategyPrice(r, k))) + ' kr.') : null))),
    h('div', { class: 'row', style: 'width:100%' },
      h('button', { class: 'btn quiet small', 'aria-label': 'Sænk prisen', onclick: () => stepPrice(-1) }, '− Billigere'),
      h('button', { class: 'btn quiet small', 'aria-label': 'Hæv prisen', onclick: () => stepPrice(1) }, '+ Dyrere'))));

  // beviser for prisen
  if (r.previewQuote) {
    const q = r.previewQuote;
    out.push(h('p', { class: 'stats', id: 'preview-sold-source' },
      'De tre forslag bygger på sammenlignelige salg på Tradera i Sverige: ', h('b', {}, `${fmt(q.low)} / ${fmt(q.suggested)} / ${fmt(q.high)} SEK`),
      '. Omregnet til DKK. Tradera oplyser ikke de enkelte salg eller en standfordeling. ',
      h('a', { href: 'https://api.tradera.com/documentation/changelog', target: '_blank', rel: 'noopener noreferrer' }, 'Priskildens metode')));
  } else if (r.stats) {
    const s = r.stats;
    out.push(h('p', { class: 'stats' },
      'Midtpris ', h('b', {}, `${fmt(s.median)} kr.`), ` af ${s.n} ${s.usedSold ? 'solgte' : 'annoncer'} · gennemsnit `, h('b', {}, `${fmt(s.mean)} kr.`),
      ` · fra ${fmt(s.min)} til ${fmt(s.max)} kr.`));
    if (s.n < 3) out.push(h('div', { class: 'notice warn', style: 'margin-top:10px' }, h('strong', {}, 'Få sammenligninger'), 'Prisen er et groft bud. Tjek listen herunder, før du bruger den.'));
  } else {
    out.push(h('div', { class: 'notice warn' }, h('strong', {}, r.comps.length ? 'Skriv din egen pris' : 'Ingen priser fundet'),
      r.errors?.research || r.note || 'Skriv din egen pris på skiltet.'));
  }
  if (r.stats && previewLikeNew(r.ident,r.stand)) out.push(h('p', {class:'hint'}, 'Som ny sammenlignes med udbudspriser på brugtmarkedet. Tjek standen i de viste annoncer.'));
  if (r.priceKind === 'preview-evidence' && !r.previewQuote && r.stats?.sourceCounts) {
    const basis = Object.entries(r.stats.sourceCounts);
    out.push(h('p', {class:'stats',id:'preview-price-basis'},
      'Annoncer i prisgrundlaget: ' + basis.map(([name,count])=>name + ': ' + count).join(' · ') +
      (basis.length === 1 ? '. Kun ét marked havde brugbart prisgrundlag.' : '.')));
  }
  if (r.previewSources?.length) out.push(h('p', { class:'stats', id:'preview-source-status' },
    r.previewSources.map(({name,state}) => name + ': ' + state).join(' · ')));
  if (r.sources) {
    const names = { ebay: 'eBay', dba: 'DBA', gul: 'GulogGratis' };
    out.push(h('p', { class: 'stats' }, Object.entries(r.sources).map(([k, v]) => v.ok ? `${names[k] || k}: ${v.matched} af ${v.found} annoncer ${r.ident.model ? "var samme model" : "lignede din vare"}` : `${names[k] || k}: ${v.error}`).join(' · ') + '.'));
  }
  if ((r.priceKind === 'udbudt' || r.priceKind === 'preview-evidence') && r.comps.length) {
    const checkedEbay = r.comps.every((c) => c.kilde === 'eBay DE' && c.checkedAt);
    out.push(h('p', { class: 'stats' }, (checkedEbay ? 'Udbudspriser fra eBay Tyskland.' : r.comps.every(c => c.kilde === 'Gul & Gratis') ? 'Udbudspriser fra Gul & Gratis.' : 'Udbudspriser fra de viste annoncer.') +
      (r.ident.model ? ' Beløbene i kroner er omtrentlige.' : ' Lignende varer kan have en anden model, stand eller størrelse.')));
  }
  if (r.previewQuote || r.comps.some((c) => c.valuta && c.valuta !== 'DKK')) {
    out.push(h('p', { class: 'hint', id: 'fx-hint' }, settings.ratesAt
      ? `Valutakurser: ${settings.ratesSource || 'ukendt kilde'}, ${settings.ratesAt}.`
      : 'Fremmed valuta er omregnet med indbyggede ca.-kurser uden dato.'));
  }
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
            c.manual ? 'Manuelt tilføjet' : '',
            c.google ? 'Google fandt billedet' : c.match === 'visual' || c.visual ? 'Billedmatch' : c.match === 'similar' ? 'Lignende vare' : '',
            c.checkedAt ? 'Tjekket ' + new Date(c.checkedAt).toLocaleDateString('da-DK') : '',
            dkk ? `ca. ${fmt(dkk)} kr.` : ''].filter(Boolean).join(' · ')));
      }))));
  }
  out.push(h('details', { class: 'comps', id: 'manual-comp' },
    h('summary', {}, 'Tilføj sammenligning fra en anden side'),
    h('p', { class: 'hint', style: 'padding:0 16px' }, r.priceKind === 'preview-evidence' ? 'En manuel sammenligning er en note til dig. Den ændrer ikke de dokumenterede automatiske prisforslag.' : 'Find varen på en salgsside via søge-linksene nedenfor (fx Tradera eller Vinted), og indtast det, du ser. Din indtastning tæller med i prislejet og markeres som manuel.'),
    h('div', { style: 'padding:0 16px 12px;display:grid;gap:8px' },
      h('div', { class: 'field' }, h('label', { for: 'mc-title' }, 'Titel'), h('input', { type: 'text', id: 'mc-title', placeholder: 'Fx: IKEA kontorstol sort' })),
      h('div', { class: 'field' }, h('label', { for: 'mc-price' }, 'Pris'), h('input', { type: 'text', id: 'mc-price', inputmode: 'decimal', placeholder: 'Fx: 250' })),
      h('div', { class: 'field' }, h('label', { for: 'mc-currency' }, 'Valuta'), h('select', { id: 'mc-currency' }, ['DKK', 'SEK', 'USD', 'EUR', 'GBP', 'NOK'].map((c) => h('option', { value: c }, c)))),
      h('div', { class: 'field' }, h('label', { for: 'mc-source' }, 'Kilde'), h('input', { type: 'text', id: 'mc-source', placeholder: 'Fx: Tradera, Vinted, Facebook' })),
      h('div', { class: 'field' }, h('label', { for: 'mc-url' }, 'Link (valgfrit, https)'), h('input', { type: 'text', id: 'mc-url', placeholder: 'https://…' })),
      h('button', { class: 'btn quiet small', id: 'btn-add-comp', onclick: addManualComp }, 'Tilføj sammenligning'))));
  // Manuelle søge-links på tværs af platforme (brugerstyret handoff). Virker også
  // når appen ikke kunne hente priser, og respekterer at brugeren selv søger/loger ind.
  const localHandoff = isLocal() && (!account.server || account.preview);
  const reviewClothing = localHandoff && account.preview && r.ident.itemType === 'clothing';
  const manualQuery = reviewClothing ? window.PreviewPricing.handoffQuery(r.ident) :
    localHandoff ? localMarketQuery(r.ident) : r.ident.searchQuery || r.name;
  const manualQueryDa = localHandoff ? manualQuery : r.ident.searchQueryDa || r.name;
  const manualLinks = [
    ['DBA', 'https://www.dba.dk/recommerce/forsale/search?q=' + encodeURIComponent(manualQueryDa), manualQueryDa],
    ['GulogGratis', 'https://www.guloggratis.dk/kategori/q-' + encodeURIComponent(manualQueryDa), manualQueryDa],
    ['eBay', 'https://www.ebay.com/sch/i.html?_nkw=' + encodeURIComponent(manualQuery), manualQuery],
    ['Tradera', 'https://www.tradera.com/search?q=' + encodeURIComponent(manualQuery), manualQuery],
    ...(localHandoff ? [['Vinted', 'https://www.vinted.dk/catalog?search_text=' + encodeURIComponent(manualQuery), manualQuery]] : []),
  ].filter(([, , q]) => q);
  if (manualLinks.length) out.push(h('div', { id: 'local-price-links' },
    localHandoff ? h('p', { class: 'hint' }, `Når du åbner en side, sendes kun disse søgeord: ${manualQuery}. Ingen fotos sendes.`) : null,
    h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px;margin-top:12px' },
      manualLinks.map(([name, href]) => h('a', { class: 'btn quiet small', href, target: '_blank', rel: 'noopener noreferrer' }, `Søg selv på ${name}`)))));
  if (reviewClothing && manualQuery) out.push(h('div', {class:'row',style:'flex-wrap:wrap;gap:8px;margin-top:8px'},
    h('a', {class:'btn quiet small',id:'test-google-discovery',target:'_blank',rel:'noopener noreferrer',
      href:'https://www.google.com/search?q='+encodeURIComponent(manualQuery)}, 'Find lignende varer på Google'),
    h('p', {class:'hint'}, 'Google åbner i browseren. Søgeresultater bliver ikke automatisk til prisforslag.')));
  if (account.preview && r.priceKind === 'preview-evidence' && (account.server || localAi()?.fetchPage) && previewPriceInput(r.ident)) {
    out.push(h('div', {class:'row',style:'flex-wrap:wrap;gap:8px;margin-top:10px'},
      h('button', {class:'btn quiet small',id:'btn-test-price-retry',onclick:()=>retryPreviewPrices()}, 'Opdater priser'),
      localAi()?.fetchPage ? h('button', {class:'btn quiet small',id:'btn-deep-search',onclick:()=>retryPreviewPrices({deep:true})}, 'Søg dybt – grundig søgning') : null));
  }
  if (!localHandoff && !(account.preview && isLocal())) out.push(h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px;margin-top:10px' },
    h('button', { class: 'btn quiet small', id: 'btn-refresh-prices', onclick: refreshPrices }, 'Opdater priser'),
    h('button', { class: 'btn quiet small', id: 'btn-deep-search', onclick: deepSearch }, 'Søg dybt – grundig søgning')));
  if (r.deepQueries?.length) out.push(h('p', { class: 'hint' }, `Dyb søgning brugte: ${r.deepQueries.join(' · ')}`));

  // annoncer
  const keys = Object.keys(r.listings || {});
  if (r.errors?.listings) {
    out.push(h('div', { class: 'notice warn', style: 'margin-top:20px' }, h('strong', {}, 'Annoncerne blev ikke skrevet'), r.errors.listings,
      h('button', { class: 'btn small quiet', style: 'margin-top:10px', onclick: regenerateListings }, 'Skriv annoncerne igen')));
  }
  if (keys.length) {
    if (!keys.includes(state.tab)) state.tab = keys[0];
    out.push(h('button', { class: 'btn go', id: 'btn-publish-all', style: 'margin-top:22px', onclick: publishAll }, icon('out'), `Lav opslag på alle ${keys.length} sider`));
    out.push(h('div', { class: 'tabs', role: 'tablist' }, keys.map((k) => h('button', {
      role: 'tab', 'aria-selected': String(state.tab === k),
      onclick: () => { state.tab = k; render(); },
    }, PLATFORMS[k].name))));
    out.push(h('p', { class: 'hint', style: 'margin:6px 0 0' }, 'Swipe til venstre for næste platform · til højre for tilbage'));
    out.push(listingPanel(state.tab));
    if (!r.errors?.listings) out.push(h('button', { class: 'btn quiet small', id: 'btn-regenerate-listings', onclick: regenerateListings }, 'Skriv udkastet igen'));
  }
  if (account.preview && account.previewBrowserMarkets?.includes('vinted') && r.ident.itemType==='clothing' && keys.length &&
      window.SaleGuard.check(r.ident).allowed) out.push(vintedHandoff(r));
  if (account.preview && keys.length) {
    const facebook = facebookDraftText(r);
    if (window.SaleGuard.check({ ...r.ident, product: [r.name, facebook].join(' ') }).allowed) {
      out.push(facebookHandoff(facebook));
    }
  }
  return out;
}

function vintedHandoff(r) {
  // Export only. Vinted gets no text, prices or images until the user pastes/uploads them.
  const draft = danishDrafts(r.ident,r,['vinted']).vinted;
  const text = [draft.titel,draft.beskrivelse].join('\n\n');
  return h('section', {class:'panel', id:'vinted-export'},
    h('h2', {}, 'Vinted: kladde til manuel udgivelse'),
    h('p', {class:'hint'}, 'Kopiér kladden. Log ind på Vinted, indsæt tekst, tilføj billeder, og udgiv selv. Ingen oplysninger sendes ved at åbne siden.'),
    h('label', {for:'vinted-export-text'}, 'Din Vinted-kladde'),
    h('textarea', {id:'vinted-export-text', readOnly:true}, text),
    h('button', {class:'btn quiet small', onclick:async()=>{
      try { await navigator.clipboard.writeText(text); toast('Vinted-kladden er kopieret.'); }
      catch { const area=$('#vinted-export-text'); area.focus(); area.select(); toast('Kopiér den markerede kladde.'); }
    }}, 'Kopiér Vinted-kladde'),
    h('a', {class:'btn quiet small',id:'btn-vinted-handoff',href:'https://www.vinted.dk/items/new',target:'_blank',rel:'noopener noreferrer'}, 'Åbn Vinted'));
}

// TEST: plain-text export only. Never pass any listing data to Facebook.
function facebookDraftText(r) {
  const draft = danishDrafts(r.ident, r, ['facebook']).facebook;
  return [draft.titel, draft.beskrivelse, r.priceDkk > 0 ? `Pris: ${fmt(r.priceDkk)} kr.` : ''].filter(Boolean).join('\n\n');
}

function facebookHandoff(text) {
  const area = h('textarea', {id:'facebook-export-text', readOnly:true}, text);
  return h('section', {class:'panel', id:'facebook-export'},
    h('h2', {}, 'Facebook Marketplace: kladde til manuel udgivelse'),
    h('p', {class:'hint'}, 'Kopiér kladden. Log selv ind på Facebook, indsæt tekst og pris, tilføj billeder, og udgiv selv. Appen sender ingen annonceoplysninger, når du åbner siden.'),
    h('label', {for:'facebook-export-text'}, 'Din Facebook-kladde'),
    area,
    h('button', {class:'btn quiet small', id:'btn-facebook-copy', onclick:async()=>{
      try { await navigator.clipboard.writeText(area.value); toast('Facebook-kladden er kopieret.'); }
      catch { area.focus(); area.select(); toast('Kopiér den markerede kladde.'); }
    }}, 'Kopiér Facebook-kladde'),
    h('a', {class:'btn quiet small', id:'btn-facebook-handoff', href:'https://www.facebook.com/marketplace/create/item',
      target:'_blank', rel:'noopener noreferrer'}, 'Åbn Facebook Marketplace'));
}

/* ---------- opslag på salgssiderne ---------- */
const PUB_ORDER = ['dba', 'gul', 'tradera', 'ebay'];
const listingThumbs = (r) => r.thumbs?.length ? r.thumbs : r.thumb ? [r.thumb] : [];

function publishData(pf) {
  const r = state.result;
  const l = r.listings[pf];
  const images = state.photos.length && state.photosFor === r.id ? state.photos.map((p) => p.dataUrl) : listingThumbs(r);
  return {
    title: l.titel,
    description: l.beskrivelse,
    price: r.priceDkk || 0,
    priceSek: r.priceDkk ? Math.round(r.priceDkk / settings.rates.SEK / 10) * 10 : 0,
    priceForeign: r.priceDkk ? Math.round(r.priceDkk / settings.rates.USD) : 0,
    condition: r.stand || '',
    weightKg: r.packageWeightKg || r.ident.weightKg || 0,
    weightEstimated: !r.packageWeightKg,
    categoryHint: [r.ident.kategori, r.ident.typeDa || r.ident.product, r.ident.vare].filter(Boolean).join(' '),
    searchQuery: r.ident.searchQuery || r.ident.model || r.name,
    images,
  };
}

let publishing = false;

async function openPublisher(pf, site, d) {
  const ai = localAi();
  if (!ai || !ai.openPublisher) {
    try { await navigator.clipboard.writeText(`${d.title}\n\n${d.description}`); } catch (e) { /* ignorer */ }
    window.open(site.start, '_blank', 'noopener');
    return;
  }
  await ai.openPublisher({ url: site.start, title: site.name, script: window.Publishers.script(pf, d), account: account.id });
}

async function publish(sites) {
  const r = state.result;
  if (!account.active || !r || publishing || !sites.length) return;
  const data = sites.map((pf) => ({ pf, site: window.Publishers.SITES[pf], d: publishData(pf) }));
  for (const { d } of data) {
    const safety = window.SaleGuard.check({ ...r.ident, product: [r.name, d.title, d.description].join(' ') });
    if (!safety.allowed) { toast(safety.message); return; }
  }
  // Feltvalidering før salgssiden åbnes: platformens egne krav til overskrift,
  // beskrivelse og pris. Køretøjer kopieres som tekst uden priskrav, som før.
  const vehicle = r.ident.itemType === 'vehicle';
  for (const { pf, d } of data) {
    const check = window.ListingValidate.validate({
      title: d.title, description: d.description, priceDkk: r.priceDkk,
      maxTitle: PLATFORMS[pf].maxTitle, requirePrice: !vehicle,
    });
    if (!check.ok) { toast(`${PLATFORMS[pf].name}: ${check.errors[0].message}`); return; }
  }
  if (vehicle) {
    const { title, description } = data[0].d;
    try { await navigator.clipboard.writeText(`${title}\n\n${description}`); toast('Teksten til køretøjet er kopieret.'); }
    catch { toast('Teksten kunne ikke kopieres.'); }
    return;
  }
  if (!r.priceDkk) { toast('Skriv en pris på prisskiltet først.'); return; }
  const images = data[0].d.images;
  if (!images.length) { toast('Tag et nyt varefoto for at åbne salgssiden.'); return; }
  if (account.server && !window.confirm('Inden salgssiden åbnes, sender Salgsassistent varefotos til Google til sikkerhedskontrol. Fortsæt?')) return;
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
      // Faktisk status: salgssiden blev åbnet med kladden. Om brugeren selv udgiver,
      // ved appen ikke - overblikket viser derfor "åbnet", aldrig "udgivet".
      r.listingOpened ||= {};
      r.listingOpened[pf] = Date.now();
      persistResult(r);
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
  const def = PLATFORMS[pf];
  const l = r.listings[pf];
  const priceEl = h('p', { class: 'panel-price', id: 'panel-price' });
  fillPanelPrice(priceEl);
  const counter = h('div', { class: 'counter' });
  const updateCounter = (v) => {
    counter.textContent = `${v.length} af ${def.maxTitle} tegn`;
    counter.classList.toggle('over', v.length > def.maxTitle);
  };
  updateCounter(l.titel);
  const copy = async (text, what) => {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const ta = h('textarea', { style: 'position:fixed;opacity:0' }, text);
      document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
    }
    toast(ok ? `${what} er kopieret` : 'Kunne ikke kopiere. Hold fingeren på teksten og vælg kopiér.');
  };
  return h('section', { class: 'panel', role: 'tabpanel' },
    priceEl,
    r.ident.itemType !== 'vehicle' ? h('div', { class: 'field' },
      h('label', { for: 'l-package-weight' }, 'Pakkevægt (kg, valgfri)'),
      h('input', { type: 'text', inputmode: 'decimal', id: 'l-package-weight',
        value: r.packageWeightKg ? String(r.packageWeightKg).replace('.', ',') : '',
        'aria-describedby': 'shipping-summary', onchange: (e) => {
          const input = e.target.value.trim();
          const weight = Number(input.replace(',', '.'));
          if (input && (!/^\d+(?:[.,]\d+)?$/.test(input) || !(weight > 0 && weight < 500))) {
            e.target.value = r.packageWeightKg ? String(r.packageWeightKg).replace('.', ',') : '';
            toast('Skriv en pakkevægt mellem 0 og 500 kg.');
            return;
          }
          r.packageWeightKg = weight;
          persistResult(r);
        } }),
      h('p', { class: 'hint', id: 'shipping-summary' },
        (SHIPPING[r.shipping] || SHIPPING.koeber) + '.',
        r.ident.weightKg > 0 ? ` Anslået varevægt: ${Number(r.ident.weightKg).toLocaleString('da-DK')} kg. Salgssiden beregner portobeløbet, hvor den understøtter det.` : '')) : null,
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

let refreshingPrices = false;
// Henter aktuelle markedspriser for samme vare uden at identificere den igen.
// Sælgerens valgte pris, strategi og redigerede annoncetekst bevares; de nye
// sammenligninger vises, og strategiknapperne kan anvende det nye prisleje.
async function refreshPrices() {
  const r = state.result;
  if (!r || refreshingPrices || running || !account.active || (isLocal() && !account.server)) return;
  refreshingPrices = true;
  toast('Opdaterer priser…');
  try {
    const rs = await research(r.ident, false);
    if (state.result !== r) return;
    // Manuelt tilføjede sammenligninger må ikke forsvinde ved opdatering.
    const manual = (r.comps || []).filter((c) => c.manual);
    r.comps = window.Market.dedupComps([...manual, ...rs.comps]);
    r.sources = rs.sources || null;
    r.note = rs.note || '';
    r.nypris = rs.nypris || null;
    const exact = r.comps.filter((c) => !c.sandbox && (c.match === 'model' || !c.match));
    const similar = r.comps.filter((c) => !c.sandbox && c.match === 'similar' && c.stand === r.target);
    r.stats = computeStats(r.ident.model ? exact : similar.length >= 3 ? similar : [], r.target);
    r.errors ||= {};
    r.errors.research = '';
    persistResult(r);
    if (state.result === r && screen === 'result') render();
    toast(r.stats ? `Priser opdateret: ${r.comps.length} sammenligninger` : 'Priser opdateret – ingen sikre sammenligninger');
  } catch (e) {
    if (state.result === r) toast((e && e.message) || 'Priserne kunne ikke opdateres. De seneste hentede priser vises stadig.');
  } finally { refreshingPrices = false; }
}

// Manuel sammenligning: brugeren indtaster en pris, de selv har set på en anden
// salgsside (fx Tradera/Vinted, hvor automatisk søgning ikke er tilladt).
// Indtastningen er brugerens eget udsagn, markeres "Manuelt tilføjet" og tæller
// med i prislejet på samme vilkår som andre sammenligninger.
let previewPriceRefreshing = false;
async function retryPreviewPrices({deep=false} = {}) {
  const r = state.result;
  if (!r || r.priceKind !== 'preview-evidence' || !account.active || previewPriceRefreshing || running) return;
  previewPriceRefreshing = true;
  const buttons = [$('#btn-test-price-retry'), $('#btn-deep-search')].filter(Boolean);
  for (const button of buttons) button.disabled = true;
  const btn = deep ? $('#btn-deep-search') : $('#btn-test-price-retry');
  if (btn) btn.textContent = deep ? 'Søger dybt…' : 'Henter priser…';
  try {
    const target = previewLikeNew(r.ident,r.stand) ? 'brugt' : r.target;
    const data = await researchPreview(r.ident, target, {deep});
    if (r !== state.result) return;
    r.comps = [...data.comps, ...r.comps.filter(c => c.manual)];
    r.previewQuote = data.previewQuote || null;
    r.previewSources = data.previewSources || [];
    r.deepQueries = data.deepQueries || [];
    r.target = target;
    r.stats = previewStats(r.comps,target);
    r.note = data.note;
    r.errors ||= {};
    r.errors.research = '';
    if (r.previewManualPrice === false || (r.previewManualPrice == null && !r.priceDkk)) {
      const estimate = resultStrategyPrice(r, r.strategy);
      r.priceDkk = estimate ? niceDkk(estimate) : 0;
      r.previewManualPrice = false;
    }
    persistResult(r);
  } catch (e) {
    if (r === state.result) {
      if (e.previewSources?.length) r.previewSources = e.previewSources;
      toast(e.message || 'Prisopslaget kunne ikke gennemføres.');
    }
  } finally {
    previewPriceRefreshing = false;
    if (r === state.result && screen === 'result') render();
  }
}

function addManualComp() {
  const r = state.result;
  if (!r) return;
  const title = String($('#mc-title')?.value || '').trim();
  const price = Number(String($('#mc-price')?.value || '').replace(/\s/g, '').replace(',', '.'));
  const currency = $('#mc-currency')?.value || 'DKK';
  const source = String($('#mc-source')?.value || '').trim() || 'Manuel';
  const url = String($('#mc-url')?.value || '').trim();
  if (!title) { toast('Skriv en titel på sammenligningen.'); return; }
  if (!Number.isFinite(price) || price <= 0) { toast('Skriv en pris større end 0.'); return; }
  if (url && !/^https:\/\//.test(url)) { toast('Link skal starte med https:// – eller lad feltet være tomt.'); return; }
  r.comps ||= [];
  r.comps.push({
    kilde: source, titel: title, pris: price, valuta: currency, url,
    // Stand sælgerens egen stand: sammenligningen er brugerens udsagn om en
    // tilsvarende vare og skal tælle med i prislejet (review #47).
    stand: r.target, type: 'udbudt',
    match: r.ident.model ? 'model' : 'similar', manual: true, id: 'manual-' + Date.now(),
  });
  if (r.priceKind !== 'preview-evidence') {
    const exact = r.comps.filter((c) => !c.sandbox && (c.match === 'model' || !c.match));
    const similar = r.comps.filter((c) => !c.sandbox && c.match === 'similar' && c.stand === r.target);
    r.stats = computeStats(r.ident.model ? exact : similar.length >= 3 ? similar : [], r.target);
  }
  persistResult(r);
  render();
  toast(r.priceKind === 'preview-evidence' ? 'Manuel sammenligning tilføjet' : 'Sammenligning tilføjet – prislejet er opdateret');
}

// Dyb søgning: flere søgeords-varianter på tværs af alle kilder, runde for runde.
// Langommere end "Opdater priser", men giver flere sammenligninger og et bedre
// prisleje. Sælgerens valgte pris og redigeringer bevares.
let deepSearching = false;
async function deepSearch() {
  const r = state.result;
  if (!r || deepSearching || refreshingPrices || running || !account.active || (isLocal() && !account.server)) return;
  const queries = [...new Set([r.ident.searchQuery, r.ident.searchQueryDa, r.ident.model].filter((q) => q && String(q).trim()))].slice(0, 3);
  if (!queries.length) { toast('Ingen søgeord at søge dybt på.'); return; }
  deepSearching = true;
  const btn = $('#btn-deep-search');
  if (btn) { btn.disabled = true; btn.textContent = 'Søger dybt…'; }
  const manual = (r.comps || []).filter((c) => c.manual);
  const all = [];
  const sources = {};
  try {
    const ai = localAi();
    const usePhone = !account.server && ai && ai.fetchPage;
    for (let i = 0; i < queries.length; i++) {
      if (state.result !== r) return;
      toast(`Dyb søgning ${i + 1}/${queries.length}: "${queries[i]}" – tag god tid…`);
      const variant = { ...r.ident, searchQuery: queries[i], searchQueryDa: queries[i] };
      let rs;
      if (usePhone) {
        const fetched = await window.Market.research(variant, (url) => ai.fetchPage({ url, timeoutMs: 35000, settleMs: 2500 }));
        rs = { comps: fetched.comps.map((c) => ({ ...c, match: r.ident.model ? 'model' : 'similar', id: c.url || c.titel })), sources: fetched.sources };
      } else {
        rs = await research(variant, false);
      }
      for (const [k, v] of Object.entries(rs.sources || {})) {
        const s = sources[k] || (sources[k] = { ok: false, url: v.url, found: 0, matched: 0 });
        if (v.ok) { s.ok = true; s.found += v.found || 0; s.matched += v.matched || 0; delete s.error; }
        else if (!s.ok && v.error) s.error = v.error;
      }
      all.push(...(rs.comps || []));
    }
    if (state.result !== r) return;
    // Manuelt tilføjede sammenligninger bevares og går med gennem dubletfilteret.
    r.comps = window.Market.dedupComps([...manual, ...all]);
    r.sources = Object.keys(sources).length ? sources : null;
    r.deepQueries = queries;
    const exact = r.comps.filter((c) => !c.sandbox && (c.match === 'model' || !c.match));
    const similar = r.comps.filter((c) => !c.sandbox && c.match === 'similar' && c.stand === r.target);
    r.stats = computeStats(r.ident.model ? exact : similar.length >= 3 ? similar : [], r.target);
    r.errors ||= {};
    r.errors.research = '';
    persistResult(r);
    if (state.result === r && screen === 'result') render();
    toast(`Dyb søgning færdig: ${r.comps.length} sammenligninger`);
  } catch (e) {
    if (state.result === r) toast((e && e.message) || 'Dyb søgning fejlede. De seneste priser vises stadig.');
  } finally {
    deepSearching = false;
    const b = $('#btn-deep-search');
    if (b) { b.disabled = false; b.textContent = 'Søg dybt – grundig søgning'; }
  }
}

const regeneratingDrafts = new WeakSet();
async function regenerateListings() {
  const r = state.result;
  if (regeneratingDrafts.has(r)) return;
  regeneratingDrafts.add(r);
  try {
    toast('Skriver annoncerne…');
    const draft = { stand: r.stand, notes: r.notes || '', shipping: r.shipping || settings.shipping };
    if (isLocal() && platformLangs().length) await ensureLocalLoaded();
    const generated = await (isLocal() ? writeListingsLocal(r.ident, draft, (r.comps || []).slice(0, 6).map((c) => c.titel)) : writeListings(r.ident, draft));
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

/* ---------- indstillinger ---------- */
function viewSettings() {
  const p = settings.provider;
  const bind = (obj, key, extra) => (e) => { obj[key] = e.target.type === 'checkbox' ? e.target.checked : e.target.value.trim(); saveSettings(); if (extra) extra(); };
  const field = (label, input, hint) => h('div', { class: 'field' }, h('label', {}, label), input, hint ? h('span', { class: 'hint' }, hint) : null);
  const providerSelect = field('AI', h('select', { id: 's-provider', onchange: (e) => { settings.provider = e.target.value; saveSettings(); refreshLocalStatus().then(render); } },
    h('option', { value: 'local', selected: p === 'local' }, 'Lokal på telefonen (gratis) – anbefalet'),
    h('option', { value: 'anthropic', selected: p === 'anthropic' }, 'Anthropic (Claude) med API-nøgle'),
    h('option', { value: 'openai', selected: p === 'openai' }, 'OpenAI-kompatibel (fx OpenRouter)')),
    p === 'local' ? (account.server ? 'AI-modellen kører på telefonen. Prisopslag bruger nettet.' :
      'AI-modellen kører på telefonen. Markedssøgning starter først, når du selv åbner et søgelink.') : 'Vælg en model, der kan se billeder. Priser hentes separat fra eBay.');

  let aiFields;
  if (p === 'local') {
    const m = currentModel();
    aiFields = [
      h('button', { class: 'btn quiet', id: 'btn-model', onclick: () => openModelScreen('settings') }, modelReady() ? `AI-model: ${m.label} (klar)` : local.downloading ? 'AI-model: hentes…' : `Hent AI-model (${gb(m.size)})`),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 's-gpu', checked: settings.preferGpu !== false, onchange: async (e) => { settings.preferGpu = e.target.checked; saveSettings(); toast('Træder i kraft næste gang appen åbnes'); } }), 'Brug grafikchippen (hurtigere)'),
    ];
  } else {
    const c = settings[p];
    aiFields = [
      field('API-nøgle', h('input', { type: 'password', id: 's-key', value: c.key, autocomplete: 'off', placeholder: p === 'anthropic' ? 'sk-ant-…' : 'sk-…', oninput: bind(c, 'key') }), 'Nøglen gemmes kun på denne telefon.'),
      field('Model', h('input', { type: 'text', id: 's-model', value: c.model, placeholder: p === 'anthropic' ? 'claude-sonnet-5-5' : 'google/gemini-4-carbon:online', oninput: bind(c, 'model') }),
        p === 'anthropic' ? '' : 'Bedst til at læse mærkater i november 2026 (offentlige målinger): google/gemini-4-carbon. Tilføj :online for prissøgning.'),
      h('details', {}, h('summary', { class: 'field-label', style: 'min-height:44px;display:flex;align-items:center' }, 'Avanceret: API-adresse'),
        field('Adresse', h('input', { type: 'url', id: 's-base', value: c.baseUrl, oninput: bind(c, 'baseUrl') }))),
      h('button', { class: 'btn quiet', id: 'btn-test', onclick: testConnection }, 'Test forbindelsen'),
    ];
  }

  return [
    topBar({ left: h('button', { class: 'icon-btn', id: 'btn-settings-back', 'aria-label': 'Tilbage', onclick: () => go(state.back === 'result' && state.result ? 'result' : state.back === 'overview' ? 'overview' : 'home') }, icon('back'), 'Tilbage'), right: h('span', { class: 'bar-title' }, 'Indstillinger') }),
    h('div', { class: 'stack' },
      providerSelect,
      ...aiFields,

      h('h2', { class: 'section-title' }, 'Salg'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 's-confirm', checked: !!settings.confirmFirst, onchange: bind(settings, 'confirmFirst') }), 'Lad mig altid tjekke varen, før der søges priser'),
      field('Prisstrategi', h('select', { id: 's-strategy', onchange: bind(settings, 'strategy') },
        Object.entries(STRATEGIES).map(([k, s]) => h('option', { value: k, selected: settings.strategy === k }, `${s.label} (${s.hint})`))),
        'Hurtigt salg lægger prisen under prislejet, God tid lægger den over.'),
      field('Fragt', h('select', { id: 's-shipping', onchange: bind(settings, 'shipping') },
        Object.entries(SHIPPING).map(([k, s]) => h('option', { value: k, selected: settings.shipping === k }, s)))),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Lav annoncer til'),
        Object.entries(PLATFORMS).map(([k, d]) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: settings.platforms[k], onchange: bind(settings.platforms, k) }), d.name))),
      h('details', {}, h('summary', { class: 'field-label', style: 'min-height:44px;display:flex;align-items:center' }, 'Kurser til omregning'),
        h('p', { class: 'hint' }, 'Ca.-kurser til kroner. Ret dem, hvis de er forkerte.'),
        h('div', { class: 'rates' }, ['USD', 'EUR', 'GBP', 'SEK', 'NOK'].map((cur) => h('div', { class: 'field' }, h('label', {}, `1 ${cur} i kr.`),
          h('input', { type: 'number', step: '0.01', inputmode: 'decimal', value: settings.rates[cur], oninput: (e) => { const n = Number(e.target.value.replace(',', '.')); if (n > 0) { settings.rates[cur] = n; saveSettings(); } } }))))),
      h('details', {}, h('summary', { class: 'field-label', style: 'min-height:44px;display:flex;align-items:center' }, `Fejllog (${LS.get('sr.errors', []).length})`),
        h('pre', { class: 'hint', style: 'white-space:pre-wrap;font-size:12px;max-height:240px;overflow:auto' }, errorReport()),
        h('button', { class: 'btn quiet small', onclick: async () => { try { await navigator.clipboard.writeText(errorReport()); toast('Fejlloggen er kopieret'); } catch (x) { toast('Kunne ikke kopiere'); } } }, 'Kopiér fejllog')),
      localAi() && localAi().resetEngine ? h('button', { class: 'btn quiet', onclick: async () => { await localAi().resetEngine(); local.loaded = false; toast('AI-motoren er nulstillet'); } }, 'Nulstil AI-motoren') : null,
      updateInfo.enabled ? h('button', { class: 'btn quiet', id: 'btn-update', onclick: (e) => runUpdate(e.currentTarget) }, 'Søg efter opdatering') : null,
      updateInfo.version ? h('p', { class: 'hint' }, `Version ${updateInfo.version}`) : null,
      h('button', { class: 'btn quiet', id: 'btn-clear', onclick: () => { if (confirm('Slette alle gemte varer på telefonen?')) { history = []; saveHistory(); toast('Historikken er ryddet'); } } }, 'Ryd historik'),
      account.server ? h('button', { class: 'btn quiet', id: 'btn-logout', onclick: () => account.logout().catch(() => toast('Appen er låst. Serverens session udløber automatisk.')) }, 'Log ud af Salgsassistent') : null),
  ];
}

async function testConnection() {
  const btn = $('#btn-test');
  btn.disabled = true; btn.textContent = 'Tester…';
  try {
    const t = await ask({ images: [], text: 'Svar kun med ordet: ok', system: 'Svar kort.', maxTokens: 20 });
    toast(t.trim() ? 'Forbindelsen virker' : 'Svar uden tekst. Tjek modellen.');
  } catch (e) {
    toast(e.message || 'Forbindelsen virker ikke');
  } finally { btn.disabled = false; btn.textContent = 'Test forbindelsen'; }
}

/* ---------- start ---------- */
if (appUpdate) appUpdate.status().then((s) => {
  updateInfo = s;
  if (screen === 'settings') render();
  // Kun automatisk, når testeren allerede er logget ind; første login sker via knappen i Indstillinger.
  if (s.enabled && s.signedIn) runUpdate(null);
}).catch(() => {});
$('#file-camera').addEventListener('change', (e) => {
  const rerun = state.rerunAfterPhoto;
  state.rerunAfterPhoto = false;
  addFiles(e.target.files, { camera: true, rerun });
  e.target.value = '';
});
$('#file-camera').addEventListener('cancel', () => { state.rerunAfterPhoto = false; });
$('#file-gallery').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
render();
account.initialize().then((ready) => {
  login.ready = ready;
  if (account.mode === 'local') onLogin(account.LOCAL_ACCOUNT); // lokal tilstand: intet login, appen åbner direkte
  render();
}).catch(() => {
  login.message = 'Login kunne ikke åbnes.';
  render();
});
