/* Approved-source pricing for the Android TEST flavor. No photos, OCR dumps or notes leave the phone. */
(() => {
  const garments = [
    [/\b(?:hoodie|hooded(?: sweatshirt)?|hættetrøje|huvtröja|kapuzen[- ]?(?:pullover|sweatshirt))\b/i, 'hoodie', /\b(?:hoodie|hooded(?: sweatshirt)?|hættetrøje|huvtröja|kapuzen[- ]?(?:pullover|sweatshirt))\b/i],
    [/\b(?:sweatshirt|sweat shirt|sweat[ -]?trøje|collegetröja)\b/i, 'sweatshirt', /\b(?:sweatshirt|sweat shirt)\b/i],
    [/\b(?:træningsjakke|träningsjacka|track jacket|trainingsjacke)\b/i,'trainingsjacke',/\b(?:træningsjakke|track jacket|trainingsjacke)\b/i],
    [/\b(?:t[- ]?shirt)\b/i,'t-shirt',/\bt[- ]?shirt\b/i],
    [/\b(?:jeans)\b/i,'jeans',/\bjeans\b/i],
    [/\b(?:kjole|klänning|kleid|dress)\b/i,'kleid',/\b(?:kjole|kleid|dress)\b/i],
    [/\b(?:jakke|jacka|jacket|jacke)\b/i,'jacke',/\b(?:jakke|jacket|jacke)\b/i]
  ];
  const trust = ['label','user'];
  const field = (x, max) => {
    const s = String(x ?? '').trim().replace(/\s+/gu,' ');
    return s.length && s.length<=max && /^[\p{L}\p{M}\p{N}.,+'’ /&-]+$/u.test(s) ? s : '';
  };
  const cleanSize = (v) => {
    const s = field(v,16).toUpperCase().replace(/^EU\s*/,'').replace(',','.');
    return /^(?:XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|[2-6][0-9](?:\.5)?)$/.test(s) ? s.replace(/^([2-5])XL$/,(_,n)=>'X'.repeat(Number(n))+'L') : '';
  };
  const canon = (s) => String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const contains = (text,word) => (' '+canon(text)+' ').includes(' '+canon(word)+' ');
  const getGarment = (ident) => garments.find(([pattern])=>pattern.test(ident.typeDa||''))
    || garments.find(([pattern])=>pattern.test(ident.product||''));
  function reviewFacts(ident) {
    const sources=ident.fieldSource || {};
    const brand=trust.includes(sources.brand) ? field(ident.maerke,48) : '';
    if (ident.itemType!=='clothing' || !brand || ident.detailConflicts?.length) return null;
    const garment=getGarment(ident), size=trust.includes(sources.size) ? cleanSize(ident.details?.size) : '';
    if (!garment) return null;
    const model=trust.includes(sources.model) ? field(ident.model,32) : '';
    const query=[brand,garment[1],size,model].filter(Boolean).join(' ');
    return query.length<=100 ? {query,brand,product:garment[1],itemType:'clothing',size,...(model?{model}:{})} : null;
  }
  function requestInput(ident) {
    const facts = reviewFacts(ident);
    return facts?.size ? facts : null;
  }
  // A size inferred only by Vision is never sent. Browser prices can use
  // comparable garments without claiming they are the same size.
  function browserInputWithoutSize(ident) {
    const facts = reviewFacts(ident);
    return facts && !facts.size ? {...facts, publicOnly:true, sizeUnconfirmed:true} : null;
  }
  const browserFallback = (input,key) => {
    if (input.itemType !== 'clothing') return '';
    // A translated type or a shorter query changes discovery only. The final
    // comparator still requires the same brand, type, condition and known model/size.
    const localized = {
      sweatshirt: {dba:'sweattrøje',gul:'sweattrøje',tradera:'collegetröja',vinted:'sweattrøje'},
      hoodie: {dba:'hættetrøje',gul:'hættetrøje',tradera:'huvtröja',vinted:'hættetrøje'},
      trainingsjacke: {dba:'træningsjakke',gul:'træningsjakke',tradera:'träningsjacka',vinted:'træningsjakke',ebay:'track jacket'},
      kleid: {dba:'kjole',gul:'kjole',tradera:'klänning',vinted:'kjole',ebay:'dress'},
      jacke: {dba:'jakke',gul:'jakke',tradera:'jacka',vinted:'jakke',ebay:'jacket'},
    }[input.product]?.[key];
    return field([input.brand,localized || input.product,input.model].filter(Boolean).join(' '),100);
  };
  const handoffQuery = ident => reviewFacts(ident)?.query || '';
  function matchesSize(title,size) {
    const explicit = [...String(title).matchAll(/\b(?:XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL)\b/gi)].map(m=>cleanSize(m[0]));
    const tagged = String(title).match(/\b(?:größe|grosse|gr\.?|size|str\.?|eu)\s*[:.]?\s*([2-6][0-9](?:[.,]5)?)\b/i);
    if(tagged)explicit.push(cleanSize(tagged[1]));
    return explicit.includes(size) && explicit.every(x=>x===size);
  }
  function matchesBrowserApparel(c,input) {
    const garment=garments.find(([,key])=>key===input.product);
    return !!garment && (c.brand ? canon(c.brand)===canon(input.brand) : contains(c.titel,input.brand)) &&
      getGarment({typeDa:c.titel})?.[1]===input.product &&
      (input.sizeUnconfirmed || matchesSize(c.titel+(c.size ? ' str. '+c.size : ''),input.size)) &&
      (!input.model || contains(c.titel,input.model));
  }

  function readLegacyBrowserComparables(raw,input,target,now=Date.now()) {
    const seen=new Set(), output=[];
    for (const c of raw.slice(0,100)) {
      if (!c || !['DBA','eBay','Tradera','Vinted'].includes(c.kilde) || c.type!=='udbudt' || c.stand!==target ||
          !Number.isFinite(c.pris) || c.pris<=0 || typeof c.titel!=='string' || c.titel.length>200 ||
          (input.itemType==='clothing' && !matchesBrowserApparel(c,input))) continue;
      let url;
      try { url=new URL(c.url); } catch { continue; }
      if (url.username || url.password) continue;
      const valid = {
        DBA: () => url.origin==='https://www.dba.dk' && /\/item\/[0-9]+\/?$/.test(url.pathname) && c.valuta==='DKK',
        eBay: () => url.origin==='https://www.ebay.com' && /^\/itm\/(?:[^/]+\/)?[0-9]{9,16}\/?$/.test(url.pathname) &&
          ['USD','GBP','EUR','DKK'].includes(c.valuta),
        Tradera: () => url.origin==='https://www.tradera.com' && /^\/item\/[0-9]+\/[0-9]+(?:\/[^/]+)?\/?$/.test(url.pathname) && c.valuta==='SEK',
        Vinted: () => url.origin==='https://www.vinted.dk' && /^\/items\/[0-9]+(?:-[^/]+)?\/?$/.test(url.pathname) && c.valuta==='DKK',
      }[c.kilde]();
      if (!valid) continue;
      const id=c.kilde.toLowerCase()+':'+url.pathname.replace(/\/$/,'');
      if (seen.has(id)) continue;
      seen.add(id);
      output.push({...c,id,url:url.origin+url.pathname,match:input.model?'model':'similar',checkedAt:new Date(now).toISOString()});
    }
    return output;
  }

  function readComparables(raw,input,target,now=Date.now()) {
    const seen=new Set(), out=[];
    const garment=garments.find(([,key])=>key===input.product);
    for(const c of (Array.isArray(raw)?raw:[]).slice(0,100)){
      if(!c||!garment||c.sandbox||c.kilde!=='eBay DE'||c.type!=='udbudt'||c.valuta!=='EUR'||
         c.stand!==target||typeof c.pris!=='number'||!Number.isFinite(c.pris)||c.pris<=0||c.pris>10000||
         typeof c.titel!=='string'||c.titel.length>200||!contains(c.titel,input.brand)||!garment[2].test(c.titel)||getGarment({typeDa:c.titel})?.[1]!==input.product||
         !matchesSize(c.titel,input.size)||(input.model&&!contains(c.titel,input.model)))continue;
      let url;
      try{url=new URL(c.url);}catch{continue;}
      const item=url.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d{9,16})\/?$/)?.[1];
      if(url.origin!=='https://www.ebay.de'||url.username||url.password||!item||seen.has(item))continue;
      const at=Date.parse(c.checkedAt);
      if(!Number.isFinite(at)||at<now-2*86400000||at>now+5*60000)continue;
      seen.add(item);
      out.push({id:'ebay-de:'+item,titel:c.titel.trim(),url:'https://www.ebay.de/itm/'+item,
        kilde:'eBay DE',pris:c.pris,valuta:'EUR',type:'udbudt',stand:target,match:input.model?'model':'similar',
        checkedAt:new Date(at).toISOString()});
    }
    return out;
  }
  function gulOfferLink(value) {
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.origin !== 'https://www.guloggratis.dk' || url.username || url.password) return null;
    const pathname = url.pathname.replace(/\/$/,'');
    // Keep legacy one-segment links. The current public listing format is a
    // UUID followed by a slug; use only the UUID as identity to avoid duplicates.
    const real = pathname.match(/^\/annonce\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:\/[a-z0-9_-]+)?$/i);
    if (!real && !/^\/annonce\/[^/?#]+$/.test(pathname)) return null;
    return { key: real ? '/annonce/'+real[1].toLowerCase() : pathname, href: url.origin+pathname };
  }
  function readGulComparables(raw,input,target,now=Date.now()) {
    const seen=new Set(), out=[];
    const garment=garments.find(([,key])=>key===input.product);
    for(const c of (Array.isArray(raw)?raw:[]).slice(0,100)){
      if(!c||!garment||c.kilde!=='GulogGratis'||c.type!=='udbudt'||c.valuta!=='DKK'||c.stand!==target||
         typeof c.pris!=='number'||!Number.isFinite(c.pris)||c.pris<=0||c.pris>10000||typeof c.titel!=='string'||
         c.titel.length>200||!contains(c.titel,input.brand)||getGarment({typeDa:c.titel})?.[1]!==input.product||
         (!input.sizeUnconfirmed&&!matchesSize(c.titel,input.size))||(input.model&&!contains(c.titel,input.model)))continue;
      const link = gulOfferLink(c.url);
      if (!link || seen.has(link.key)) continue;
      seen.add(link.key);
      out.push({id:'gul:'+link.key,titel:c.titel.trim(),url:link.href,kilde:'Gul & Gratis',pris:c.pris,valuta:'DKK',
        type:'udbudt',stand:target,match:input.model?'model':'similar',checkedAt:new Date(now).toISOString()});
    }
    return out;
  }
  function readGulProductComparables(raw,ident,input,target,now=Date.now()) {
    const market = window.Market;
    const matches = market.makeMatcher({...ident,searchQueryDa:input.query},'da');
    const seen = new Set(), out = [];
    for (const c of (Array.isArray(raw) ? raw : []).slice(0,100)) {
      if (!c || c.kilde !== 'GulogGratis' || c.type !== 'udbudt' || c.valuta !== 'DKK' || c.stand !== target ||
          !Number.isFinite(c.pris) || c.pris <= 0 || typeof c.titel !== 'string' || c.titel.length > 200 ||
          !matches(c.titel) || market.isVehiclePart(ident,c)) continue;
      const link = gulOfferLink(c.url);
      if (!link || seen.has(link.key)) continue;
      seen.add(link.key);
      out.push({id:'gul:'+link.key,titel:c.titel.trim(),url:link.href,kilde:'Gul & Gratis',pris:c.pris,valuta:'DKK',
        type:'udbudt',stand:target,match:input.model?'model':'similar',checkedAt:new Date(now).toISOString()});
    }
    return out;
  }
  function readSoldQuote(q) {
    if(!q||q.currency!=='SEK'||q.source!=='Tradera'||q.basis!=='comparable_sold'||
       ![q.low,q.suggested,q.high].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=100000)||
       q.low>q.suggested||q.suggested>q.high)return null;
    return {low:q.low,suggested:q.suggested,high:q.high,currency:'SEK',source:'Tradera',basis:'comparable_sold'};
  }
  const statusLabels = Object.freeze({disabled:'ikke tilsluttet',unavailable:'svarede ikke',
    blocked:'blokering eller login; stoppet',busy:'prøv senere',insufficient:'for få sammenligninger',not_applicable:'ikke relevant for standen',ready:'data modtaget'});
  function sourceLabels(raw) {
    return Object.entries({dba:'DBA',ebay:'eBay',tradera:'Tradera',vinted:'Vinted',gul:'Gul & Gratis'}).flatMap(([key,name]) =>
      Object.hasOwn(statusLabels,raw?.[key]) ? [{ name, state: statusLabels[raw[key]] }] : []);
  }
  window.PreviewPricing=Object.freeze({requestInput,browserInputWithoutSize,browserFallback,handoffQuery,readComparables,readGulComparables,readGulProductComparables,readLegacyBrowserComparables,readSoldQuote,sourceLabels});
})();
