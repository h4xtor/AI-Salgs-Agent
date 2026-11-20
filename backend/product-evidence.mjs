const normalize = (value) => String(value ?? '').normalize('NFKC').trim().toLowerCase();
const specifications = [
  ['Maks. opløsning', ['maximale auflösung', 'maximum resolution'], /^\d{3,5}\s*[x×]\s*\d{3,5}$/i],
  ['Mærkeeffekt', ['nennleistung', 'rated power'], /^\d{1,5}(?:[.,]\d)?\s*(?:w|kw)$/i],
];

export function matchingWebListings(web) {
  const pages = web?.pagesWithMatchingImages;
  if (!Array.isArray(pages)) return new Set();
  return new Set(pages.flatMap((page) => {
    if (!page?.fullMatchingImages?.length || typeof page.url !== 'string') return [];
    const url = URL.parse(page.url);
    if (url?.origin !== 'https://www.ebay.de' || url.username || url.password) return [];
    return /^\/itm\/(?:[^/]+\/)?(\d{9,15})$/.exec(url.pathname)?.slice(1) ?? [];
  }));
}

export function corroboratedSpecs(input, candidates, webMatches) {
  if (!input.model || !input.brand || !['electronics', 'tool'].includes(input.itemType)) return [];
  const evidence = candidates.flatMap(({ listing, detail }) => {
    if (detail?.itemId !== 'v1|' + listing.id + '|0' || !detail?.seller?.username || !Array.isArray(detail.localizedAspects)) return [];
    const aspects = new Map();
    for (const field of detail.localizedAspects) {
      const name = normalize(field?.name);
      const value = normalize(field?.value);
      if (aspects.has(name) && aspects.get(name) !== value) return [];
      aspects.set(name, value);
    }
    const brand = aspects.get('marke') || aspects.get('brand');
    const model = aspects.get('herstellernummer') || aspects.get('mpn') || aspects.get('modell') || aspects.get('model');
    if (brand !== normalize(input.brand) || model !== normalize(input.model)) return [];
    return [{ listing, seller: normalize(detail.seller.username), aspects }];
  });

  return specifications.flatMap(([name, keys, format]) => {
    const entries = evidence.flatMap(({ aspects, seller, listing }) => {
      const values = [...new Set(keys.map((key) => aspects.get(key)).filter(Boolean))];
      return values.length === 1 && format.test(values[0]) ? [{ value: values[0], seller, listing }] : [];
    });
    if (new Set(entries.map((row) => row.value)).size !== 1 ||
        new Set(entries.map((row) => row.seller)).size < 2 ||
        !entries.some((row) => webMatches.has(row.listing.id))) return [];
    return [{ name, value: entries[0].value, sources: entries.map((row) => row.listing.url) }];
  });
}
