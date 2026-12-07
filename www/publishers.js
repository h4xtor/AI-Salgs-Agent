/* Udfyldere til salgssiderne.
   Appen åbner salgssidens "opret annonce" i et vindue inde i appen. Når en side er indlæst,
   køres SA_FILL(site, data) i siden. Den udfylder billeder, kategori, overskrift, tekst, pris og stand.
   Den trykker ALDRIG på Udgiv/Fortsæt – det gør brugeren selv.
   Funktionen må gerne køre flere gange (efter hver sideindlæsning); den springer færdige trin over. */
(function (root) {
  'use strict';

  const SITES = {
    dba: { name: 'DBA', start: 'https://www.dba.dk/create-item/start', lang: 'da' },
    gul: { name: 'GulogGratis', start: 'https://www.guloggratis.dk/annonce/opret', lang: 'da' },
    ebay: { name: 'eBay', start: 'https://www.ebay.com/sl/prelist/suggest', lang: 'en' },
    tradera: { name: 'Tradera', start: 'https://www.tradera.com/selling/new', lang: 'sv' },
  };

  // Hele denne funktion sendes som tekst ind i salgssiden og køres dér.
  function SA_FILL(site, d) {
    if (window.__saRunning) return;
    window.__saRunning = true;
    const S = window.__saState = window.__saState || { done: {}, log: [] };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const NEVER = /udgiv|publicer|publish|list it|sätt ut|lägg upp|fortsæt|continue|betal|pay|submit|opret annonce|gennemgå/i;

    async function waitFor(fn, ms) {
      const end = Date.now() + (ms || 15000);
      while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) { /* prøv igen */ } await sleep(300); }
      return null;
    }
    function deepAll(sel, rootNode, out) {
      out = out || []; rootNode = rootNode || document;
      rootNode.querySelectorAll(sel).forEach((e) => out.push(e));
      rootNode.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) deepAll(sel, e.shadowRoot, out); });
      return out;
    }
    function setVal(el, v) {
      if (!el || v == null) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      el.focus && el.focus();
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(v));
      for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true, composed: true }));
      el.dispatchEvent(new FocusEvent('blur', { bubbles: true, composed: true }));
      return true;
    }
    async function upload(input, dataUrls) {
      if (!input || !dataUrls || !dataUrls.length) return false;
      const dt = new DataTransfer();
      dataUrls.forEach((u, i) => {
        const bin = atob(u.split(',')[1]); const arr = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) arr[k] = bin.charCodeAt(k);
        dt.items.add(new File([arr], `vare-${i + 1}.jpg`, { type: 'image/jpeg' }));
      });
      input.files = dt.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    function safeClick(el) {
      if (!el) return false;
      if (NEVER.test((el.innerText || el.value || '').trim())) return false;
      el.click(); return true;
    }
    function byLabel(re) {
      return [...document.querySelectorAll('input,textarea,select')].find((e) => e.labels && e.labels[0] && re.test(e.labels[0].innerText.trim()));
    }
    function mark(key, ok, text) { if (ok) S.done[key] = true; S.log = S.log.filter((l) => l.key !== key); S.log.push({ key, ok: !!ok, text }); }
    function banner(extra) {
      let b = document.getElementById('__sa_banner');
      if (!b) {
        b = document.createElement('div'); b.id = '__sa_banner';
        b.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;background:#16213a;color:#fff;font:15px/1.4 system-ui,sans-serif;padding:12px 14px;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.3)';
        b.addEventListener('click', () => { b.style.display = 'none'; });
        document.documentElement.appendChild(b);
      }
      const lines = S.log.map((l) => (l.ok ? '✓ ' : '• ') + l.text);
      b.innerHTML = '';
      const h = document.createElement('b'); h.textContent = 'Salgsagenten'; b.appendChild(h);
      for (const t of lines.concat(extra ? [extra] : [])) { const p = document.createElement('div'); p.textContent = t; b.appendChild(p); }
      const f = document.createElement('div'); f.style.opacity = '.75'; f.style.marginTop = '4px';
      f.textContent = 'Tjek annoncen og tryk selv på udgiv. Tryk her for at skjule.'; b.appendChild(f);
    }
    const signedOut = () => /log ind|login|sign in|logga in/i.test(document.title) || /\/login|signin\./i.test(location.href);

    /* ---------------- DBA ---------------- */
    async function dba() {
      if (location.pathname.startsWith('/create-item/start')) {
        // "Markedspladsen" er en formular i en indkapslet komponent. Den opretter kun en kladde.
        const form = await waitFor(() => deepAll('form[action*="/api/create"]')[0], 10000);
        if (form && !S.done.start) { S.done.start = true; form.requestSubmit ? form.requestSubmit() : form.submit(); return; }
        if (signedOut()) return banner('Log ind på DBA. Så fortsætter jeg bagefter.');
        return banner('Tryk på Markedspladsen.');
      }
      if (!/\/recommerce\/create/.test(location.pathname)) {
        if (signedOut() || /login|auth|konto/i.test(location.href)) return banner('Log ind på DBA. Så fortsætter jeg bagefter.');
        return;
      }
      const file = await waitFor(() => document.querySelector('input[type=file]'));
      if (file && !S.done.img) { mark('img', await upload(file, d.images), `${d.images.length} billede(r) lagt på`); await sleep(2500); }
      const title = await waitFor(() => { const w = document.querySelector('w-textfield[name=title]'); return w && w.shadowRoot && w.shadowRoot.querySelector('input'); });
      if (!title) return banner('Formularen blev ikke fundet. Udfyld resten selv.');
      mark('title', setVal(title, d.title), 'Overskrift');
      const tas = [...document.querySelectorAll('w-textarea')];
      const desc = tas.length && tas[tas.length - 1].shadowRoot && tas[tas.length - 1].shadowRoot.querySelector('textarea');
      mark('desc', setVal(desc, d.description), 'Beskrivelse');
      const pw = [...document.querySelectorAll('w-textfield')].find((w) => (w.getAttribute('label') || '') === 'Pris');
      mark('price', d.price ? setVal(pw && pw.shadowRoot && pw.shadowRoot.querySelector('input'), d.price) : false, d.price ? `Pris: ${d.price} kr.` : 'Pris mangler');
      // Kategori: DBA's egen AI foreslår kategorier ud fra billeder og overskrift. Vælg det bedste forslag.
      if (!S.done.cat) {
        await sleep(1500);
        const radios = await waitFor(() => { const r = [...document.querySelectorAll('w-radio[name=predicted-category]')]; return r.length ? r : null; }, 8000);
        let pick = null;
        if (radios) {
          const words = String(d.categoryHint || '').toLowerCase().split(/[^a-zæøå0-9]+/).filter((w) => w.length > 3);
          pick = radios.find((r) => words.some((w) => r.textContent.toLowerCase().includes(w))) || radios[0];
          const inner = pick.shadowRoot && pick.shadowRoot.querySelector('input');
          (inner || pick).click();
          await sleep(800);
        }
        mark('cat', !!pick, pick ? `Kategori: ${pick.textContent.trim()}` : 'Vælg kategori selv');
      }
      await dbaAttrs();
      dbaBanner();
      // Felterne for farve, mærke m.m. kommer først, når kategorien er valgt (evt. af brugeren). Hold øje i 10 min.
      const loop = window.__saLoop = Date.now(); // "Udfyld igen" starter en ny løkke; den gamle stopper så
      while (window.__saLoop === loop &&Date.now() - loop < 600000 && /\/recommerce\/create/.test(location.pathname)) {
        await sleep(2000);
        if (await dbaAttrs()) dbaBanner();
      }
    }
    function dbaBanner() {
      const err = (document.body.innerText.match(/Du skal rette[^\n]*/) || [''])[0];
      banner(err ? err.replace('før du kan fortsætte', '– ret det, og tryk derefter Fortsæt og Udgiv') : 'Alt er udfyldt. Tryk Fortsæt og derefter Udgiv.');
    }
    const labelOf = (el) => (el.labels && el.labels[0] && el.labels[0].innerText.trim()) || (el.getRootNode().host && el.getRootNode().host.getAttribute('label')) || '';
    const deepField = (sel, re) => deepAll(sel).find((e) => re.test(labelOf(e)));
    // DBA's farvenavne; engelske navne fra AI'en oversættes.
    const COLOURS = { black: 'sort', white: 'hvid', grey: 'grå', gray: 'grå', blue: 'blå', navy: 'blå', red: 'rød', green: 'grøn', brown: 'brun', pink: 'lyserød', purple: 'lilla', yellow: 'gul', silver: 'sølv', gold: 'guld', multi: 'multifarvet' };
    // Produkttype -> DBA's produktkategori (første regel, der passer).
    const PRODUCT = [
      [/hætte|hoodie|sweat|strik|pullover|cardigan|sweater/, /sweat|strik/], [/jakke|frakke|parka|vest|overtøj|coat|jacket/, /overtøj/],
      [/jeans/, /jeans/], [/bukser|shorts|chinos|trousers|pants/, /bukser|shorts/], [/t-?shirt|top|polo|tank/, /t-shirt|top/],
      [/skjorte|shirt|bluse|blouse/, /skjorte|bluse/], [/kjole|dress/, /kjole/], [/nederdel|skirt/, /nederdel/],
      [/hue|hat|kasket|cap|tørklæde|halstørklæde|handske|scarf|glove/, /hatte|tørklæde|handske/], [/undertøj|boxer|trusse|bh|bra/, /undertøj/],
      [/jakkesæt|suit/, /jakkesæt/],
    ];
    function pickSelect(re, wanted) {
      const sel = deepField('select', re);
      if (!sel || sel.value || !wanted) return null;
      const opt = [...sel.options].find((o) => o.value && wanted.test(o.text.trim()));
      return opt && setVal(sel, opt.value) ? opt.text.trim() : null;
    }
    // Comboboks (mærke, størrelse): skriv teksten, og vælg DBA's eget forslag. Fritekst afvises af DBA.
    async function pickCombo(re, tries) {
      const input = deepField('input', re);
      const host = input && input.getRootNode().host;
      const cb = host && host.closest && host.closest('w-combobox') || deepAll('w-combobox').find((w) => re.test(w.getAttribute('label') || ''));
      if (!input || !cb || (input.value && !cb.hasAttribute('invalid'))) return null;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      for (const text of tries.filter(Boolean)) {
        input.focus();
        setter.call(input, '');
        input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'deleteContentBackward' }));
        for (const ch of text) {
          setter.call(input, input.value + ch);
          input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: ch }));
          await sleep(80);
        }
        await sleep(1500);
        const want = text.toLowerCase();
        const opts = [...(cb.shadowRoot ? cb.shadowRoot.querySelectorAll('[role="option"]') : [])];
        const hit = opts.find((o) => o.innerText.trim().toLowerCase() === want) || opts.find((o) => o.innerText.trim().toLowerCase().startsWith(want));
        if (hit) { hit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true })); hit.click(); await sleep(500); return hit.innerText.trim(); }
      }
      setter.call(input, '');
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'deleteContentBackward' }));
      return null;
    }
    // Udfylder kategoriafhængige felter én gang hver. Giver true, hvis noget nyt blev udfyldt.
    async function dbaAttrs() {
      let changed = false;
      const type = String(d.productType || '').toLowerCase();
      if (!S.done.prod) {
        const rule = PRODUCT.find(([re]) => re.test(type));
        const got = rule && pickSelect(/^Produktkategori/, rule[1]);
        if (got) { mark('prod', true, `Produktkategori: ${got}`); changed = true; }
      }
      if (!S.done.colour && d.colour) {
        const c = String(d.colour).toLowerCase().split(/[ ,/]+/)[0];
        const da = COLOURS[c] || c;
        const got = pickSelect(/^Farve/, new RegExp('^' + da.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i'));
        if (got) { mark('colour', true, `Farve: ${got}`); changed = true; }
      }
      if (!S.done.brand && d.brand && deepField('input', /^Mærke/)) {
        const b = String(d.brand).trim();
        const got = await pickCombo(/^Mærke/, [b, /^ea7$/i.test(b) ? 'Emporio Armani' : '', /ea7|emporio/i.test(b) ? 'Armani' : '']);
        mark('brand', !!got, got ? `Mærke: ${got}` : `Vælg mærke selv (${b} findes ikke i DBA's liste)`);
        S.done.brand = true; // prøv kun én gang, så brugerens eget valg ikke overskrives
        changed = true;
      }
      if (!S.done.size && d.size && deepField('input', /^Størrelse/)) {
        const got = await pickCombo(/^Størrelse/, [String(d.size).trim().toUpperCase()]);
        mark('size', !!got, got ? `Størrelse: ${got}` : 'Vælg størrelse selv');
        S.done.size = true;
        changed = true;
      }
      return changed;
    }

    /* ---------------- GulogGratis ---------------- */
    // Vælger i GulogGratis' pop-op-lister: tryk på feltet, tryk på den valgmulighed, hvis tekst passer.
    async function ggPick(labelRe, wanted) {
      const btn = [...document.querySelectorAll('button')].find((b) => b.labels && b.labels[0] && labelRe.test(b.labels[0].innerText))
        || [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Vælg' && labelRe.test(((b.closest('div') || {}).parentElement || {}).innerText || ''));
      if (!btn) return null;
      btn.click(); await sleep(900);
      const leaves = [...document.querySelectorAll('span,div,label')].filter((e) => e.children.length === 0 && e.offsetParent !== null && e.innerText.trim());
      let leaf = null;
      for (const w of wanted) { leaf = leaves.find((e) => (w instanceof RegExp ? w.test(e.innerText.trim()) : e.innerText.trim() === w)); if (leaf) break; }
      if (!leaf) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(300); return null; }
      (leaf.closest('button') || leaf.parentElement).click(); await sleep(700);
      return leaf.innerText.trim();
    }
    function ggWeight(kg) {
      const k = Number(kg) || 0;
      if (!k) return null;
      if (k <= 1) return 'Op til 1 kg'; if (k <= 2) return '1 - 2 kg'; if (k <= 3) return '2 - 3 kg'; if (k <= 5) return '3 - 5 kg';
      if (k <= 10) return '5 - 10 kg'; if (k <= 15) return '10 - 15 kg'; if (k <= 20) return '15 - 20 kg'; return '+20 kg';
    }
    async function gul() {
      if (signedOut()) return banner('Log ind på GulogGratis. Så fortsætter jeg bagefter.');
      if (!/\/annonce\/opret/.test(location.pathname)) return;
      const file = await waitFor(() => document.getElementById('image-upload') || document.querySelector('input[type=file]'));
      if (file && !S.done.img) { mark('img', await upload(file, d.images), `${d.images.length} billede(r) lagt på`); }
      if (!S.done.cat) {
        const sugg = await waitFor(() => { const r = [...document.querySelectorAll('input[name=ai-category-suggestions]')]; return r.length ? r : null; }, 25000);
        if (sugg) {
          const words = String(d.categoryHint || '').toLowerCase().split(/[^a-zæøå0-9]+/).filter((w) => w.length > 3);
          const pick = sugg.find((r) => words.some((w) => ((r.labels[0] || {}).innerText || '').toLowerCase().includes(w))) || sugg[0];
          const txt = ((pick.labels[0] || {}).innerText || '').trim();
          pick.click(); await sleep(1500);
          mark('cat', true, 'Kategori: ' + txt);
        } else mark('cat', false, 'Vælg kategori selv');
      }
      const title = await waitFor(() => document.getElementById('title'));
      if (!title) return banner('Formularen blev ikke fundet. Udfyld resten selv.');
      // Valglister først – de kan nulstille tekstfelterne, når de ændres.
      if (!S.done.ptype) {
        const words = String(d.title + ' ' + (d.categoryHint || '')).toLowerCase().split(/[^a-zæøå0-9]+/).filter((w) => w.length > 3);
        const got = await ggPick(/Produkttype/, words.map((w) => new RegExp('^' + w + '$', 'i')).concat(words.map((w) => new RegExp(w, 'i'))));
        mark('ptype', !!got, got ? `Produkttype: ${got}` : 'Vælg produkttype selv');
      }
      if (d.condition && !S.done.cond) {
        const map = { 'Ny': 'Ny', 'Som ny': 'Næsten som ny', 'Brugt, god stand': 'God, men brugt', 'Brugt, slidt': 'Slidt', 'Defekt eller til reservedele': 'Defekt' };
        const got = await ggPick(/Varens stand/, [map[d.condition] || 'God, men brugt']);
        mark('cond', !!got, got ? `Stand: ${got}` : 'Vælg stand selv');
      }
      if (!S.done.ship) {
        const w = d.pickupOnly ? 'Nej' : ggWeight(d.weightKg);
        const got = w ? await ggPick(/Forsendelse|vægtinterval/i, [w]) : null;
        mark('ship', !!got, got ? `Forsendelse: ${got}${!d.pickupOnly && d.weightEstimated !== false ? ' (skøn, tjek pakkevægten)' : ''}` : 'Vælg forsendelse (vægt) selv');
      }
      await sleep(800);
      // Tekstfelter til sidst, og tjek dem igen, hvis siden har nulstillet dem.
      for (let round = 0; round < 3; round++) {
        const t = document.getElementById('title'), de = document.getElementById('description'), pr = document.getElementById('price') || byLabel(/^Pris/i);
        if (t && t.value !== d.title) setVal(t, d.title);
        if (de && de.value !== d.description) setVal(de, d.description);
        if (pr && d.price && pr.value !== String(d.price)) setVal(pr, d.price);
        await sleep(700);
      }
      const t = document.getElementById('title'), de = document.getElementById('description'), pr = document.getElementById('price');
      mark('title', !!t && t.value === d.title, 'Overskrift');
      mark('desc', !!de && de.value === d.description, 'Beskrivelse');
      mark('price', !!pr && pr.value === String(d.price), pr ? `Pris: ${d.price} kr.` : 'Skriv prisen selv (vælg forsendelse først)');
      banner('Tjek annoncen og tryk Opret annonce.');
    }

    /* ---------------- eBay (ikke afprøvet hele vejen) ---------------- */
    async function ebay() {
      if (signedOut()) return banner('Log ind på eBay. Så fortsætter jeg bagefter.');
      if (/\/sl\/prelist\/suggest/.test(location.pathname)) {
        const kw = await waitFor(() => document.querySelector('input[aria-label*="selling" i], input.textbox__control'));
        if (kw && !S.done.kw) {
          setVal(kw, d.searchQuery || d.title); await sleep(600);
          const go = document.querySelector('button.keyword-suggestion__button, button[aria-label="Search"]');
          if (go) { go.click(); mark('kw', true, 'Søgt i eBays katalog'); }
        }
        return banner('Vælg den rigtige vare eller "Continue without match".');
      }
      await genericForm('eBay');
    }

    /* ---------------- Tradera ---------------- */
    function setRich(el, text) {
      if (!el) return false;
      el.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    async function tradera() {
      if (signedOut()) return banner('Log ind på Tradera. Så fortsætter jeg bagefter.');
      if (!/\/selling\/(new|draft)/.test(location.pathname)) return;
      const file = await waitFor(() => document.querySelector('input[name=imageInput]') || document.querySelector('input[type=file]'));
      if (file && !S.done.img) { mark('img', await upload(file, d.images), `${d.images.length} billede(r) lagt på`); await sleep(2500); }
      // Tradera viser "Bliv ved" efter billederne. Det er ikke udgiv – bare næste trin.
      const more = await waitFor(() => document.getElementById('shortDescription') || [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Bliv ved'), 30000);
      if (more && more.tagName === 'BUTTON') { more.click(); }
      const title = await waitFor(() => document.getElementById('shortDescription'), 45000);
      if (!title) return banner('Formularen blev ikke fundet. Udfyld resten selv.');
      await sleep(1500); // lad Traderas egen AI udfylde først, så vi overskriver bagefter
      mark('title', setVal(title, d.title), 'Overskrift');
      mark('desc', setRich(document.getElementById('tip-tap-editor') || document.querySelector('[contenteditable=true]'), d.description), 'Beskrivelse');
      const bid = document.getElementById('openingBid') || byLabel(/pris/i);
      // Tradera viser prisen i brugerens valuta (DKK for danskere, SEK for svenskere).
      const cur = /DKK/.test((bid && bid.closest('div') && bid.closest('div').parentElement || document.body).innerText) ? 'DKK' : 'SEK';
      const val = cur === 'DKK' ? d.price : d.priceSek;
      mark('price', bid && val ? setVal(bid, val) : false, bid ? `Startpris: ${val} ${cur}` : 'Skriv prisen selv');
      const cat = (document.body.innerText.match(/Kategori\n([^\n]+)/) || [])[1];
      mark('cat', !!cat && !/Vælg/.test(cat), cat && !/Vælg/.test(cat) ? `Kategori: ${cat}` : 'Vælg kategori selv');
      banner('Vælg stand, sæt flueben i "Jeg bekræfter" og tryk Publicer.');
    }

    // Fælles forsøg for sider uden egen opskrift: find felter ud fra navne og etiketter.
    async function genericForm(name) {
      const file = await waitFor(() => document.querySelector('input[type=file]'), 8000);
      if (file && !S.done.img) mark('img', await upload(file, d.images), `${d.images.length} billede(r) lagt på`);
      const pick = (re) => [...document.querySelectorAll('input:not([type=hidden]):not([type=file]),textarea')].find((e) => re.test([e.name, e.id, e.placeholder, e.getAttribute('aria-label'), e.labels && e.labels[0] && e.labels[0].innerText].join(' ')));
      const t = pick(/title|titel|rubrik|overskrift/i);
      if (t) mark('title', setVal(t, d.title), 'Overskrift');
      const de = pick(/descr|beskriv|beskrivning/i);
      if (de) mark('desc', setVal(de, d.description), 'Beskrivelse');
      const p = pick(/price|pris|startpris|buy.?it.?now/i);
      if (p && d.priceForeign) mark('price', setVal(p, d.priceForeign), `Pris: ${d.priceForeign}`);
      banner(S.log.length ? `Tjek felterne på ${name}. Resten udfylder du selv.` : `Jeg kunne ikke genkende formularen på ${name} endnu.`);
    }

    const run = { dba, gul, ebay, tradera }[site];
    Promise.resolve(run ? run() : null)
      .catch((e) => banner('Udfylderen stoppede: ' + (e && e.message)))
      .finally(() => { window.__saRunning = false; });
  }

  const api = { SITES, SA_FILL, script: (site, data) => `(${SA_FILL.toString()})(${JSON.stringify(site)}, ${JSON.stringify(data)});` };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Publishers = api;
})(typeof window !== 'undefined' ? window : globalThis);
