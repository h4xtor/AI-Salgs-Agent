/* Udfyldere til salgssiderne.
   Appen åbner salgssidens "opret annonce" i et vindue inde i appen. Når en side er indlæst,
   køres SA_FILL(site, data) i siden. Den udfylder billeder, kategori, overskrift, tekst, pris og stand.
   Den må gå til forhåndsvisning. Kun brugeren godkender og udgiver.
   Funktionen må gerne køre flere gange (efter hver sideindlæsning); den springer færdige trin over. */
(function (root) {
  'use strict';

  const SITES = {
    facebook: { name: 'Facebook Marketplace', login: 'https://www.facebook.com/marketplace/create/item', start: 'https://www.facebook.com/marketplace/create/item', lang: 'da' },
    dba: { name: 'DBA', login: 'https://www.dba.dk/auth/login?redirectUrl=https%3A%2F%2Fwww.dba.dk%2F', start: 'https://www.dba.dk/create-item/start', lang: 'da' },
    gul: { name: 'GulogGratis', login: 'https://www.guloggratis.dk/annonce/opret', start: 'https://www.guloggratis.dk/annonce/opret', lang: 'da' },
    ebay: { name: 'eBay', login: 'https://www.ebay.com/mys/home', start: 'https://www.ebay.com/sl/prelist/suggest', lang: 'en' },
    tradera: { name: 'Tradera', login: 'https://www.tradera.com/login', start: 'https://www.tradera.com/selling/new', lang: 'sv' },
  };

  // Hele denne funktion sendes som tekst ind i salgssiden og køres dér.
  function SA_FILL(site, d) {
    if (site === 'facebook' && !['https://www.facebook.com', 'https://m.facebook.com'].includes(location.origin)) return;
    if (window.__saRunning) return;
    window.__saRunning = true;
    const S = window.__saState = window.__saState || { done: {}, log: [] };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    S.stopWatching?.();
    S.observer = null;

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
      if (!el || v == null || !canEdit() || edited(el) || el.disabled || el.readOnly ||
          !el.matches('select,textarea,input:not([type]),input[type=text],input[type=number],input[type=search]')) return false;
      if (el.value === String(v)) return true;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      el.focus && el.focus();
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(v));
      for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true, composed: true }));
      el.dispatchEvent(new FocusEvent('blur', { bubbles: true, composed: true }));
      return el.isConnected && el.value === String(v);
    }
    async function upload(input, dataUrls, offset = 0) {
      if (!input?.matches('input[type=file]') || !dataUrls?.length || input.disabled) return false;
      const dt = new DataTransfer();
      dataUrls.forEach((u, i) => {
        const bin = atob(u.split(',')[1]); const arr = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) arr[k] = bin.charCodeAt(k);
        dt.items.add(new File([arr], `vare-${offset + i + 1}.jpg`, { type: 'image/jpeg' }));
      });
      input.files = dt.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return input.isConnected && input.files?.length === dt.files.length;
    }
    function imageField() {
      const inputs = deepAll('input[type=file]:enabled').filter(input =>
        !input.closest('nav,header,footer,[role=dialog],dialog') &&
        (!input.accept || /image\/|\.jpe?g/i.test(input.accept)) &&
        !/document|receipt|proof|kvittering|bilag|avatar|profile/i.test([input.name, input.id, input.getAttribute('aria-label')].join(' ')));
      if (site === 'facebook' && ![...document.querySelectorAll('input,textarea')].some(el =>
        visible(el) && names(el).some(name => /^(?:titel|title|listing title|hvad sælger du\?|what are you selling\?|beskrivelse|description)$/.test(name)))) return null;
      return inputs.length === 1 ? inputs[0] : null;
    }
    async function addPhotos(input) {
      if (mobileFacebook()) return;
      if (S.manualRetry && S.photosSent && !input?.files?.length && !photoCount() &&
          !deepAll(previewSelector).some(img => img.complete === false) && !document.querySelector('[aria-busy=true],progress') &&
          window.confirm('Siden viser ingen fotos endnu. Har du tjekket, at overførslen er stoppet, og vil du sende billederne igen?')) {
        S.photosSent = false;
        S.done.img = false;
      }
      S.manualRetry = false;
      if (S.done.img || S.photosSent || !canEdit()) return;
      if (!input || input !== imageField()) return;
      if (input?.files?.length || photoCount()) {
        mark('img', false, 'Der er allerede fotos på siden. Kontrollér dem.');
        return;
      }
      if (input?.matches('input[type=file]:enabled') && d.images?.length) S.photosSent = true;
      const selected = await upload(input, d.images);
      mark('img', selected && 'guess', selected ? 'Valgt i formularen: ' + d.images.length + '. Tjek, at alle fotos vises.' : 'Tjek fotos på siden, og tilføj dem, hvis de mangler.');
    }
    // Vælg kun en entydig kategori, der matcher varens type i sidste led.
    // Første forslag kan fx være tilbehør til varen.
    function matchingCategory(options, label) {
      const words = s => String(s || '').toLowerCase().split(/[^a-zæøå0-9]+/).filter(w => w.length >= 3);
      const hints = new Set(words(d.productType || d.categoryHint));
      const matches = options.filter(option => {
        const leaf = words((label(option) || '').split(/[>›»/]/).pop());
        return leaf.length > 0 && leaf.every(w => hints.has(w) || hints.has(w.replace(/(?:er|e)$/, '')));
      });
      return matches.length === 1 ? matches[0] : null;
    }
    // Det forslag, der ligner varen mest. Hovedordet tæller mest: "træfigurer af aber" er figurer.
    // Reservedele og tilbehør vælges aldrig, medmindre varen selv er det. null, når intet ligner.
    const stem = w => w.length > 4 ? w.replace(/(?:erne|er|es|e|s)$/, '') : w;
    const extras = /accessor|tilbehør|tillbehör|reservede?l|parts|cases|covers/i;
    const wares = options => options.filter(({ text }) => !extras.test(text) || extras.test([d.productType, d.searchQuery].join(' ')));
    function closest(options, label) {
      const words = s => norm(s).split(/[^a-zæøå0-9]+/).filter(w => w.length >= 3).map(stem);
      const heads = [], others = [];
      for (const name of [d.productType, d.searchQuery]) {
        const [first, ...rest] = String(name || '').split(/ (?:af|til|med|for|of|with) /i);
        const noun = words(first);
        heads.push(...noun.slice(-1));
        others.push(...noun.slice(0, -1), ...words(rest.join(' ')));
      }
      const like = (list, w) => list.some(h => h === w || (w.length >= 4 && h.endsWith(w)));
      const rated = wares(options.map(el => ({ el, text: label(el) || '' }))).map(({ el, text }) => {
        const path = text.split(/[>›»/]/);
        const leaf = words(path.pop());
        const hits = leaf.some(w => like(heads, w)) ? 3 : leaf.some(w => like(others, w)) ? 1 : 0;
        const noise = new Set([...words(path.join(' ')), ...leaf].filter(w => !like(heads, w) && !like(others, w))).size;
        return { el, score: hits && hits - noise / 100 };
      }).filter(x => x.score);
      return rated.sort((a, b) => b.score - a.score)[0]?.el || null;
    }
    const norm = s => String(s || '').trim().toLowerCase().replace(/[\s_-]+/g, ' ').replace(/[:*]+$/, '').trim();
    const visible = el => el?.isConnected && !el.disabled && !el.closest('[hidden],[inert],[aria-hidden=true]') && el.getClientRects().length > 0;
    const labelOf = el => (el?.getAttribute('aria-label') || el?.labels?.[0]?.innerText || el?.textContent || '').trim();
    // GulogGratis' egne pop op-vinduer (undersøgelse, GG+, SikkerHandel, nyhedsbrev) lægger sig over formularen,
    // før sælgeren har rørt siden. Lister, login og regninger er ikke reklame.
    function isAdvert(el) {
      if (site !== 'gul' || !el.matches('dialog[open]') || !el.querySelector('header button[title=Luk]')) return false;
      const head = norm(el.querySelector('h2')?.innerText);
      if (/^(?:har du et minut|få flere fordele)/.test(head)) return true;
      return !S.touched && !/ubetalt|gebyr|log ind|samtykke|cookie|vilkår/.test(head) &&
        !el.querySelector('li button,[role=option],input[type=password],input[autocomplete=one-time-code],iframe');
    }
    // Kun krydset trykkes, aldrig tilbuddet.
    function closeAdvert() {
      for (const ad of document.querySelectorAll('dialog[open]')) if (visible(ad) && isAdvert(ad)) ad.querySelector('header button[title=Luk]').click();
    }
    const protectedPage = () => signedOut() || /captcha|security measure|verify yourself|bekræft din identitet/i.test(document.title) ||
      !!document.querySelector('input[type=password],input[autocomplete=one-time-code]') ||
      [...document.querySelectorAll('iframe')].some(el => visible(el) && /captcha|consent|samtykke/i.test(el.title)) ||
      [...document.querySelectorAll('dialog[open],[role=dialog],[aria-modal=true]')].some(el => visible(el) && !isAdvert(el) &&
        /samtykke|cookie|log ind|logga in|sign in|captcha|privatliv|mitid|verify yourself|betal/i.test(el.innerText));
    function ebayDraft() {
      const params = new URLSearchParams(location.search);
      return site === 'ebay' && location.hostname === 'www.ebay.com' && location.pathname === '/lstng' &&
        params.get('mode') === 'AddItem' && /^\d+$/.test(params.get('draftId')) &&
        (!S.draftId || params.get('draftId') === S.draftId);
    }
    const pageForListing = () => ebayDraft() || ({
      facebook: /^\/marketplace\/(?:create|selling)\/item\/?$/,
      dba: /^\/recommerce\/(?:create|delivery)(?:\/|$)/, gul: /^\/annonce\/opret(?:\/|$)/,
      tradera: /^\/selling\/(?:new|draft)(?:\/|$)/, ebay: /^\/(?:sl|lstng|sell)\//,
    })[site]?.test(location.pathname) && !/\/(?:checkout|payment|auth|login|challenge|captcha|success|confirmation)(\/|$)/i.test(location.pathname);
    const canEdit = () => pageForListing() && !protectedPage() &&
      !(site === 'ebay' && /your listing is now live|your item has been listed/i.test(document.body.innerText.slice(0, 500)));
    // Markedspladsens egne labels, også inde i Web Components.
    function names(el) {
      const host = el.getRootNode()?.host;
      const fbLabel = site === 'facebook' && ((el.hasAttribute('aria-labelledby') && document.getElementById(el.getAttribute('aria-labelledby'))?.textContent) ||
        el.closest('label')?.querySelector('span')?.textContent);
      const mobileLabel = site === 'facebook' && ({
        'hvad sælger du?': 'title', 'what are you selling?': 'title', 'pris (kr.)': 'price', 'price (dkk)': 'price', 'price (kr.)': 'price',
      })[norm(el.getAttribute('aria-label'))];
      return [mobileLabel, fbLabel, el.name, el.id, el.getAttribute('aria-label'), el.labels?.[0]?.childNodes[0]?.textContent,
        el.placeholder, host?.getAttribute('label'), host?.getAttribute('aria-label'), host?.getAttribute('name'), el.closest('fieldset')?.querySelector('legend')?.textContent]
        .filter(Boolean).map(s => norm(s.replace(/([a-z])([A-Z])/g, '$1 $2')));
    }
    function selectChoice(options, wanted, label = labelOf) {
      for (const value of wanted.filter(Boolean)) {
        const matches = options.filter(el => !el.disabled && norm(label(el)) === norm(value));
        if (matches.length) return matches.length === 1 ? matches[0] : null;
      }
      return null;
    }
    const conditionLabels = {
      'Ny': ['Ny', 'Helt ny - uåbnet/med prismærke', 'New', 'Nytt', 'Oanvänd'],
      'Som ny': ['Som ny', 'Som ny - ingen synlige brugsspor', 'Næsten som ny', 'Nyskick', 'Like new', 'Used - Like New'],
      'Brugt, god stand': ['Brugt, god stand', 'Brugt - men i god stand', 'God, men brugt', 'God stand', 'Gott skick', 'Used - Good', 'Brugt', 'Used', 'Begagnad', 'Pre-owned'],
      'Brugt, slidt': ['Brugt, slidt', 'Brugt - med synlige brugsspor', 'Slidt', 'Slitet skick', 'Used - Acceptable', 'Brugt', 'Used', 'Begagnad', 'Pre-owned'],
      'Defekt eller til reservedele': ['Defekt', 'Skal repareres', 'Defekt eller til reservedele', 'For parts or not working', 'Reservdelar'],
    };
    function categoryNames() {
      if (d.categoryPath?.length) return { main: [d.categoryPath[0]], sub: [d.categoryPath[1]], product: [d.categoryPath[2]] };
      const type = norm(d.productType);
      const routes = [
        [/^(gamingstol|kontorstol|skrivebordsstol)$/, ['Bolig', 'Møbler', 'Möbler', 'Furniture'], ['Kontorstole', 'Kontorsstolar', 'Office chairs']],
        [/^(bærbar computer|laptop|notebook|bærbar)$/, ['Elektronik', 'Computer', 'Computere', 'Datorer', 'Computers'], ['Bærbare computere', 'Bærbar', 'Laptops', 'Bärbara datorer']],
        [/^(mobiltelefon|smartphone|iphone)$/, ['Elektronik', 'Mobil og telefoni', 'Telefoni'], ['Mobiltelefoner', 'Smartphones']],
        [/^(løbesko|sneakers|sko)$/, ['Tøj og mode', 'Mode', 'Mode og skønhed', 'Sko'], ['Sko', 'Skor', 'Shoes']],
        [/^(t shirt|skjorte|bluse|trøje|jakke|bukser|kjole|jeans)$/, ['Tøj og mode', 'Mode', 'Mode og skønhed', 'Tøj', 'Kläder'], []],
      ];
      const route = routes.find(([pattern]) => pattern.test(type));
      return { main: [...(route?.[1] || []), d.categoryHint?.split(/[>›»]/)[0]?.trim()], sub: [type, type && type + 'e', type && type + 'er', ...(route?.[2] || [])] };
    }
    // Beskyt en sælgers egne rettelser under langsomme formularopdateringer.
    S.edited ||= new Set();
    function rememberEdit(event) {
      if (!event.isTrusted || !pageForListing() || S.writing) return;
      const el = event.composedPath()[0];
      if (el.matches?.('input,textarea,select,[contenteditable=true]')) {
        S.edited.add(el);
        for (const name of names(el)) S.edited.add(name);
      }
    }
    if (!S.listening) {
      S.listening = true;
      document.addEventListener('pointerdown', e => {
        if (e.isTrusted && !e.target.closest?.('#__sa_banner')) S.userActive = S.touched = true;
      }, true);
      for (const ev of ['input', 'change']) document.addEventListener(ev, rememberEdit, true);
    }
    const edited = el => S.edited.has(el) || names(el).some(name => S.edited.has(name));
    const wordsFor = value => [value, String(value || '').replace(/^EU\s*/i, '')];
    function completeDetails() {
      if (!canEdit()) return;
      const controls = deepAll('input:not([type]),input[type=text],input[type=number],input[type=radio],select')
        .filter(el => visible(el) && !el.readOnly && !el.closest('nav,header,[role=search]'));
      const categories = categoryNames();
      const specs = [
        ['main', 'Hovedkategori', /^(?:main category|root category|hovedkategori|huvudkategori|category level 1)$/, categories.main],
        ['sub', 'Underkategori', /^(?:sub ?category|underkategori|category level [23])$/, categories.sub],
        ['cat', 'Kategori', /^(?:kategori|category|category id)$/, categories.sub],
        ['prodcat', 'Produktkategori', /^produktkategori$/, categories.product || [d.productType]],
        ['ptype', 'Produkttype', /^(?:produkttype|product type|produkttyp|varetype)$/, [d.productType]],
        ['cond', 'Stand', /^(?:varens stand|stand|condition|condition id|skick|varans skick)$/, conditionLabels[d.condition] || []],
        ['brand', 'Mærke', /^(?:mærke|brand|mærkevare|fabrikat|varumärke|märke|manufacturer)$/, [d.brand]],
        ['model', 'Model', /^(?:model|modelnummer|model number|modell|modellnummer)$/, [d.model]],
        ['size', 'Størrelse', /^(?:størrelse|skostørrelse|size|shoe size|storlek)$/, wordsFor(d.size)],
        ['colour', 'Farve', /^(?:farve|färg|colou?r)$/, [d.colour]],
        ['storage', 'Lagerplads', /^(?:storage|lagerplads|storage capacity|lagring)$/, [d.storage]],
        ['ram', 'RAM', /^(?:ram|arbejdshukommelse|ram size)$/, [d.ram]],
      ];
      for (const [key, title, re, values] of specs) {
        const fields = controls.filter(el => names(el).some(name => re.test(name)));
        if (!fields.length || !canEdit() || fields.every(el => !el.isConnected)) continue;
        const radios = fields.every(el => el.type === 'radio');
        if (!radios && fields.length !== 1) { mark(key, false, title); continue; }
        const field = fields[0];
        if (fields.some(edited)) continue;
        const choices = radios ? fields : field.options ? [...field.options] : null;
        if (choices) {
          const label = el => el.tagName === 'OPTION' ? el.textContent : labelOf(el);
          const choice = selectChoice(choices, values, label);
          if (!choice) {
            if (key === 'cond' && !values.length) mark(key, false, 'Vælg varens stand');
            else if (values.some(Boolean) || field.required) mark(key, false, title);
            continue;
          }
          if (radios && !choice.checked) {
            S.writing = true;
            try { choice.click(); } finally { S.writing = false; }
          }
          else if (!radios && !choice.selected) setVal(field, choice.value);
          mark(key, field.isConnected && (radios ? choice.checked : choice.selected), title + ' · ' + label(choice));
        } else if (values[0] && !['main', 'sub', 'cat', 'prodcat', 'cond'].includes(key)) {
          mark(key, setVal(field, values[0]), title);
        }
      }
    }
    const previewSelector = '[data-testid="image-preview"] img,[data-testid="photo-preview"] img,.image-preview img,.photo-preview img,[data-uploaded="true"] img,button[aria-label^="Rediger billede"] img,' +
      '[aria-roledescription=sortable][style*="https:"]'; // GulogGratis viser fotos som baggrund
    function photoCount() {
      if (ebayDraft()) {
        const n = document.querySelector('.uploader-thumbnails-ux__header__photo-count')?.innerText.match(/^\s*(\d+)\s*\//);
        if (n) return Number(n[1]);
      }
      if (mobileFacebook()) {
        const photos = [...mobileFacebook().querySelectorAll('img')].filter(el => visible(el) && el.complete && el.naturalWidth > 0 && el.width > 48);
        return new Set(photos.map(el => el.currentSrc || el.src)).size;
      }
      const previews = deepAll(previewSelector).filter(el => visible(el) && (el.tagName !== 'IMG' || (el.complete && el.naturalWidth > 0)));
      // DBA toner fra et sløret til et skarpt billede i samme felt. Det er stadig ét foto.
      return new Set(previews.map(el => el.closest('button[aria-label^="Rediger billede"]') || el)).size;
    }
    function missingControls() {
      return deepAll('input,select,textarea,[aria-required=true],button[name^="attributes."][aria-invalid=true]').filter(el => visible(el) &&
        !el.closest('nav,header,footer,[role=search],#__sa_banner') &&
        (el.getAttribute('aria-invalid') === 'true' || el.validity?.valid === false ||
          (el.getAttribute('aria-required') === 'true' && !(el.value || el.innerText || '').trim())));
    }
    function missingFields() {
      const missing = missingControls();
      return [...new Set(missing.map(el => (el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.name || 'Påkrævet felt').trim().slice(0, 40)))];
    }
    function guideTargets() {
      const targets = missingControls();
      const add = selector => {
        const el = [...document.querySelectorAll(selector)].find(visible);
        if (el && !targets.includes(el)) targets.push(el);
      };
      if (ebayDraft()) {
        for (const field of ['Type', ...(d.brand ? ['Brand'] : [])]) {
          const selector = 'button[name="attributes.' + field + '"]';
          if (!document.querySelector(selector)?.innerText.trim()) add(selector);
        }
        if (!document.querySelector('input[name=title]')?.value) add('input[name=title]');
        if (!document.querySelector('input[name=price]')?.value) add('input[name=price]');
        if (document.querySelector('button[aria-label="Description - edit"]')?.innerText.trim() === '—') add('button[aria-label="Edit Description"]');
      }
      return targets;
    }
    function guideForm(manual = false) {
      if (!canEdit() || site === 'tradera' || (!manual && S.guided) ||
          document.querySelector('[aria-expanded=true][name^="attributes."]') ||
          [...document.querySelectorAll('[role=dialog],dialog[open]')].some(visible)) return;
      const targets = guideTargets();
      let target = targets[(targets.indexOf(S.lastTarget) + 1) % targets.length];
      if (!target && S.done.title && S.done.desc && S.done.img && S.done.price) {
        const end = deepAll('button,w-button,[role=button]').filter(el => visible(el) &&
          !el.closest('#__sa_banner') && /^(?:list it|list item|list your item|preview|preview listing|udgiv|offentliggør|publish|fortsæt|gå til forhåndsvisning)$/i.test(el.innerText.trim()));
        target = end.find(e => /preview|forhåndsvis/i.test(e.innerText)) || end[0];
      }
      if (!target || (!manual && S.userActive)) return;
      if (!targets.length && d.compactGuide && !mobileFacebook()) {
        const notice = document.getElementById('__sa_banner');
        if (notice) { notice.style.bottom = 'auto'; notice.style.top = '8px'; }
      }
      S.guided = true;
      S.lastTarget = target;
      target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      if (targets.length) target.animate([{ outline: '3px solid #197451', outlineOffset: '4px' },
        { outline: '3px solid transparent', outlineOffset: '4px' }], { duration: 2300 });
    }
    // Tryk kun på en entydig intern trin-knap. Ingen formular-submit,
    // aftaler, samtykke, tilkøb eller offentliggørelse.
    function stepButton(pattern) {
      if (!canEdit()) return null;
      const options = deepAll('button[type=button]').filter(el => visible(el) &&
        pattern.test(norm(el.innerText)) && el.getAttribute('aria-disabled') !== 'true' &&
        !el.closest('dialog,[role=dialog],nav,header,footer') &&
        !/udgiv|publish|publicer|list (?:it|item)|opret annonce|betal|pay|buy|accept|confirm|bekræft|bestil|godkend|køb/i.test(
          [el.id, el.name, el.value, el.getAttribute('aria-label'), el.title, el.dataset.action].join(' ')));
      return options.length === 1 ? options[0] : null;
    }
    function shippingEnabled(option) {
      if (option.type === 'checkbox') return option.checked;
      if (option.getAttribute('aria-checked') === 'true') return true;
      // Facebook Mobile can leave aria-checked at false when the thumb moves right.
      if (mobileFacebook() && option.getAttribute('role') === 'switch') {
        const [track, thumb] = [...option.children].slice(-2).map(el => el.getBoundingClientRect());
        if (thumb && track.width > thumb.width + 3 && thumb.width > 0 &&
            Math.abs(track.top - thumb.top) < 1 && Math.abs(track.height - thumb.height) < 1 &&
            Math.abs(track.right - thumb.right) < 1) return true;
      }
      return false;
    }
    function offerShipping() {
      if (site === 'tradera' || S.shippingTried || !canEdit() || d.pickupOnly) return;
      const options = [...document.querySelectorAll('input[type=checkbox],[role=checkbox],[role=switch]')]
        .filter(el => visible(el) && !edited(el) && !el.closest('nav,header,footer,button,a,dialog,[role=dialog]') &&
          el.getAttribute('aria-disabled') !== 'true' &&
          [el.getAttribute('aria-label'), el.labels?.[0]?.innerText, el.innerText, document.getElementById(el.getAttribute('aria-labelledby'))?.innerText]
            .some(label => /^(?:tilbyd(?:er)? forsendelse|offer shipping|erbjud frakt)$/i.test(norm(label))));
      if (options.length !== 1) return;
      const option = options[0];
      if (option.type !== 'checkbox' && !['true', 'false'].includes(option.getAttribute('aria-checked'))) return;
      S.shippingTried = true;
      if (!shippingEnabled(option)) option.click();
      mark('offerShipping', shippingEnabled(option), 'Tilbyder forsendelse');
      if (!S.done.offerShipping && mobileFacebook()) {
        const label = option.getAttribute('aria-label');
        const path = location.pathname;
        const refresh = () => {
          if (S.done.offerShipping || !canEdit() || path !== location.pathname || S !== window.__saState) return;
          const current = [...document.querySelectorAll('[role=switch]')].filter(el =>
            visible(el) && label && el.getAttribute('aria-label') === label);
          if (current.length === 1 && shippingEnabled(current[0])) {
            mark('offerShipping', true, 'Tilbyder forsendelse');
            if (document.getElementById('__sa_banner')) banner(S.bannerNote);
          }
        };
        setTimeout(refresh, 450);
        setTimeout(refresh, 1400);
      }
    }
    function review() {
      if (!canEdit()) return;
      offerShipping();
      completeDetails();
      refillText();
      const missing = missingFields();
      const count = photoCount();
      if (!missing.length) {
        delete S.done.required;
        S.log = S.log.filter(item => item.key !== 'required');
      }
      if (count) mark('img', S.photosSent && count === d.images.length, count + ' af ' + d.images.length + ' fotos vises');
      else mark('img', false, S.photosSent ? 'Ingen fotos bekræftet endnu. Tjek siden, før du prøver igen.' : 'Kontrollér billederne på siden');
      if (missing.length) mark('required', false, missing.join(', '));
      const step = stepButton(/^(?:gå til forhåndsvisning|forhåndsvis annonce|preview listing|förhandsgranska|fortsæt til gennemgang|review listing)$/);
      if (step && !S.done.review && !missing.length && !S.log.some(item => !item.ok) &&
          S.done.title && S.done.desc && S.done.price && count === d.images.length && count > 0 && (S.done.cat || S.done.sub)) {
        S.done.review = true;
        step.click();
      }
      if (site === 'dba' && d.categoryPath && !missing.length && S.log.every(item => item.ok) && count === d.images?.length && count > 0 &&
          ['main', 'sub', 'title', 'desc', 'price', 'cond'].every(key => S.done[key])) dbaNextStep();
      banner(missing.length ? 'Udfyld de markerede felter på siden.' : 'Kontrollér felterne og billederne inden udgivelse.');
      guideForm();
    }

    function refillText() {
      if (!canEdit()) return;
      const fields = deepAll('input:not([type]),input[type=text],input[type=number],textarea,[contenteditable=true]')
        .filter(el => visible(el) && !el.readOnly && !el.closest('nav,header,[role=search]'));
      const price = site === 'ebay' ? d.priceForeign : site === 'tradera' ? d.priceSek : d.price;
      for (const [key, title, re, value] of [
        ['title', 'Overskrift', /^(?:title|item title|listing title|titel|rubrik|overskrift|short description)$/, d.title],
        ['desc', 'Beskrivelse', /^(?:description|item description|beskrivelse|beskrivning|tip tap editor|long description)$/, d.description],
        ['price', 'Pris', /^(?:price|item price|pris|salgspris|buy it now price|fast pris|asking price)$/, price],
      ]) {
        const matches = fields.filter(el => names(el).some(s => re.test(s)));
        if (!matches.length) continue;
        if (matches.length > 1 || !value) { mark(key, false, title); continue; }
        const el = matches[0];
        if (edited(el)) { mark(key, !!(el.value || el.innerText || '').trim(), title + ' ændret på siden'); continue; }
        if (key === 'price' && !priceMatchesCurrency(el)) { mark(key, false, 'Kontrollér valutaen'); continue; }
        const text = el.isContentEditable ? el.innerText : el.value;
        const ok = text === String(value) || (key === 'price' && !!text && Number(text) === Number(value)) ||
          (!text && (el.isContentEditable ? setRich(el, value) : setVal(el, value)));
        mark(key, ok, title);
      }
    }
    function priceMatchesCurrency(el) {
      const expected = { ebay: 'USD', tradera: 'SEK', dba: 'DKK', gul: 'DKK', facebook: 'DKK' }[site];
      const text = [el.dataset.currency, el.getAttribute('aria-label'), el.labels?.[0]?.innerText,
        el.parentElement?.tagName !== 'BODY' ? el.parentElement?.innerText : ''].join(' ');
      const currencies = text.toUpperCase().match(/\b(?:DKK|SEK|GBP|NOK|USD|EUR|AUD|CAD)\b|€|£/g) || [];
      return currencies.every(currency => currency === expected);
    }
    // Følg formularer, der viser nye felter uden at genindlæse siden.
    // Et nyt login, en kvittering eller et andet opslag må ikke overtage kladden.
    function watchForm() {
      if (S.observer || !canEdit()) return;
      const route = location.pathname;
      let debounce;
      let passes = 0;
      const stop = () => {
        clearTimeout(debounce);
        observer.disconnect();
        for (const event of ['load', 'error', 'input', 'change']) document.removeEventListener(event, onField, true);
        window.removeEventListener('pagehide', stop);
        if (S.observer === observer) S.observer = null;
      };
      const observer = new MutationObserver(records => {
        closeAdvert();
        if (location.pathname !== route || passes >= 8) { stop(); return; }
        if (!canEdit()) { stop(); resumeAfterDialog(); return; }
        const selector = 'input,textarea,select,option,[role=checkbox],[role=switch],[contenteditable=true],w-textfield,w-textarea,w-radio,button[type=button],img';
        if (records.some(r => r.type === 'attributes' && r.target.getAttribute('aria-invalid') === 'true')) {
          S.guided = false;
          S.lastTarget = null;
          S.userActive = false;
        } else if (!records.some(r => r.type === 'attributes' || [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches(selector) || n.querySelector(selector))))) return;
        schedule();
      });
      function onField(e) {
        if (e.target?.matches?.(previewSelector) || (e.isTrusted && e.target?.matches?.('[required],[aria-required=true]'))) schedule();
      }
      function schedule() {
        if (location.pathname !== route || passes >= 8) { stop(); return; }
        clearTimeout(debounce);
        debounce = setTimeout(() => {
          if (S.observer !== observer || !canEdit() || location.pathname !== route || window.__saRunning) return;
          passes++;
          // GulogGratis viser først felterne, når kategorien er valgt. Så fortsætter udfyldningen dér.
          if (site === 'gul' && !S.done.title && (S.again || 0) < 3 && document.querySelector('#title,input[name=ai-category-suggestions]')) {
            S.again = (S.again || 0) + 1;
            SA_FILL(site, d);
            return;
          }
          if (!S.photosSent && imageField()) addPhotos(imageField()).then(review);
          else review();
        }, 400);
      }
      S.stopWatching = stop;
      for (const event of ['load', 'error', 'input', 'change']) document.addEventListener(event, onField, true);
      S.observer = observer;
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-invalid'] });
      window.addEventListener('pagehide', stop, { once: true });
    }
    function byLabel(re) {
      return [...document.querySelectorAll('input,textarea,select')].find((e) => e.labels && e.labels[0] && re.test(e.labels[0].innerText.trim()));
    }
    // true = læst tilbage fra siden, 'guess' = udfyldt, men et gæt eller ubekræftet, ellers mangler det.
    function mark(key, ok, text) {
      S.done[key] = !!ok;
      S.log = S.log.filter(l => l.key !== key);
      S.log.push({ key, ok: ok !== 'guess' && !!ok, guess: ok === 'guess', text });
      const fields = dbaDelivery() ? ['ship'] : ['title', 'desc', 'price', 'img'];
      if (ebayDraft() && document.querySelector('button[name="attributes.Type"]')) fields.push('ptype');
      const filled = fields.filter(k => S.done[k] && (k !== 'img' || photoCount() === d.images?.length)).length;
      S.progress = Math.min(S.done.required === false ? 95 : 100, 20 + Math.round(80 * filled / fields.length));
    }
    const rank = l => l.ok ? 2 : l.guess ? 1 : 0;
    function banner(extra) {
      if (S.bannerDismissed) return;
      S.bannerNote = extra;
      let b = document.getElementById('__sa_banner');
      if (!b) {
        b = document.createElement('div'); b.id = '__sa_banner';
        b.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;background:#16213a;color:#fff;font:15px/1.4 system-ui,sans-serif;padding:12px 14px;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.3)';
        const dismiss = e => {
          e.preventDefault();
          e.stopPropagation();
          S.bannerDismissed = true;
          b.remove();
        };
        b.setAttribute('role', 'button');
        b.tabIndex = 0;
        b.addEventListener('click', dismiss);
        b.addEventListener('keydown', e => { if (e.target === b && (e.key === 'Enter' || e.key === ' ')) dismiss(e); });
        document.documentElement.appendChild(b);
      }
      b.style.maxHeight = '38vh';
      b.style.overflowY = 'auto';
      b.style.display = 'block';
      const lines = [...S.log].sort((a, b) => rank(a) - rank(b)).map((l) => [['✗ Mangler: ', '! Tjek: ', '✓ '][rank(l)] + l.text, ['#ffb4a2', '#ffd76a', '#9be7b4'][rank(l)]]);
      b.innerHTML = '';
      const h = document.createElement('b'); h.textContent = 'Salgsagenten'; b.appendChild(h);
      const count = n => S.log.filter(l => rank(l) === n).length;
      if (S.log.length) {
        const summary = document.createElement('div'); summary.id = '__sa_count';
        summary.textContent = [count(2) && '✓ ' + count(2) + ' udfyldt', count(1) && '! ' + count(1) + ' skal tjekkes', count(0) && '✗ ' + count(0) + ' mangler'].filter(Boolean).join('   ');
        b.appendChild(summary);
      }
      const targets = guideTargets();
      if (targets.length && site !== 'tradera') {
        const next = document.createElement('button');
        next.type = 'button';
        next.innerText = targets.length > 1 ? 'Næste felt (' + targets.length + ')' : 'Vis felt';
        next.style.cssText = 'float:right;background:white;color:#16213a;border:0;border-radius:12px;padding:12px;font-weight:bold';
        next.onclick = event => { event.stopPropagation(); guideForm(true); };
        b.appendChild(next);
      }
      const compact = d.compactGuide && !dbaDelivery() && !/\/sl\/prelist\//.test(location.pathname) && S.log.length > 0;
      const open = lines.filter(([, colour]) => colour !== '#9be7b4');
      const messages = compact ? (open.length ? open.slice(0, 4) : [[extra]]) : lines.concat(extra ? [[extra]] : []);
      for (const [t, colour] of messages.filter(([t]) => t)) { const p = document.createElement('div'); p.textContent = t; if (colour) p.style.color = colour; b.appendChild(p); }
      const f = document.createElement('div'); f.style.opacity = '.75'; f.style.marginTop = '4px';
      f.textContent = compact ? 'Tryk for at skjule' : 'Tjek annoncen og tryk selv på udgiv. Tryk her for at skjule.'; b.appendChild(f);
    }
    const signedOut = () => /log ind|login|sign in|logga in/i.test(document.title) || /\/login|signin\./i.test(location.pathname);

    /* ---------------- DBA ---------------- */
    const dbaDelivery = () => site === 'dba' && location.pathname.startsWith('/recommerce/delivery');
    // Fragttrinnet: vælg pakkestørrelse efter varens mål og vægt, som AI'en skønner ud fra fotoet. "Fortsæt" her accepterer vilkårene for Fiks færdig
    // og deler sælgerens adresse, så den knap trykker sælgeren altid selv på.
    async function dbaPackage() {
      const kg = Number(d.weightKg) || 0;
      const pickup = 'Jeg kan ikke sende varen';
      const packed = d.packedSizeCm?.length === 3 && d.packedSizeCm.every(cm => Number.isFinite(cm) && cm > 0);
      const sides = (packed ? [...d.packedSizeCm] : (d.sizeCm || []).map(cm => cm + 2)).sort((a, b) => b - a);
      const size = [['Ekstra lille', 3, 45, 30, 15], ['Lille', 5, 50, 40, 20], ['Mellem', 10, 50, 40, 20], ['Stor', 15, 80, 50, 30], ['Ekstra stor', 20, 100, 50, 40]]
        .find(([, max, ...box]) => kg <= max && sides.every((cm, i) => cm <= box[i]));
      // Et møbel uden mål passer sjældent i DBA's største pakke (100 x 50 x 40 cm).
      const wanted = !kg ? '' : packed ? size?.[0] || '' : d.itemType === 'furniture' && d.weightEstimated && !sides.length ? pickup : size?.[0] || pickup;
      const title = r => document.getElementById(r.getAttribute('aria-labelledby'))?.innerText || r.closest('w-card')?.querySelector('h3')?.innerText;
      const radios = await waitFor(() => { const all = [...document.querySelectorAll('w-radio[name=package-size]')]; return all.length ? all : null; });
      const chosen = r => r.checked || r.hasAttribute('checked') || !!r.shadowRoot?.querySelector('input')?.checked;
      const current = (radios || []).find(chosen);
      const desired = d.pickupOnly ? pickup : !d.manualParcel && (d.parcelSize || wanted);
      const target = desired && (radios || []).find(r => norm(title(r)) === norm(desired));
      const pick = (d.parcelSize || d.pickupOnly) && !S.parcelApplied ? target : current || target;
      if (pick) S.parcelApplied = true;
      if (pick && !chosen(pick) && canEdit()) { (pick.shadowRoot?.querySelector('input') || pick).click(); await sleep(500); }
      const estimate = d.parcelSize || d.pickupOnly ? '' : packed ? ' · ' + sides.join(' × ') + ' cm, ' + kg.toLocaleString('da-DK') + ' kg (skøn, tjek størrelsen)' :
        d.weightEstimated ? ' (skøn, tjek størrelsen)' : '';
      if (pick && chosen(pick)) mark('ship', estimate ? 'guess' : true, 'Pakke · ' + title(pick).trim() + estimate);
      else mark('ship', false, 'Vælg pakkestørrelse');
      banner('Tryk selv på Fortsæt. Dér siger du ja til DBA’s vilkår for Fiks færdig. Vælg bagefter den gratis annonce.');
    }
    // Fra kladden til fragttrinnet. Kun én gang pr. kladde, så "Gå tilbage" ikke sender sælgeren frem igen.
    function dbaNextStep() {
      const key = '__sa_next_' + location.pathname;
      const buttons = [...document.querySelectorAll('w-button,button')].filter(b => visible(b) && norm(b.innerText) === 'fortsæt');
      const terms = /ved at (?:fortsætte|trykke)|samtykke|accepterer|vilkår/i.test(document.querySelector('form,main')?.innerText || '');
      if (buttons.length !== 1 || terms || sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
      buttons[0].click();
    }
    async function dba() {
      if (dbaDelivery()) return dbaPackage();
      if (location.pathname.startsWith('/create-item/start')) {
        // "Markedspladsen" er en formular i en indkapslet komponent. Den opretter kun en kladde.
        const form = await waitFor(() => {
          const forms = deepAll('form[action*="/api/create"]').filter(f => {
            const url = new URL(f.action);
            return url.origin === location.origin && /\/api\/create\/?$/.test(url.pathname) &&
              // DBA viser nu kortets tekst uden for formularen; det skjulte felt fortæller, hvilken slags annonce det er.
              (f.querySelector('input[name=adType]')?.value === 'recommerce' || /markedspladsen/i.test(f.innerText)) &&
              !/bilbasen|motor|job|udgiv|betaling/i.test(f.innerText);
          });
          return forms.length === 1 ? forms[0] : null;
        }, 10000);
        if (form && !S.done.start && !protectedPage() && location.pathname.startsWith('/create-item/start')) {
          S.done.start = true; form.requestSubmit(); return;
        }
        if (signedOut()) return banner('Log ind på DBA. Så fortsætter jeg bagefter.');
        return banner('Tryk på Markedspladsen.');
      }
      if (!/\/recommerce\/create/.test(location.pathname)) {
        if (signedOut() || /login|auth|konto/i.test(location.href)) return banner('Log ind på DBA. Så fortsætter jeg bagefter.');
        return;
      }
      const file = await waitFor(() => imageField() || document.querySelector('w-textfield[name=title],input[name=title],input#title'));
      if (!canEdit()) return;
      if (!S.done.img && file?.type === 'file') { await addPhotos(file); }
      completeDetails();
      refillText();
      if (!document.querySelector('w-textfield[name=title]') && document.querySelector('input[name=title],input#title')) return;
      const title = await waitFor(() => { const w = document.querySelector('w-textfield[name=title]'); return w && w.shadowRoot && w.shadowRoot.querySelector('input'); });
      if (!title) return banner('Formularen blev ikke fundet. Udfyld resten selv.');
      mark('title', setVal(title, d.title), 'Overskrift');
      const tas = [...document.querySelectorAll('w-textarea')];
      const desc = tas.length && tas[tas.length - 1].shadowRoot && tas[tas.length - 1].shadowRoot.querySelector('textarea');
      mark('desc', setVal(desc, d.description), 'Beskrivelse');
      const pw = [...document.querySelectorAll('w-textfield')].find((w) => (w.getAttribute('label') || '') === 'Pris');
      const amount = pw?.shadowRoot?.querySelector('input');
      mark('price', amount && d.price && priceMatchesCurrency(amount) && setVal(amount, d.price), 'Pris');
      // Hver liste kommer først frem, når DBA har gemt valget i den forrige.
      for (const key of ['main', 'sub', 'prodcat'].slice(0, d.categoryPath?.filter(Boolean).length || 0)) {
        if (!await waitFor(() => { completeDetails(); return S.done[key]; }, 8000)) break;
      }
      // Kategori: DBA's egen AI foreslår kategorier ud fra billeder og overskrift. Vælg det bedste forslag.
      if (!S.done.cat && !S.done.sub) {
        await sleep(1500);
        const radios = await waitFor(() => { const r = [...document.querySelectorAll('w-radio[name=predicted-category]')]; return r.length ? r : null; }, 8000);
        const pick = matchingCategory(radios || [], r => r.textContent);
        const inner = pick?.shadowRoot?.querySelector('input');
        if (pick && canEdit() && !edited(inner || pick)) {
          (inner || pick).click();
          await sleep(800);
        }
        const selected = pick?.isConnected && (inner?.checked || pick.checked || pick.getAttribute('aria-checked') === 'true');
        mark('cat', selected, selected ? 'Kategori: ' + pick.textContent.trim() : 'Vælg hovedkategori og underkategori på DBA');
      }
      const err = (document.body.innerText.match(/Du skal rette[^\n]*/) || [''])[0];
      banner(err || 'Gennemgå kategori, billeder og felter, før du fortsætter.');
    }

    /* ---------------- GulogGratis ---------------- */
    // Vælger i GulogGratis' pop-op-lister: tryk på feltet, tryk på den valgmulighed, hvis tekst passer.
    const other = /^(?:andet|andre|øvrig)/i;
    async function ggPick(labelRe, wanted, loose = false) {
      if (!canEdit() || !wanted.some(Boolean)) return null;
      const candidates = [...document.querySelectorAll('button[type=button],[role=combobox]')].filter(el => visible(el) &&
        !el.matches('button:not([type=button]),a,input[type=submit]') && !edited(el) &&
        (names(el).some(s => labelRe.test(s)) || labelRe.test(el.closest('[data-field],fieldset')?.querySelector('label,legend')?.innerText || '') ||
          // Forsendelse har ingen label, kun afsnittets overskrift.
          (!el.labels?.length && labelRe.test(norm(el.closest('section')?.querySelector('h3')?.innerText)))));
      if (candidates.length !== 1) return null;
      const btn = candidates[0];
      const current = selectChoice([btn], wanted, el => el.innerText);
      if (current) return current.innerText;
      btn.click();
      await sleep(350);
      if (!canEdit()) return null;
      const panels = [...document.querySelectorAll('[role=listbox],[role=dialog],dialog[open]')].filter(p => visible(p) && !isAdvert(p) && p.querySelector('[role=option],button[type=button]'));
      // Siden har også en reklame (GG+) liggende som åben dialog. Den rigtige liste har feltets navn som overskrift.
      const panel = document.getElementById(btn.getAttribute('aria-controls')) ||
        panels.find(p => labelRe.test(norm(p.querySelector('h2,h3')?.innerText))) || (panels.length === 1 ? panels[0] : null);
      if (!panel) return null;
      const options = [...panel.querySelectorAll('[role=option],button[type=button]')].filter(el => visible(el) && !el.matches('button:not([type=button]),a,[type=submit]'));
      const choice = selectChoice(options, wanted, el => el.innerText) ||
        (loose && (closest(options, el => el.innerText) || options.find(el => other.test(el.innerText.trim()))));
      if (!choice) {
        const close = panel.querySelector('button[title=Luk]');
        if (close) close.click(); else btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return null;
      }
      const text = choice.innerText.trim();
      choice.click();
      await sleep(350);
      return norm(btn.innerText).includes(norm(text)) || choice.getAttribute('aria-selected') === 'true' ? text : null;
    }
    // Forsendelse og resten af formularen er skjult, til kategorien er valgt. Kommer sidens forslag ikke, vælges i sidens egen liste.
    // Passer intet på et niveau, bliver listen stående åben, så sælgeren kun mangler det sidste tryk.
    async function ggCategory(main) {
      const opener = [...document.querySelectorAll('button[type=button]')].find(b => visible(b) && norm(b.innerText) === 'vælg selv kategori');
      if (!opener || !main || !canEdit()) return null;
      opener.click();
      const seen = new Set(), path = [];
      while (path.length < 5) {
        const options = await waitFor(() => {
          const fresh = [...document.querySelectorAll('dialog[open] li button[type=button]')].filter(b => visible(b) && !seen.has(b));
          return fresh.length ? fresh : null;
        }, path.length ? 1500 : 3000);
        if (!options) break;
        options.forEach(b => seen.add(b));
        const name = b => b.innerText;
        const choice = path.length ? closest(options, name) || options.find(b => main.startsWith(norm(name(b)))) || options.find(b => other.test(name(b).trim())) :
          options.find(b => norm(name(b)) === main);
        if (!choice || !canEdit()) return null;
        path.push(name(choice).trim());
        choice.click();
      }
      const shown = await waitFor(() => document.querySelector('button#category')?.innerText.trim(), 3000);
      return shown && norm(shown).endsWith(norm(path[path.length - 1])) ? path.join(' / ') : null;
    }
    function closeListingTip() {
      if (protectedPage()) return;
      const dialogs = [...document.querySelectorAll('[role=dialog],dialog[open]')].filter(visible);
      if (dialogs.length !== 1) return;
      const dialog = dialogs[0];
      if (!/tips til (?:din )?annonce|sådan opretter du|nyhed.*annonce|hjælp til annonce/i.test(dialog.innerText) ||
          dialog.querySelector('input,textarea,select,iframe') || /vilkår|aftale|godkend|bekræft|accepter|gem kladde|slet/i.test(dialog.innerText)) return;
      const close = [...dialog.querySelectorAll('button[type=button]')].filter(el => visible(el) && norm(labelOf(el)) === 'luk');
      if (close.length === 1) close[0].click();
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
      closeAdvert();
      closeListingTip();
      if (!canEdit()) return;
      const file = await waitFor(() => imageField() || document.querySelector('#title,input[name=title]'));
      closeListingTip();
      if (file?.type === 'file') await addPhotos(file);
      completeDetails();
      refillText();
      const current = document.querySelector('button#category')?.innerText.replace(/\s+/g, ' ').trim();
      if (current && !/^vælg/i.test(current)) mark('cat', true, 'Kategori: ' + current);
      if (!S.done.cat && !S.done.sub) {
        const cats = categoryNames();
        for (const [key, title, pattern, choices] of [
          ['main', 'Hovedkategori', /^hovedkategori$/i, cats.main],
          ['sub', 'Underkategori', /^(?:underkategori|kategori)$/i, cats.sub],
        ]) {
          if (S.done[key]) continue;
          const got = await ggPick(pattern, choices);
          if (got) mark(key, true, title + ' · ' + got);
        }
      }
      if (!S.done.cat && !S.done.sub) {
        const waited = Date.now();
        const sugg = await waitFor(() => {
          closeAdvert();
          if (Date.now() - waited > 4000 && !S.waiting) { S.waiting = true; banner('GulogGratis finder en kategori ud fra dine billeder. Vent lidt.'); }
          const r = [...document.querySelectorAll('input[name=ai-category-suggestions]')];
          if (!r.length) completeDetails();
          return r.length || S.done.sub || S.done.cat ? r : null;
        }, 20000);
        const label = r => (r.labels?.[0]?.innerText || '').replace(/\s+/g, ' ').trim();
        // Passer intet forslag præcist, er det første i varens egen hovedgruppe det bedste bud. Sidens AI har set fotoene.
        const main = { electronics: 'elektronik', clothing: 'mode & skønhed', shoes: 'mode & skønhed', jewelry: 'mode & skønhed',
          furniture: 'bolig & have', decor: 'bolig & have', kitchen: 'bolig & have', garden: 'bolig & have', tool: 'værktøj & byggematerialer',
          toy: 'til børn', baby: 'til børn', sport: 'sport & fritid', vehicle_part: 'bil, mc & køretøjer', book_media: 'underholdning & læring' }[d.itemType];
        const exact = matchingCategory(sugg || [], label);
        const group = (sugg || []).filter(r => !main || norm(label(r).split('/')[0]) === main);
        const pick = exact || closest(group, label) || group[0];
        if (pick && canEdit() && !edited(pick)) {
          const txt = label(pick);
          pick.click(); await sleep(1500);
          // Listen med forslag forsvinder, når valget er taget; så står kategorien på en knap.
          // Knappen viser kun de sidste led: "Indretning / Brugskunst" for "Bolig & have / Indretning / Brugskunst".
          const shown = b => norm(b.innerText).replace(/ ?\/ ?/g, '/');
          const taken = pick.isConnected ? pick.checked : [...document.querySelectorAll('button')].some(b => visible(b) && shown(b) &&
            ('/' + norm(txt).replace(/ ?\/ ?/g, '/')).endsWith('/' + shown(b)));
          mark('cat', taken && (exact ? true : 'guess'), 'Kategori: ' + txt + (exact ? '' : ' (mit bedste gæt)'));
        } else if (!S.done.sub && !S.done.cat) {
          const chosen = await ggCategory(main);
          mark('cat', chosen && 'guess', chosen ? 'Kategori: ' + chosen + ' (mit bedste gæt)' : 'Vælg kategori. Så udfylder jeg resten.');
        }
      }
      const title = await waitFor(() => document.getElementById('title') || document.querySelector('input[name=title]'), 4500);
      if (!title) return banner(S.done.cat || S.done.sub ? 'Formularen blev ikke fundet. Udfyld resten selv.' : '');
      // Valglister først – de kan nulstille tekstfelterne, når de ændres.
      completeDetails();
      for (const [key, name, pattern, choices] of [
        ['ptype', 'Produkttype', /^produkttype$/i, [d.productType || d.title]],
        ['cond', 'Stand', /^(?:varens stand|stand)$/i, conditionLabels[d.condition] || []],
        ['brand', 'Mærke', /^(?:mærke|brand)$/i, [d.brand]],
        ['size', 'Størrelse', /^(?:størrelse|skostørrelse)$/i, wordsFor(d.size)],
        ['colour', 'Farve', /^farve$/i, [d.colour]],
        ['ship', 'Forsendelse', /^(?:forsendelse|vægtinterval)$/i, [d.pickupOnly ? 'Nej' : ggWeight(d.weightKg)]],
      ]) {
        if (S.done[key] || !choices.some(Boolean)) continue;
        const got = await ggPick(pattern, choices, key === 'ptype');
        if (got) mark(key, (key === 'ship' && d.weightEstimated) || (key === 'ptype' && other.test(got)) ? 'guess' : true, name + ' · ' + got + (key === 'ship' && d.weightEstimated ? ' (skøn, tjek vægt)' : ''));
      }
      for (let round = 0; round < 3 && canEdit(); round++) {
        refillText();
        await sleep(350);
      }
      const t = document.getElementById('title'), de = document.getElementById('description'), pr = document.getElementById('price') || byLabel(/^Pris/i);
      mark('title', !!t && t.value === d.title, 'Overskrift');
      mark('desc', !!de && de.value === d.description, 'Beskrivelse');
      mark('price', !!pr && pr.value === String(d.price), pr ? `Pris: ${d.price} kr.` : 'Skriv prisen selv (vælg forsendelse først)');
      closeAdvert();
      banner('Tjek annoncen og tryk Opret annonce.');
    }

    /* ---------------- eBay ---------------- */
    async function ebaySpecific(field, value, key, label) {
      if (!value || !ebayDraft() || !canEdit()) return;
      const control = () => document.querySelector('button[type=button][name="attributes.' + field + '"]');
      const button = control();
      if (!visible(button) || button.innerText.trim() || button.getAttribute('aria-expanded') !== 'false') return;
      const url = location.href;
      button.click();
      const option = await waitFor(() => {
        if (!canEdit() || location.href !== url || button.innerText.trim() || button.getAttribute('aria-expanded') !== 'true') return null;
        const menu = document.getElementById(button.getAttribute('aria-controls'));
        // eBay viser samme værdi både under Suggested og All options.
        const options = [...(menu?.querySelectorAll('[role=menuitemradio]') || [])].filter(el => visible(el) && el.getAttribute('aria-disabled') !== 'true');
        return options.find(el => norm(el.innerText) === norm(value)) || (key === 'ptype' && closest(options, el => el.innerText));
      }, 1800);
      if (!canEdit() || location.href !== url || !button.isConnected || button.innerText.trim()) return;
      if (!option) {
        if (button.getAttribute('aria-expanded') === 'true') button.click();
        mark(key, false, 'Vælg ' + label.toLowerCase() + ' på eBay');
        return;
      }
      const chosen = norm(option.innerText);
      option.click();
      const ok = await waitFor(() => norm(control()?.innerText) === chosen, 2000);
      mark(key, !!ok, label);
    }

    function ebayDescriptionSaved() {
      const text = document.querySelector('iframe#se-rte-frame__summary')?.contentDocument?.body?.innerText;
      return !!text && norm(text) === norm(d.description);
    }

    async function ebayDescription() {
      if (ebayDescriptionSaved()) return mark('desc', true, 'Beskrivelse');
      const summary = () => document.querySelector('.summary__description button[aria-label="Description - edit"]');
      const current = summary()?.innerText.trim();
      if (!current || !d.description || !canEdit() || !ebayDraft()) return;
      if (current !== '—') {
        mark('desc', norm(current) === norm(d.description), 'Beskrivelse');
        return;
      }
      const path = location.href;
      const active = () => canEdit() && ebayDraft() && location.href === path;
      const edit = document.querySelector('button[aria-label="Edit Description"]');
      if (!visible(edit)) return;
      edit.click();
      const editor = await waitFor(() => active() && document.querySelector('iframe#se-rte-frame__sidepane[aria-label="Description"]')
        ?.contentDocument?.querySelector('[contenteditable=true][role=textbox][aria-label="Description"]'), 4000);
      if (!editor || !active() || editor.innerText.trim()) return;
      editor.focus();
      const doc = editor.ownerDocument;
      doc.execCommand('insertText', false, d.description);
      if (!active() || norm(editor.innerText) !== norm(d.description)) return;
      // eBay gemmer først teksten, når feltet forlades. Ellers er beskrivelsen tom efter Done.
      editor.dispatchEvent(new doc.defaultView.Event('focusout', { bubbles: true }));
      await sleep(300);
      const panel = doc.defaultView.frameElement.closest('[role=dialog]');
      const done = [...(panel?.querySelectorAll('button[type=button]') || [])].filter(b => visible(b) && b.innerText.trim() === 'Done');
      if (done.length !== 1) return;
      done[0].click();
      const saved = await waitFor(() => active() && (ebayDescriptionSaved() ||
        norm(summary()?.innerText) === norm(d.description)), 4000);
      mark('desc', !!saved, 'Beskrivelse');
    }
    async function ebayListing() {
      S.draftId = new URLSearchParams(location.search).get('draftId');
      const title = await waitFor(() => canEdit() && ebayDraft() && document.querySelector('input[name=title]'), 6000);
      if (!title || !canEdit() || !ebayDraft()) return;
      const url = location.href;
      const active = () => location.href === url && canEdit() && ebayDraft();
      const field = name => document.querySelector('button[name="attributes.' + name + '"]');
      // Vent på eBays formular, da upload og redigering af teksten begge opdaterer siden.
      if (document.querySelector('.summary__description')) {
        await waitFor(() => visible(document.querySelector('button[aria-label="Edit Description"]')), 3500);
      }
      if (!active()) return;
      if (!edited(title) && d.title && d.searchQuery && title.value.trim() === d.searchQuery) {
        setVal(title, d.title);
        title.blur();
      }
      mark('title', title.value === d.title, 'Overskrift');
      await ebaySpecific('Brand', d.brand, 'brand', 'Mærke');
      if (!active()) return;
      await ebaySpecific('Type', d.productType, 'ptype', 'Varetype');
      if (!active()) return;
      if (field('Type')) mark('ptype', !!field('Type').innerText.trim(), 'Varetype');
      await ebayDescription();
      if (!active()) return;
      const input = imageField();
      if (input) await addPhotos(input);
      if (S.photosSent && document.querySelector('.uploader-ui')) await waitFor(() => !active() || photoCount() === d.images?.length, 8000);
      if (!active()) return;
      if (!S.done.desc && !document.querySelector('iframe#se-rte-frame__sidepane')) await ebayDescription();
      if (!active()) return;
      const price = document.querySelector('input[name=price]');
      if (visible(price) && !price.value && !edited(price) && d.priceForeign > 0 && priceMatchesCurrency(price)) {
        setVal(price, d.priceForeign);
        price.blur();
      }
      refillText();
      if (field('Type') && !field('Type').innerText.trim()) mark('ptype', false, 'Vælg varetype på eBay');
    }
    async function ebay() {
      if (signedOut()) return banner('Log ind på eBay. Så fortsætter jeg bagefter.');
      if (/\/sl\/prelist\/suggest/.test(location.pathname)) {
        const kw = await waitFor(() => document.querySelector('input[aria-label*="selling" i], input.textbox__control'));
        if (kw && !S.done.kw) {
          if (!setVal(kw, d.searchQuery || d.title)) return;
          await sleep(600);
          const go = document.querySelector('button.keyword-suggestion__button, button[aria-label="Search"]');
          if (go && canEdit() && /^(?:search|søg)$/i.test(go.getAttribute('aria-label') || go.innerText.trim())) {
            go.click(); mark('kw', true, 'Søgt i eBays katalog');
          }
        }
        const skip = await waitFor(() => stepButton(/^continue without match$/), 3500);
        if (skip && !S.done.skip) {
          S.done.skip = true;
          skip.click();
          if (await waitFor(() => canEdit() && !/\/sl\/prelist\//.test(location.pathname), 5000)) await genericForm();
          return;
        }
        return banner('Vælg den rigtige vare eller "Continue without match".');
      }
      // Trinnet før selve annoncen: eBay vil kun kende standen.
      if (/\/sl\/prelist\/identify/.test(location.pathname)) {
        const category = '[role=dialog] .category-picker__suggested-section button.se-field-card__body';
        const phase = await waitFor(() => canEdit() && (document.querySelector('input[name=condition]') ||
          [...document.querySelectorAll(category)].some(visible) || stepButton(/^continue without match$/)), 6000);
        if (!phase || !canEdit()) return banner('Tjek kategori og stand på eBay.');
        const choices = [...document.querySelectorAll(category)].filter(b => visible(b) && !b.form);
        if (choices.length) {
          const known = {
            'led strip': 'Home & Garden > Lamps, Lighting & Ceiling Fans > String Lights, Fairy Lights',
            'smartphone': 'Cell Phones & Accessories > Cell Phones & Smartphones',
            'mobiltelefon': 'Cell Phones & Accessories > Cell Phones & Smartphones',
          }[norm(d.productType)];
          const text = b => b.innerText.replace(/\s+/g, ' ').trim();
          const exact = known ? selectChoice(choices, [known], text) : matchingCategory(choices, text);
          // eBay har selv sorteret forslagene efter varens navn, så det øverste er bedre end at spørge.
          const pick = exact || closest(choices, text) || wares(choices.map(el => ({ el, text: text(el) })))[0]?.el;
          const name = pick && text(pick);
          if (pick) pick.click();
          else banner('Vælg en kategori på eBay. Jeg fortsætter bagefter.');
          if (!await waitFor(() => canEdit() && ![...document.querySelectorAll(category)].some(visible), 45000)) return;
          mark('cat', exact || !pick ? true : 'guess', 'Kategori' + (exact || !pick ? '' : ': ' + name + ' (mit bedste gæt)'));
        }
        if (!document.querySelector('input[name=condition]')) {
          const skip = await waitFor(() => stepButton(/^continue without match$/), 3500);
          if (skip && !S.done.skip) { S.done.skip = true; skip.click(); }
        }
        await waitFor(() => { if (!canEdit()) return false; completeDetails(); return 'cond' in S.done; }, 8000);
        const next = S.done.cond && await waitFor(() => stepButton(/^continue to listing$/), 4000);
        if (!next) return banner('Vælg varens stand, og tryk "Continue to listing". Så fortsætter jeg.');
        // Siden opdaterer efter valget af stand og overhører et tryk, der kommer for tidligt.
        for (let tries = 0; tries < 3; tries++) {
          await sleep(1200);
          stepButton(/^continue to listing$/)?.click();
          if (await waitFor(() => canEdit() && !/\/sl\/prelist\//.test(location.pathname), 6000)) return genericForm();
        }
        return banner('Tryk "Continue to listing". Så fortsætter jeg.');
      }
      if (ebayDraft()) return ebayListing();
      if (/^\/(sl|lstng|sell)\//.test(location.pathname)) await genericForm('eBay');
    }

    /* ---------------- Tradera ---------------- */
    function setRich(el, text) {
      if (!el?.isContentEditable || !canEdit() || edited(el)) return false;
      el.focus();
      S.writing = true;
      try {
        document.execCommand('selectAll', false, null);
        document.execCommand('insertText', false, text);
      } finally { S.writing = false; }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return norm(el.innerText) === norm(text);
    }
    async function tradera() {
      if (signedOut()) return banner('Log ind på Tradera. Så fortsætter jeg bagefter.');
      if (!/\/selling\/(new|draft)/.test(location.pathname)) return;
      const file = await waitFor(() => imageField() || document.getElementById('shortDescription'));
      if (!S.done.img) { await addPhotos(file); if (file) await sleep(2500); }
      // Tradera viser "Bliv ved" efter billederne. Det er ikke udgiv – bare næste trin.
      const more = await waitFor(() => document.getElementById('shortDescription') || stepButton(/^(?:bliv ved|fortsätt|continue to details)$/), 30000);
      if (more && more.tagName === 'BUTTON') {
        const ready = await waitFor(() => S.photosSent && photoCount() === d.images.length && d.images.length > 0, 10000);
        if (!ready || !canEdit() || !visible(more) || stepButton(/^(?:bliv ved|fortsätt|continue to details)$/) !== more) return;
        more.click();
      }
      const title = await waitFor(() => document.getElementById('shortDescription'), 45000);
      if (!title) return banner('Formularen blev ikke fundet. Udfyld resten selv.');
      await sleep(1500); // lad Traderas egen AI udfylde først, så vi overskriver bagefter
      mark('title', setVal(title, d.title), 'Overskrift');
      mark('desc', setRich(document.getElementById('tip-tap-editor') || document.querySelector('[contenteditable=true]'), d.description), 'Beskrivelse');
      const bid = document.getElementById('openingBid') || byLabel(/pris/i);
      // Tradera viser prisen i brugerens valuta (DKK for danskere, SEK for svenskere).
      const currency = [bid?.dataset.currency, bid?.labels?.[0]?.innerText, bid?.parentElement?.innerText].join(' ');
      const cur = /DKK/i.test(currency) ? 'DKK' : 'SEK';
      const val = cur === 'DKK' ? d.price : d.priceSek;
      const knownCurrency = !/USD|EUR|GBP|NOK|€|£/i.test(currency) && !(/DKK/i.test(currency) && /SEK/i.test(currency));
      mark('price', bid && val && knownCurrency && setVal(bid, val), knownCurrency ? 'Startpris · ' + val + ' ' + cur : 'Kontrollér valutaen');
      completeDetails();
      if (!S.done.cat && !S.done.sub) mark('cat', false, 'Kontrollér kategorien på Tradera');
      banner('Vælg stand, sæt flueben i "Jeg bekræfter" og tryk Publicer.');
    }

    async function genericForm() {
      const file = await waitFor(() => imageField() || document.querySelector('input[name=title],input#title'), 8000);
      if (!canEdit()) return;
      if (file?.type === 'file') await addPhotos(file);
      completeDetails();
      refillText();
      for (const [key, text] of [['title', 'Overskrift'], ['desc', 'Beskrivelse'], ['price', 'Pris'], ['cat', 'Kategori']]) {
        if (!S.done[key] && !(key === 'cat' && S.done.sub)) mark(key, false, text);
      }
    }

    // Vent på sælgerens eget valg i et login- eller samtykkevindue.
    // Genoptag kun på samme annonce og i højst to minutter.
    function resumeAfterDialog() {
      if (!pageForListing() || S.resume || S.resumed) return;
      const path = location.href;
      let ticks = 0;
      S.resume = setInterval(() => {
        const samePage = path === location.href && S === window.__saState;
        if (samePage && protectedPage() && ++ticks < 240) return;
        clearInterval(S.resume);
        S.resume = null;
        if (samePage && !protectedPage()) {
          S.resumed = true;
          SA_FILL(site, d);
        }
      }, 500);
    }
    // The mobile composer opens a separate image editor for each photo.
    const mobileTitle = 'input[aria-label="Hvad sælger du?"],input[aria-label="What are you selling?"]';
    const english = () => !!document.querySelector('input[aria-label="What are you selling?"]');
    function mobileFacebook() {
      if (site !== 'facebook' || !/^\/marketplace\/selling\/item\/?$/.test(location.pathname)) return null;
      return document.querySelector(mobileTitle)?.closest('div[data-type=container]');
    }
    function mobileAction(label, parent = document) {
      const matches = [...parent.querySelectorAll('span')].filter(el => el.getClientRects().length && el.textContent.trim() === label)
        .map(el => el.closest('[data-action-id]')).filter(el => visible(el) && !el.closest('a,button[type=submit]') &&
          el.innerText.replace(/[^\p{L}\d ]/gu, '').trim() === label.replace(/[^\p{L}\d ]/gu, '').trim());
      return matches.length === 1 ? matches[0] : null;
    }
    function mobileChoice(label) {
      const row = [...(mobileFacebook()?.children || [])].find(el => el.innerText.trim() === label);
      return row?.nextElementSibling;
    }
    async function chooseMobile(label, value, key) {
      if (!value || !canEdit()) return;
      const row = mobileChoice(label);
      if (!row) return;
      const open = mobileAction(english() ? 'Select' : 'Vælg', row);
      if (open) {
        open.click();
        const option = await waitFor(() => {
          if (protectedPage()) return null;
          if (key === 'cat' && !/Skift kategori|Change category/i.test(document.body.innerText)) return null;
          if (key === 'cond' && !mobileFacebook()) return null;
          return mobileAction(value);
        }, 3500);
        if (!option) {
          // Luk listen igen, ellers er formularen væk, og resten bliver ikke udfyldt.
          document.querySelector('[role=button][aria-label=Back],[role=button][aria-label=Tilbage]')?.click();
          await waitFor(mobileFacebook, 3500);
          mark(key, false, 'Vælg ' + label.toLowerCase());
          return;
        }
        option.click();
      }
      const ok = await waitFor(() => canEdit() && mobileChoice(label)?.innerText.split('\n')[0].trim() === value, 3500);
      mark(key, !!ok, ok ? label + ' · ' + value : 'Tjek ' + label.toLowerCase());
    }
    async function mobilePhotos() {
      if (!d.images?.length || S.photosSent || photoCount() || !canEdit()) return;
      S.photosSent = true;
      const en = english();
      for (let i = 0; i < d.images.length; i++) {
        const form = mobileFacebook();
        if (!form || !canEdit() || photoCount() !== i || form.querySelector(mobileTitle)?.value !== d.title) break;
        const add = mobileAction(en ? 'Add photos' : 'Tilføj billeder', form);
        const picker = imageField();
        if (!add || !picker) break;
        add.click();
        const choose = await waitFor(() => canEdit() && mobileAction(en ? 'Upload photo' : 'Overfør billede'), 2500);
        if (!choose) break;
        choose.click();
        const file = await waitFor(() => {
          // Facebook hides the composer while the photo chooser is open.
          return canEdit() && picker.isConnected && picker.accept === 'image/*' && !picker.files.length && picker;
        }, 2800);
        if (!file || !canEdit() || !mobileFacebook()) break;
        await upload(file, [d.images[i]], i);
        const save = await waitFor(() => {
          if (location.pathname !== '/' || protectedPage() || document.images.length !== 1 ||
              !document.images[0].naturalWidth || !file.isConnected || file.files.length !== 1 ||
              /offentliggør|udgiv|publish/i.test(document.body.innerText)) return null;
          const buttons = [...document.querySelectorAll('[role=button]')].filter(el =>
            visible(el) && el.innerText.trim() === (en ? 'Save' : 'Gem') && !el.closest('form,a,button[type=submit]'));
          return buttons.length === 1 ? buttons[0] : null;
        }, 6000);
        if (!save) break;
        save.click();
        if (!await waitFor(() => canEdit() && photoCount() === i + 1, 10000)) break;
      }
    }
    // De engelske navne er aflæst på Facebook 23.12.2026. Findes et navn ikke i listen, vælger sælgeren selv.
    function facebookCategory() {
      const type = norm(d.productType);
      if (/^(?:mobiltelefon|smartphone)$/.test(type)) return ['Mobile phones', 'Mobiltelefoner'];
      if (/cykel$/.test(type) && d.itemType === 'sport') return ['Bicycles', 'Cykler'];
      const wear = { Dame: ["Women's clothing & shoes", 'Dametøj og -sko'], Herre: ["Men's clothing & shoes", 'Herretøj og -sko'] }[d.gender] || [];
      return { electronics: ['Electronics & computers', 'Elektronik og computere'], clothing: wear, shoes: wear,
        furniture: ['Furniture', 'Møbler'], kitchen: ['Household', 'Husholdning'], decor: ['Household', 'Husholdning'],
        garden: ['Garden', 'Have'], tool: ['Tools', 'Værktøj'], toy: ['Toys & Games', 'Legetøj og spil'], baby: ['Baby & kids', 'Baby og børn'],
        sport: ['Sports & Outdoors', 'Sport og udendørsliv'], vehicle_part: ['Auto parts', 'Reservedele til biler'],
        book_media: ['Books, Movies & Music', 'Bøger, film og musik'], jewelry: ['Jewelry & Accessories', 'Smykker og tilbehør'],
        other: ['Miscellaneous', 'Diverse'] }[d.itemType] || [];
    }
    async function facebook() {
      if (!canEdit()) return;
      const input = await waitFor(() => canEdit() && imageField(), 3500);
      if (!canEdit()) return;
      if (mobileFacebook()) {
        refillText();
        const en = english();
        const category = facebookCategory()[en ? 0 : 1];
        const condition = (en ? { 'Brugt, god stand': 'Used - Good', 'Som ny': 'Used - Like New', 'Ny': 'New', 'Brugt, slidt': 'Used - Fair' } :
          { 'Brugt, god stand': 'Brugt – god', 'Som ny': 'Brugt – som ny', 'Ny': 'Ny', 'Brugt, slidt': 'Brugt – nogenlunde' })[d.condition];
        await chooseMobile(en ? 'Category' : 'Kategori', category, 'cat');
        await chooseMobile(en ? 'Condition' : 'Stand', condition, 'cond');
        if (!canEdit() || !mobileFacebook()) return;
        completeDetails();
        refillText();
        await mobilePhotos();
        return;
      }
      if (input) await addPhotos(input);
      refillText();
      completeDetails();
      const groups = {
        electronics: ['Elektronik', 'Electronics'], clothing: ['Tøj og tilbehør', 'Clothing & accessories'],
        furniture: ['Møbler', 'Furniture'], kitchen: ['Køkkenudstyr', 'Kitchenware'],
      };
      for (const [key, labels, choices] of [
        ['cat', ['Kategori', 'Category'], [d.productType, ...(groups[d.itemType] || []), ...facebookCategory()]],
        ['cond', ['Stand', 'Condition'], conditionLabels[d.condition] || []],
      ]) {
        if (S.done[key] || !canEdit() || !choices.some(Boolean)) continue;
        const control = selectChoice([...document.querySelectorAll('[role=combobox][aria-expanded=false]')]
          .filter(el => visible(el) && !edited(el) && !el.closest('nav,header,[role=search]') && !el.value), labels, el => el.innerText);
        if (!control) continue;
        control.click();
        const option = await waitFor(() => selectChoice([...document.querySelectorAll('[role=listbox] [role=option]')].filter(visible), choices), 1100);
        if (!canEdit() || !option || control.getAttribute('aria-expanded') !== 'true') break;
        const value = labelOf(option);
        option.click();
        mark(key, !!(await waitFor(() => visible(control) && norm(control.innerText).includes(norm(value)), 800)), labels[0]);
      }
    }
    const run = { dba, gul, ebay, tradera, facebook }[site];
    closeAdvert();
    if (protectedPage()) {
      window.__saRunning = false;
      resumeAfterDialog();
      return;
    }
    Promise.resolve(run ? run() : null)
      .then(() => {
        if (canEdit() && !dbaDelivery() && !/\/sl\/prelist\//.test(location.pathname)) {
          review();
          watchForm();
        }
      })
      .catch((e) => banner('Udfylderen stoppede: ' + (e && e.message)))
      .finally(() => {
        window.__saRunning = false;
        if (protectedPage()) resumeAfterDialog();
      });
  }

  /* Vælger altid kun nødvendige cookies. Didomi (GulogGratis og Tradera) har en funktion til det; Tradera viser ingen afvis-knap.
     Ellers trykkes kun en entydig knap i en boks, der handler om cookies. Appen kører koden på salgssiden og i DBA's cookieramme. */
  function SA_COOKIES() {
    if (window.__saCookies) return;
    window.__saCookies = true;
    const wanted = /^(?:(?:tillad |accepter |allow |accept |tillåt )?(?:kun|endast|only) (?:nødvendige|nödvändiga|necessary|essential)(?: cookies| kakor)?|(?:afvis|avvisa|neka|decline|reject) (?:alle|alla|all|valgfrie|valgfri|valfria|optional)(?: cookies| kakor)?)$/;
    const seen = el => el.isConnected && el.getClientRects().length > 0;
    let left = 60;
    const press = () => {
      if (window.Didomi?.notice?.isVisible?.()) return window.Didomi.setUserDisagreeToAll();
      const hits = [...document.querySelectorAll('button,[role=button]')].filter(el => {
        const text = String(el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (!seen(el) || !wanted.test(text) || el.closest('form[action*="login"]')) return false;
        for (let box = el.parentElement, i = 0; box && box !== document.body && i < 8; box = box.parentElement, i++) if (/cookie|kakor/i.test(box.innerText)) return true;
        return false;
      });
      if (hits.length === 1) return hits[0].click();
      if (--left > 0) setTimeout(press, 500);
    };
    press();
  }

  const api = { SITES, SA_FILL, SA_COOKIES, cookieScript: () => `(${SA_COOKIES.toString()})();`, script: (site, data) => `(${SA_FILL.toString()})(${JSON.stringify(site)}, ${JSON.stringify(data)});` };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Publishers = api;
})(typeof window !== 'undefined' ? window : globalThis);
