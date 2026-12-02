export const supportedItems = Object.freeze({ toilet:'Toilet', wall_toilet:'Væghængt toilet', floor_toilet:'Gulvstående toilet', toilet_seat:'Toiletsæde', cistern:'Cisterne', flush_plate:'Trykplade', 't-shirt':'T-shirt', jacket:'Jakke', sweatshirt:'Sweatshirt', sweater:'Trøje', track_jacket:'Træningsjakke', gaming_chair:'Gamerstol', dress:'Kjole', trousers:'Bukser', shoes:'Sko', chair:'Stol', lamp:'Lampe', vase:'Vase', laptop:'Bærbar computer', phone:'Mobiltelefon', television:'Fjernsyn', other:'' });
export function parseClass(text, brand = '') {
  const clean=String(text).trim().toLowerCase().replace(/^[\s"'\x60]+|[\s"'\x60.!]+$/g,'');
  if (Object.hasOwn(supportedItems,clean)) return supportedItems[clean];
  // Scope first, then strip an independently recognized brand. Do not hunt
  // for names anywhere in the caption: a background chair must not win.
  const phraseStart=clean.split(/[.!?\n]/,1)[0].trim();
  let phrase=phraseStart
    .replace(/^(?:the (?:single |main )?item (?:being )?(?:photographed|shown)(?: for sale)? is |the item for sale is |the main (?:physical )?object (?:in (?:this|the) (?:photo|picture|image) )?is |(?:this|it) is |(?:this|the) (?:picture|image|photo) shows |(?:this|the) (?:picture|image|photo) is of )/, '')
    .replace(/^(?:an?|the) /,'').replace(/^(?:(?:white|black|blue|red|gray|grey|beige|plastic|porcelain|ceramic|wooden|small|large|crew-neck) )+/, '');
  const observedBrand=foldBrand(brand);
  const words=phrase.split(/\s+/);
  if(observedBrand) for(const n of [2,1]) {
    if(words.length>n && foldBrand(words.slice(0,n).join(' '))===observedBrand) {
      phrase=words.slice(n).join(' ');
      break;
    }
  }
  const forms=[
    [/^(?:wall[ -](?:hung|mounted)) toilet\b/, 'wall_toilet'],
    [/^floor[ -](?:standing|mounted) toilet\b/,'floor_toilet'],
    [/^toilet seat\b/,'toilet_seat'], [/^toilet (?:tank|cistern)\b|^cistern\b/,'cistern'],
    [/^flush (?:button|plate)\b/,'flush_plate'],[/^toilet\b/,'toilet'],
    [/^(?:zip(?:ped)?[ -]up )?(?:track|tracksuit|training) jacket\b/,'track_jacket'],
    [/^sweatshirt\b/,'sweatshirt'],[/^sweater\b/,'sweater'],
    [/^t[ -]?shirt\b/,'t-shirt'],[/^jacket\b/,'jacket'],[/^dress\b/,'dress'],
    [/^(?:pair of )?(?:pants|trousers)\b/,'trousers'], [/^(?:pair of )?(?:shoes|sneakers)\b/,'shoes'],
    [/^gam(?:ing|er)[ -]chair\b/,'gaming_chair'],[/^chair\b/,'chair'],[/^lamp\b/,'lamp'],[/^vase\b/,'vase'],
    [/^laptop\b/,'laptop'],[/^(?:mobile |smart)?phone\b/,'phone'],[/^(?:tv|television)\b/,'television']
  ];
  return supportedItems[forms.find(([rule])=>rule.test(phrase))?.[1]] || '';

}
const foldBrand = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s|-/g,'');
const BRAND_MARKS = Object.freeze(['Adidas','Lacoste','Secretlab','Nike','Puma','Reebok','Asics','Hummel','New Balance','The North Face','IKEA','Ifö','Gustavsberg','Grohe','Duravit']);
export function readBrand(text,caption,hasLabel=false) {
  const clean=String(text ?? '');
  const explicit=clean.match(/^\s*(?:brand|mærke|fabrikat|manufacturer)\s*[:=]\s*([\p{L}\p{N} &.'’+‐‑–-]{2,45})$/imu)?.[1]?.trim();
  if (explicit) return explicit;
  function contains(haystack, brand) {
    // Whitespace within a multiword mark may vary; boundaries are still required.
    const normalized = String(haystack ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
    const parts = brand.toLowerCase().split(/\s+/);
    const pattern = brand === 'Secretlab' ? 'secret[\\s-]*lab' : parts.join('[\\s-]+');
    return new RegExp('(?:^|[^\\p{L}\\p{N}])'+pattern+'(?=$|[^\\p{L}\\p{N}])','u').test(normalized);
  }
  const exact=BRAND_MARKS.filter(mark=>contains(clean,mark) && (hasLabel || contains(caption,mark)));
  return exact.length===1 ? exact[0] : '';
}
const SIZE_TOKEN = /^(?:XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|XXXXL|[2-5]XL)$/i;
const isSize = token => SIZE_TOKEN.test(token);
const sizeAlias = token => token.toUpperCase().replace(/^([2-5])XL$/, (_, n) => 'X'.repeat(Number(n)) + 'L');

export function readApparelSize(text, brand) {
  const lines=String(text ?? '').split(/\r?\n/).map(x=>x.trim()).filter(x=>/[\p{L}\p{N}]/u.test(x));
  const hits=[];
  let tableUncertain=false;
  for (let i=0;i<lines.length;i++) {
    const line=lines[i];
    const label=line.match(/^(?:size|størrelse|str\.?)(?:\s*[:#]?\s+|[:#]\s*)(\S+)$/i);
    if (label && isSize(label[1])) hits.push(sizeAlias(label[1]));
    if (/^(?:(?:EU|UK|US|D|F|E|I)\s+)+(?:EU|UK|US|D|F|E|I)$/i.test(line)) {
      const columns=line.split(/\s+/).length;
      let row=[];
      for(let j=i+1;j<lines.length && j<=i+columns && row.length<columns;++j) {
        const words=lines[j].split(/\s+/);
        if(!words.every(isSize)) break;
        row.push(...words);
      }
      if (row.length===columns && new Set(row.map(sizeAlias)).size===1) hits.push(sizeAlias(row[0]));
      else tableUncertain=true;
    }
  }
  if (brand && !tableUncertain) {
    const b=foldBrand(brand);
    for(let i=0;i<lines.length;++i) {
      const line=lines[i].toUpperCase();
      if(foldBrand(line)===b && isSize(lines[i+1] ?? '')) hits.push(sizeAlias(lines[i+1]));
      const separated=line.match(/^(.*?)\s+(\S+)$/);
      if(separated && foldBrand(separated[1])===b && isSize(separated[2])) hits.push(sizeAlias(separated[2]));
    }
  }
  return !tableUncertain && new Set(hits).size === 1 ? hits[0] : '';
}

export function makeDraft({item,brand,model,size,notes}) {
  const trim=s=>String(s??'').trim();
  const i=trim(item), b=trim(brand), m=trim(model), z=trim(size), n=trim(notes);
  if (!i) return null;
  const full=[b,m,i].filter(Boolean).join(' ');
  return {title:full.slice(0,60).trim(), body:full+(z?'\nStørrelse: '+z:'')+(n?'\n\n'+n:''), query:[full,z].filter(Boolean).join(' ')};
}
