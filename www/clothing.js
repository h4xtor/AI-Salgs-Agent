/* Tøj og sko: størrelse, hvem det er til, farve og materiale som tryk-valg, og faste oversættelser,
   så annoncen kan skrives på dansk, svensk og engelsk uden at en AI gætter. */
(function (root) {
  'use strict';

  const GENDERS = ['Dame', 'Herre', 'Unisex', 'Pige', 'Dreng'];
  const CONDITIONS = ['Ny', 'Som ny', 'Brugt, god stand', 'Brugt, slidt', 'Defekt eller til reservedele'];
  const COLOURS = ['sort', 'hvid', 'grå', 'beige', 'brun', 'blå', 'mørkeblå', 'lyseblå', 'grøn', 'rød', 'lyserød', 'lilla', 'gul', 'orange'];
  // Tasker, bælter, huer m.m. har ingen tøjstørrelse, der betyder noget for salget.
  const ONE_SIZE = /(?:taske|rygsæk|kuffert|pung|briller|paraply|slips|halstørklæde|hue|kasket|hat)$/i;
  const LETTERS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL'];
  const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => String(from + i * step));

  const typeOf = ident => {
    const type = String(ident?.typeDa || ident?.vare || '');
    return /^\p{Lu}\p{Ll}/u.test(type) ? type.charAt(0).toLocaleLowerCase('da-DK') + type.slice(1) : type;
  };
  const isWear = ident => ['clothing', 'shoes'].includes(ident?.itemType);
  const needsSize = ident => isWear(ident) && !ONE_SIZE.test(typeOf(ident));

  function sizes(ident) {
    const child = ['Pige', 'Dreng'].includes(ident.details?.gender);
    if (ident.itemType === 'shoes') return child ? range(20, 36, 1) : range(35, 47, 1);
    if (child) return range(50, 176, 6);
    return /jeans|bukser/i.test(typeOf(ident)) ? [...LETTERS, ...range(34, 46, 2), ...range(24, 38, 1).map(n => 'W' + n)] : [...LETTERS, ...range(34, 46, 2)];
  }

  // Skøn over den pakkede vare: [kg, cm, cm, cm]. Kun til pakkevalget, aldrig som fakta i annoncen.
  const PACKED = [[/støvle/i, 1.8, 40, 30, 15], [/frakke|dunjakke|vinterjakke/i, 1.5, 40, 35, 14], [/jakke|blazer|jakkesæt/i, 1, 38, 30, 10],
    [/jeans|bukser|hættetrøje|sweater|cardigan|trøje/i, 0.8, 35, 28, 8], [/taske|rygsæk/i, 0.9, 40, 30, 14]];
  function parcel(ident) {
    const [, kg, ...cm] = PACKED.find(([re]) => re.test(typeOf(ident))) || (ident.itemType === 'shoes' ? [null, 1.2, 35, 24, 13] : [null, 0.4, 33, 25, 5]);
    return { cm, kg };
  }

  /* ---------- aflæs vaskemærket ---------- */
  const FIBRES = [
    ['bomuld', 'bomull', 'cotton', 'coton|baumwolle|algod[oó]n|katoen'], ['uld', 'ull', 'wool', 'laine|wolle|lana'],
    ['polyester', 'polyester', 'polyester', 'poliéster'], ['viskose', 'viskos', 'viscose', 'viscosa|viscose|rayon'],
    ['elastan', 'elastan', 'elastane', 'elasthan[ne]*|spandex|lycra'], ['nylon', 'nylon', 'nylon', 'polyamid[e]?|poliamida'],
    ['akryl', 'akryl', 'acrylic', 'acryl|acrylique'], ['silke', 'siden', 'silk', 'soie|seide|seta'],
    ['hør', 'linne', 'linen', 'lin|leinen|lino'], ['læder', 'läder', 'leather', 'leder|cuir'],
    ['kashmir', 'kashmir', 'cashmere', 'cachemire|kaschmir'], ['lyocell', 'lyocell', 'lyocell', 'tencel'], ['modal', 'modal', 'modal', ''],
  ].map(([da, sv, en, more]) => ({ da, sv, en, re: new RegExp('^(?:' + [da, sv, en, more].filter(Boolean).join('|') + ')$', 'i') }));
  const fibre = word => FIBRES.find(f => f.re.test(word));

  function material(lines) {
    const parts = new Map();
    for (const { text } of lines) {
      for (const m of String(text).matchAll(/(\d{1,3})\s*%\s*([\p{L}]+)|([\p{L}]+)\s+(\d{1,3})\s*%/gu)) {
        const share = Number(m[1] || m[4]), found = fibre(m[2] || m[3]);
        if (!found || share < 1 || share > 100) continue;
        if (parts.has(found.da) && parts.get(found.da) !== share) return ''; // for og yderstof står hver for sig
        parts.set(found.da, share);
      }
    }
    const total = [...parts.values()].reduce((sum, n) => sum + n, 0);
    return total === 100 ? [...parts].sort((a, b) => b[1] - a[1]).map(([name, share]) => share + ' % ' + name).join(', ') : '';
  }

  // En mærkat viser ofte kun "M" eller "EUR 38". Kun ét entydigt fund må bruges.
  function labelSize(lines, ident) {
    const found = new Set();
    for (const { text, conf = 1 } of lines) {
      if (conf < 0.8) continue;
      const line = String(text).trim();
      const letter = line.match(/^(XXS|XS|S|M|L|XL|XXL)$/);
      const euro = line.match(/^(?:EU|EUR)\s*(\d{2}(?:[.,]5)?)$/i);
      const waist = line.match(/^W\s*(\d{2})\s*[/x ]?\s*L\s*(\d{2})$/i);
      if (letter && ident.itemType === 'clothing') found.add(letter[1]);
      if (euro) found.add(euro[1].replace(',', '.'));
      if (waist) found.add('W' + waist[1] + ' L' + waist[2]);
    }
    return found.size === 1 ? [...found][0] : '';
  }

  function genderHint(texts, ident) {
    const text = texts.join(' ').toLowerCase();
    const women = /\b(?:women'?s?|ladies|dame[rn]?|damen|femme)\b/.test(text), men = /\b(?:men'?s|mens|herre[rn]?|herren|homme)\b/.test(text);
    if (women !== men) return women ? 'Dame' : 'Herre';
    return !men && /(?:^|\s)(?:kjole|nederdel|højhælede sko)$/i.test(typeOf(ident)) ? 'Dame' : '';
  }

  /* ---------- tekst ---------- */
  const PLURAL = /(?:bukser|jeans|shorts|handsker|sokker|briller|sko|sneakers|støvler|sandaler|badetøj|leggings|stiletter)$/i;
  const NEUTER = /(?:sæt|halstørklæde|slips|bælte|undertøj)$/i;
  const article = type => PLURAL.test(type) ? '' : NEUTER.test(type) ? 'et ' : 'en ';

  function title(ident, max) {
    const type = typeOf(ident);
    const name = [ident.maerke, ident.model].filter(Boolean).join(' ');
    const head = name ? name + ' ' + type : type.charAt(0).toLocaleUpperCase('da-DK') + type.slice(1);
    const size = needsSize(ident) && ident.details?.size ? 'str. ' + ident.details.size : '';
    const fits = parts => parts.filter(Boolean).join(', ').length <= max;
    const options = [[head, ident.observedColour, size], [head, size], [head]];
    return (options.find(fits) || [head.slice(0, max)]).filter(Boolean).join(', ');
  }

  function intro(ident) {
    const type = typeOf(ident);
    const name = [type, ident.maerke && 'fra ' + ident.maerke, ident.model].filter(Boolean).join(' ');
    const size = needsSize(ident) && ident.details?.size ? ' i størrelse ' + ident.details.size : '';
    return 'Jeg sælger ' + article(type) + name + size + '.' + (ident.observedColour ? ' Farven er ' + ident.observedColour + '.' : '');
  }

  const GENDER = { Dame: ['Women', 'Dam'], Herre: ['Men', 'Herr'], Unisex: ['Unisex', 'Unisex'], Pige: ['Girls', 'Flicka'], Dreng: ['Boys', 'Pojke'] };
  /** Linjer om hvem og materiale på engelsk eller svensk. null, hvis noget ikke kan oversættes sikkert. */
  function translatedDetails(ident, lang) {
    const en = lang === 'en', out = [];
    const { gender, material: cloth } = ident.details || {};
    if (gender) {
      if (!GENDER[gender]) return null;
      out.push((en ? 'For: ' : 'Till: ') + GENDER[gender][en ? 0 : 1]);
    }
    if (cloth) {
      let known = true;
      const words = cloth.replace(/\p{L}+/gu, word => { const f = fibre(word); known &&= !!f; return f ? f[lang] : word; });
      if (!known) return null;
      out.push('Material: ' + words);
    }
    return out;
  }

  /* ---------- mærker ---------- */
  const BRANDS = ['Ganni', 'Zara', 'H&M', 'Samsøe Samsøe', 'Envii', 'Gina Tricot', 'Monki', 'Weekday', '& Other Stories', 'COS', 'Mango',
    'Pieces', 'Vero Moda', 'Only', 'Vila', 'Selected Femme', 'Selected Homme', 'NA-KD', 'Bershka', 'Pull&Bear', 'Stradivarius',
    'Brandy Melville', 'Baum und Pferdgarten', 'Stine Goya', 'Mads Nørgaard', 'Moss Copenhagen', 'Noisy May', 'JJXX', 'Jack & Jones',
    'Birger et Mikkelsen', 'Neo Noir', 'Sofie Schnoor', 'Rotate', 'Saks Potts', 'Skall Studio', 'Lala Berlin', 'Carhartt', 'The North Face',
    'Patagonia', 'Tommy Hilfiger', 'Calvin Klein', 'Ralph Lauren', 'Dr. Martens', 'Converse', 'Vans', 'New Balance', 'Asics', 'Birkenstock',
    'UGG', 'Nike', 'Adidas', 'Puma', 'Hummel', 'Levi’s', 'Wood Wood', 'Rains', 'Fjällräven', 'Champion', 'Uniqlo', 'ASOS', 'Lacoste', 'Napapijri'];
  // Almindelige ord på vaskemærker. Står de alene, er de kun et forslag.
  const COMMON = new Set(['only', 'cos', 'pieces', 'mango', 'weekday', 'vila', 'vans', 'champion', 'rains', 'rotate']);
  const key = s => String(s || '').toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  /** Mærke fra mærkaten er sikkert. Mærke fra et billedmatch er kun et forslag, sælgeren trykker på. */
  function brand(lines, labels) {
    const rows = new Set(lines.filter(l => (l.conf ?? 1) >= 0.7).map(l => key(l.text)));
    const printed = BRANDS.filter(b => rows.has(key(b)));
    if (printed.length === 1 && !COMMON.has(key(printed[0]))) return { printed: printed[0] };
    if (printed.length) return { suggestion: printed[0] };
    const seen = labels.map(l => ' ' + key(l) + ' ');
    return { suggestion: BRANDS.find(b => !COMMON.has(key(b)) && seen.some(l => l.includes(' ' + key(b) + ' '))) || '' };
  }

  const api = { GENDERS, CONDITIONS, COLOURS, BRANDS, isWear, needsSize, sizes, parcel, material, labelSize, genderHint, title, intro, translatedDetails, brand };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Clothing = api;
})(typeof window !== 'undefined' ? window : globalThis);
