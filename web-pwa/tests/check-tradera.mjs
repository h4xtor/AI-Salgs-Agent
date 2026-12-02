import test from 'node:test';
import assert from 'node:assert/strict';
import {getTraderaQuote} from '../server/tradera-quote.mjs';

const cfg={appId:'test-id',appKey:'test-key'};
const product={item:'Sweatshirt',brand:'Adidas',size:'XL',notes:'private',image:'blob:private'};
test('no missing registration, invalid product or unapproved category can trigger a request',async()=>{
 const fetchImpl=()=>{throw new Error('must not fetch')};
 assert.equal((await getTraderaQuote(product,55,{fetchImpl,leafCategoryIds:[55]})).state,'disabled');
 assert.equal((await getTraderaQuote(product,55,{...cfg,fetchImpl,leafCategoryIds:[56]})).state,'invalid');
 assert.equal((await getTraderaQuote({...product,item:'https://example.com'},55,{...cfg,fetchImpl,leafCategoryIds:[55]})).state,'invalid');
});
test('sends only reviewed query and allowed leaf category to the documented fixed endpoint',async()=>{
 let seen=false;
 const fetchImpl=async(url,opts)=>{
   seen=true;
   assert.equal(url.origin,'https://api.tradera.com');
   assert.equal(url.pathname,'/v4/pricing/suggestion');
   assert.deepEqual(Object.fromEntries(url.searchParams),{query:'Adidas Sweatshirt XL',categoryId:'55'});
   assert.equal(opts.headers['X-App-Id'],cfg.appId);
   assert.equal(opts.headers['X-App-Key'],cfg.appKey);
   assert.equal(opts.redirect,'error');
   return Response.json({currency:'SEK',low:120,suggested:200,high:350,extra:'discard'});
 };
 const r=await getTraderaQuote(product,55,{...cfg,fetchImpl,leafCategoryIds:[55]});
 assert.equal(seen,true);assert.equal(r.state,'ready');assert.equal(r.tiers.normal,200);assert.equal(r.tiers.extra,undefined);
});
test('does not fabricate or silently retry unavailable prices',async()=>{
 const opts={...cfg,leafCategoryIds:[55]};
 assert.deepEqual(await getTraderaQuote(product,55,{...opts,fetchImpl:async()=>Response.json({currency:'SEK'})}),{state:'insufficient'});
 assert.deepEqual(await getTraderaQuote(product,55,{...opts,fetchImpl:async()=>new Response(null,{status:429})}),{state:'busy'});
 assert.deepEqual(await getTraderaQuote(product,55,{...opts,fetchImpl:async()=>{throw new Error('do not leak errors')}}),{state:'unavailable'});
});
