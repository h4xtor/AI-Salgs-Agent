/* Holder tilbehør, kopier, defekte ting, samlede partier og forkert køn/alder ude af prisen.
   Tilbehørsfiltret bygger på idéen fra PR #83, skrevet forfra her. Ingen AI: kun ord i annoncens titel. */
(function (root) {
  'use strict';

  const fold = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae');
  const words = list => new RegExp('(?<![a-z0-9])(?:' + list + ')(?![a-z0-9])');

  // Det, der loves med i handlen, siger intet om selve varen.
  const mainPart = title => fold(title).split(/\s(?:med|inkl\w*|incl\w*|including|with|w\/|mit|og|and|samt)\s|\s*[+&]\s*/)[0];

  const ACCESSORY = words('mobilskal|fodral|skarmskydd|reservdel\\w*|lagningskit|repair kit|gangjarn|oronkuddar|ear ?pads?|covers?|cases?|(?:tele|mobil)?covers?|etuier|etui|hylster|sleeves?|panserglas|beskyttelsesglas|haerdet glas|screen protectors?|tempered glass|' +
    'skins?|reservedele?|spare parts?|replacement|erstatnings\\w+|controllere?s?|controllers?|gamepads?|joysticks?|joy-?cons?|brugsanvisning|manuals?|' +
    'dummy|attrap|stickers?|klistermaerker?|bundkort|motherboard|logic board|housing|bagcover|kun (?:aeske|kasse|boks)n?|(?:aeske|kasse|box) only|only box|' +
    '(?:tom|empty)(?: \\w+){0,4} (?:aeske|kasse|boks|box)|(?:aeske|kasse) uden');
  // Ord, der også kan beskrive varen selv ("bærbar 15 tommer skærm"). De tæller kun, når de står først eller hører til noget.
  const PART = 'skaerm|screen|lcd|display|oplader|charger|batteri|battery|kabel|cable|rem|strap|urrem|spil|games?|taske|aeske|kasse|box|holder|stativ|stand|mount|adapter|dock|pung|filter|pude|knap|lagen|snorebaand|laces?';
  const GAME = words('(?:\\w*-?)?spil|games?|cartridge');
  const LEADING_PART = new RegExp('^\\W*(?:(?:ny|nyt|original|orig|genuine|new|brugt)\\W+)*(?:' + PART + ')(?![a-z0-9])');
  const PART_FOR = new RegExp('(?<![a-z0-9])(?:' + PART + ')\\s+(?:till?|for|fits|passer)(?![a-z0-9])');
  const COPY = words('kopi(?:vare)?r?|replika|replicas?|fakes?|imitation|knock-?offs?|uaegte|dupes?|aaa|1:1|(?:super|ua) ?clone|inspireret af|ikke aegte|not authentic');
  const NOT_COPY = /(?<![a-z0-9])(?:ikke|ingen|ej|no|not|never)\s+(?:en\s+|a\s+)?(?:kopi|fake|replika|replica|uaegte)(?![a-z0-9])|(?<![a-z0-9])(?:fake|imitation|imiteret)\s+(?:af\s+)?(?:fur|pels|laeder|leather|skind|ruskind|suede)/g;
  const OWN_COPY = words('kopi(?:vare)?r?|replika|replicas?|fake|knock-?offs?|uaegte|(?:super|ua) ?clone|ikke aegte|not authentic');
  const DEFECT = words('trasig\\w*|sonder|defekte?|broken|for parts|parts only|not working|virker ikke|cracked|knust|revnet|oedelagt|odelagt|skadet|faulty|as is|icloud last|icloud locked|til reservedele');
  const LOT = words('[2-9]\\s*st|(?:job ?)?lots?|lot of \\d+|bulk|bundle|bundles|toejpakke|tojpakke|samlet (?:pakke|parti)|parti|(?:[2-9]|\\d{2,3})\\s*(?:stk|pcs|styks|pieces)|[2-9]x|x[2-9]');
  const CHILD = words('born|bornetoj|borne\\w*|baby\\w*|pige[rn]?|dreng(?:en|e)?|junior|kids?|boys?|girls?|children|child|toddler|infant|youth|str\\.?\\s*(?:5[06]|6[28]|74|8[06]|9[28]|104|110|116|122|128|134|140|146|152|158|164|170|176)|(?:5[06]|6[28]|74|8[06]|9[28]|104|110|116|122|128|134|140|146|152|158|164|170|176)(?:\\s*cm)?$');
  const WOMEN = words("dame[rn]?|dametoj|kvinder?|women'?s?|womens|ladies|lady|damen|femme"), MEN = words("herre[rn]?|herretoj|maend|mand|men'?s|mens|herren|homme");

  function wrongWearer(ident) {
    const gender = ident.details?.gender;
    if (!gender || !['clothing', 'shoes'].includes(ident.itemType)) return () => false;
    return title => {
      const women = WOMEN.test(title), men = MEN.test(title), child = CHILD.test(title);
      if (gender === 'Pige' || gender === 'Dreng') return !child && (women || men);
      if (child) return true;
      return gender === 'Dame' ? men && !women : gender === 'Herre' ? women && !men : false;
    };
  }

  // "Pung til iPhone 13": står der "til" lige foran mærket eller modellen, er det ikke varen selv.
  function madeForItem(ident) {
    const names = [ident.maerke || ident.brand, ident.model].map(name => fold(name).match(/[a-z0-9]+/g)).filter(Boolean)
      .map(chunks => chunks.join('[^a-z0-9]*'));
    if (!names.length) return () => false;
    const re = new RegExp('(?<![a-z0-9])(?:till?|for|fits|fur|passer till?|compatible with|kompatibel med)\\s+(?:' + names.join('|') + ')(?![a-z0-9])');
    return title => re.test(title);
  }

  /** Funktion, der siger hvorfor en annoncetitel ikke er den samme slags vare. '' = brug den. */
  function reasonFor(ident) {
    const own = fold([ident.vare, ident.product, ident.typeDa, ident.model, ident.searchQuery, ident.searchQueryDa].filter(Boolean).join(' '));
    const ownWords = own.split(/[^a-z0-9]+/).filter(w => w.length > 2);
    // Sælger man selv et cover eller en controller, er ordet ikke et tegn på tilbehør.
    const isOwn = re => ownWords.some(w => re.test(w)) || re.test(own);
    const watch = /(?:^|\s|\w)(?:watch|armbandsur|smartur|ur)(?:\s|$)/.test(own);
    const accessory = !isOwn(ACCESSORY), part = !ownWords.some(w => new RegExp('(?:' + PART + ')$').test(w));
    const copy = !isOwn(COPY), lot = !LOT.test(own);
    const gameConsole = /konsol|console/.test(own);
    const wearer = wrongWearer(ident), madeFor = madeForItem(ident);
    return value => {
      const title = fold(value), main = mainPart(value);
      if (copy && COPY.test(title.replace(NOT_COPY, ' '))) return 'kopi';
      if (DEFECT.test(title)) return 'defekt';
      if (accessory && ACCESSORY.test(watch ? main.replace(/\bcases?\b/g, ' ') : main)) return 'tilbehør';
      if (gameConsole && GAME.test(main) && !/konsol|console/.test(main)) return 'spil';
      if ((part && (LEADING_PART.test(main) || PART_FOR.test(main))) || madeFor(main)) return 'tilbehør';
      if (lot && LOT.test(title)) return 'flere varer';
      return wearer(title) ? 'andet køn eller alder' : '';
    };
  }

  /* RAM og drev prissættes efter størrelse og type. Mærket betyder næsten intet for prisen. */
  const RAM = words('ram|ddr\\d\\w?|(?:so-?|u|r)?dimm'), DRIVE = words('ssd|hdd|nvme|\\w*harddisk\\w*|hard ?drive');
  const COMPUTER = words('i[3579]|ryzen\\w*|macbook|thinkpad|ideapad|vivobook|elitebook|latitude|gaming ?pc|gamer ?pc|icore|matebook|pavilion|probook|optiplex|prodesk|(?:rx|gtx|rtx) ?\\d{3,4}\\w*|playstation|ps[45]|xbox|bundkort|motherboard');
  const WHOLE_DEVICE = /^(?:baerbar|stationaer|gaming|laptop|pc|computer|mobil|telefon|tablet)/;

  function readSpec(text) {
    const t = fold(text);
    const sizes = [...new Set([...t.matchAll(/(?<![a-z0-9.,])(\d+(?:[.,]\d+)?) ?(gb|tb)(?![a-z0-9/])/g)]
      .map(([, n, unit]) => Number(n.replace(',', '.')) * (unit === 'tb' ? 1000 : 1)))];
    const kit = /(?<![a-z0-9])(\d{1,2}) ?[x×] ?(\d{1,3})(?!\d)/.exec(t); // "2x8GB" og "(2x4)", men ikke "1Rx8"
    const many = /(?<![a-z0-9])([2-9]) ?(?:x|×|stk?|pcs|modul(?:er|es)|sticks)(?![a-z0-9])/.exec(t);
    const pieces = Number(kit?.[1] || many?.[1] || 1);
    const module = /pc\dl?[ -]?\d{4,5}[a-z]{0,2}-([sur])/.exec(t)?.[1];
    // Varenumrene siger formen: Samsung M471, SK hynix HMA..S6, Crucial CT..SF og Kingston KVR..S er til bærbar.
    const laptopCode = /(?<![a-z0-9])(?:m47[14]a|hma\w{2,4}s6|ct\d+g\d+sf|kvr\d+s\d)/.test(t), desktopCode = /(?<![a-z0-9])(?:m378a|hma\w{2,4}u6|ct\d+g\d+df|kvr\d+n\d)/.test(t);
    const form = laptopCode || module === 's' || /so-? ?dimm|baerbar|laptop|notebook|macbook|imac/.test(t) ? 'SO-DIMM'
      : module === 'r' || /(?<!non[- ]?)(?<![a-z])ecc|rdimm|registered|server/.test(t) ? 'server'
      : desktopCode || module === 'u' || /(?<![a-z])u?dimm|desktop|stationaer/.test(t) ? 'UDIMM' : '';
    const gen = /ddr ?(\d)/.exec(t)?.[1] || /(?<![a-z0-9])pc([2-5])l?(?!\d)/.exec(t)?.[1] || '';
    return { pieces, size: kit ? kit[1] * kit[2] : sizes.length === 1 ? sizes[0] * pieces : 0, gen, form,
      speed: /(?:ddr\d|pc\d)l?[ -]?(\d{4})(?!\d)/.exec(t)?.[1] || '' };
  }

  /** Søgning og sammenligning for RAM og drev, når størrelsen er kendt. Ellers null. */
  function component(ident) {
    const type = fold(ident.typeDa || ident.vare);
    const ram = RAM.test(type);
    if (WHOLE_DEVICE.test(type) || (!ram && !DRIVE.test(type))) return null;
    const own = readSpec([ident.vare, ident.product, ...(ident.data || []), ident.suggestedSize, ...Object.values(ident.details || {})].filter(Boolean).join(' | '));
    if (!own.size || (ram && !own.gen)) return null;
    const size = own.size >= 1000 ? own.size / 1000 + 'TB' : own.size + 'GB';
    const ssd = /ssd|nvme/.test(type);
    const name = ram ? `${size} DDR${own.gen} RAM` : `${size} ${ssd ? 'SSD' : 'harddisk'}`;
    const matches = title => {
      const other = readSpec(title);
      return !COMPUTER.test(fold(title)) && other.size === own.size && other.pieces === own.pieces && (!own.form || !other.form || own.form === other.form) &&
        (ram ? other.gen === own.gen : DRIVE.test(fold(title)) && /ssd|nvme/.test(fold(title)) === ssd);
    };
    return { ram, own, matches, da: name, en: ram || ssd ? name : `${size} hard drive` };
  }

  /** "8 GB DDR4-3200 UDIMM". Kun det, der står på mærkaten, må komme i annoncen. */
  function ramFacts(ident, labelText) {
    const part = component(ident);
    if (!part?.ram) return '';
    const label = readSpec(labelText);
    if (label.gen !== part.own.gen) return '';
    return [label.size === part.own.size && label.pieces === 1 ? label.size + ' GB' : '', `DDR${label.gen}${label.speed ? '-' + label.speed : ''}`,
      label.form === 'server' ? '' : label.form].filter(Boolean).join(' ');
  }

  /** To tydelige prisgrupper: mindst 2,2 gange mellem to nabopriser og flere annoncer på begge sider. */
  function priceGroups(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const side = Math.max(2, Math.ceil(sorted.length * 0.2));
    let split = 0, widest = 2.2;
    for (let i = side; i <= sorted.length - side; i++) {
      const gap = sorted[i] / sorted[i - 1];
      if (gap >= widest) { widest = gap; split = i; }
    }
    return split ? { low: sorted.slice(0, split), high: sorted.slice(split) } : null;
  }

  /** Skriver sælgeren selv, at varen er en kopi? Kunstpels og "ingen kopi" tæller ikke. */
  const looksCopy = text => OWN_COPY.test(fold(text).replace(NOT_COPY, ' '));

  const api = { reasonFor, priceGroups, looksCopy, component, ramFacts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PriceFilter = api;
})(typeof window !== 'undefined' ? window : globalThis);
