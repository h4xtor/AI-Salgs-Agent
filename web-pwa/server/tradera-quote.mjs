import {makeQuoteRequest,traderaPriceTiers} from '../dist/pricing.mjs';

// Server code only. Call it from an authenticated, rate-limited pilot endpoint, after
// explicit user opt-in. Never bundle credentials or this adapter into a client.
export async function getTraderaQuote(product, category, {
  appId, appKey, leafCategoryIds=[], fetchImpl=fetch
}={}) {
  if(typeof appId!=='string' || typeof appKey!=='string' || !appId.trim() || !appKey.trim())return {state:'disabled'};
  const request=makeQuoteRequest(product,category);
  if(!request || !leafCategoryIds.includes(request.categoryId))return {state:'invalid'};
  const url=new URL('https://api.tradera.com/v4/pricing/suggestion');
  url.searchParams.set('query',request.query);
  url.searchParams.set('categoryId',request.categoryId);
  try {
    const response=await fetchImpl(url,{headers:{
      'X-App-Id':appId,'X-App-Key':appKey,Accept:'application/json'
    }, redirect:'error', signal:AbortSignal.timeout(6000),cache:'no-store'});
    if(response.status===429)return {state:'busy'};
    if(!response.ok)return {state:'unavailable'};
    const tiers=traderaPriceTiers(await response.json());
    return tiers ? {state:'ready',tiers} : {state:'insufficient'};
  } catch {
    return {state:'unavailable'};
  }
}
