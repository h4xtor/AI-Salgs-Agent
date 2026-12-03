const endpoint = 'https://api.tradera.com/v4/pricing/suggestion';
const categoryKey = /^[a-z][a-z0-9-]{0,31}$/;
const acceptedFields = new Set(['category', 'consent', 'brand', 'description', 'size']);
const queryFields = [['brand', 35], ['description', 55], ['size', 12]];
const priceFields = ['low', 'suggested', 'high'];

function normalizeFacts(item, categories) {
  if (!item || Object.getPrototypeOf(item) !== Object.prototype ||
      Object.keys(item).some(key => !acceptedFields.has(key)) || item.consent !== true ||
      typeof item.category !== 'string' || !categories.has(item.category)) return null;
  const parts = [];
  for (const [field, max] of queryFields) {
    if (!Object.hasOwn(item, field) || item[field] === '') continue;
    if (typeof item[field] !== 'string' || item[field].length > max ||
        !/^[\p{L}\p{M}\d ./&'+-]+$/u.test(item[field]) ||
        /(?:^| )\w+\.[a-z]{2,6}(?:\/| |$)/i.test(item[field])) return null;
    const value = item[field].trim().replace(/ +/g, ' ');
    if (value) parts.push(value);
  }
  const query = parts.join(' ');
  // The buyer-approved brand and model/descriptor provide evidence; a size alone is not useful.
  if (!item.brand?.trim() || !item.description?.trim() || query.length < 3 || query.length > 100) return null;
  return { query, categoryId: categories.get(item.category) };
}

function quoteResult(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.currency !== 'SEK') {
    return { state: 'unavailable' };
  }
  if (priceFields.every(key => !Object.hasOwn(data, key))) return { state: 'insufficient' };
  const { low, suggested, high } = data;
  if (![low, suggested, high].every(v => typeof v === 'number' && Number.isFinite(v) && v > 0) ||
      low > suggested || suggested > high) return { state: 'unavailable' };
  return { state: 'ready', quote: { low, suggested, high, currency: 'SEK', source: 'Tradera', basis: 'comparable_sold' } };
}

// Server-side only. Populate verifiedLeafCategories from Tradera's official category tree.
// The enclosing route must authenticate and rate-limit callers before invoking this source.
export function createTraderaTestProvider({
  deployment, enabled, appId, appKey, verifiedLeafCategories, fetcher = fetch
} = {}) {
  const credential = value => typeof value === 'string' && /^[!-~]{1,512}$/.test(value);
  const categories = new Map(verifiedLeafCategories && typeof verifiedLeafCategories === 'object'
    ? Object.entries(verifiedLeafCategories).filter(([key, id]) =>
      categoryKey.test(key) && Number.isSafeInteger(id) && id > 0)
    : []);
  const active = deployment === 'test' && enabled === true &&
    credential(appId) && credential(appKey) && categories.size > 0;

  return async function lookup(item) {
    if (!active) return { state: 'disabled' };
    const request = normalizeFacts(item, categories);
    if (!request) return { state: 'invalid' };
    const url = new URL(endpoint);
    url.searchParams.set('query', request.query);
    url.searchParams.set('categoryId', String(request.categoryId));
    try {
      const response = await fetcher(url, {
        headers: { Accept: 'application/json', 'X-App-Id': appId, 'X-App-Key': appKey },
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6000),
      });
      if (response.status === 429) return { state: 'busy' };
      if (!response.ok) return { state: 'unavailable' };
      return quoteResult(await response.json());
    } catch {
      return { state: 'unavailable' };
    }
  };
}
