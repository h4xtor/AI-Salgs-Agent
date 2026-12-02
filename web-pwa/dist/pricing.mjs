const validPrice = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
const percentile = (prices,p) => {
  const pos=(prices.length-1)*p, lo=Math.floor(pos), hi=Math.ceil(pos);
  return Math.round(prices[lo]+(prices[hi]-prices[lo])*(pos-lo));
};

export function soldPriceTiers(entries) {
  const seen=new Set(), prices=[];
  for(const entry of entries){
    if(!entry || entry.kind!=='sold' || entry.currency!=='DKK' || !validPrice(entry.amount) ||
      typeof entry.id!=='string' || !entry.id.trim() || seen.has(entry.id))continue;
    seen.add(entry.id); prices.push(entry.amount);
  }
  if(prices.length<5)return null;
  prices.sort((a,b)=>a-b);
  return {quick:percentile(prices,.25),normal:percentile(prices,.5),
    patient:percentile(prices,.75),currency:'DKK',sample:prices.length,source:'Egne bekræftede salg'};
}

export function traderaPriceTiers(data) {
  if(!data || data.currency!=='SEK')return null;
  const {low,suggested,high}=data;
  if(![low,suggested,high].every(validPrice) || low>suggested || suggested>high)return null;
  return {quick:low,normal:suggested,patient:high,currency:'SEK',source:'Tradera · sammenlignelige salg'};
}

export function makeQuoteRequest(details, category) {
  if(!details || typeof details.item!=='string' || !details.item.trim())return null;
  if(typeof category==='string' && !/^[1-9]\d*$/.test(category))return null;
  const categoryId=Number(category);
  if(!Number.isSafeInteger(categoryId) || categoryId<1 || !['number','string'].includes(typeof category))return null;
  const query=['brand','item','model','size'].map(key=>typeof details[key]==='string'?details[key].trim().replace(/\s+/gu,' '):'').filter(Boolean).join(' ');
  return query.length>=3 && query.length<=100 && /^[\p{L}\p{M}\p{N}\s.,+()'’\u002F&-]+$/u.test(query) ? {query,categoryId}:null;
}
