const field = value => String(value ?? '').replace(/\s+/gu,' ').trim().slice(0,100);
// Replace stranded UTF-16 halves (e.g. after truncating pasted input), without
// requiring String.prototype.toWellFormed on older iPhone Safari.
const wellFormed = value => value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g,pair=>pair.length===2?pair:'\uFFFD');
const search = (base, key, encoded) => base + '?' + key + '=' + encoded;

// This module constructs fixed-origin addresses only. It never makes a network request.
export function makeHandoff({item, brand, model, size} = {}) {
  const name = field(item);
  if (!name) return null;
  const query = wellFormed([brand, model, name, size].map(field).filter(Boolean).join(' '));
  const encoded = encodeURIComponent(query);
  return {query, urls:{
    dba: search('https://www.dba.dk/recommerce/forsale/search','q',encoded),
    vinted: search('https://www.vinted.dk/catalog','search_text',encoded),
    tradera: search('https://www.tradera.com/da/search','q',encoded),
    guloggratis: 'https://www.guloggratis.dk/kategori/q-' + encoded,
    ebay: search('https://www.ebay.com/sch/i.html','_nkw',encoded)
  }};
}
