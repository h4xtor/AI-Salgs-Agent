import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.mjs';
import { createTraderaTestProvider } from '../tradera-test-provider.mjs';

const request = { brand:'Adidas',product:'sweatshirt',size:'XL',itemType:'clothing',
  condition:'brugt',query:'Adidas sweatshirt XL' };
function setup(t, providers, {limited=false}={}) {
  const limits=[];
  const mobile={
    verify:async h=>h==='Bearer test-fixture'?'test-user':null,
    limit:async(actor,operation,max)=>{ limits.push({actor,operation,max}); return !limited; }
  };
  const app=createApp({verify:async()=>null,objects:{},store:{},mobile,assist:{},testPricing:providers});
  t.after(()=>app.close());
  const call=(payload=request,authorization='Bearer test-fixture')=>app.inject({
    method:'POST',url:'/v1/listings/test-prices',headers:{authorization},payload
  });
  return {call,limits};
}

test('disabled deployment has no route; configured route requires a mobile session and rejects photos, data urls and arbitrary terms',async t=>{
  let got=0;
  let c=setup(t,undefined);
  assert.equal((await c.call()).statusCode,404);
  c=setup(t,{ebay:async()=>{got++;return []}});
  assert.equal((await c.call(request,'Bearer nope')).statusCode,401);
  assert.equal((await c.call({...request,image:'data:image/jpeg;base64,abc'})).statusCode,400);
  assert.equal((await c.call({...request,query:'user private note'})).statusCode,400);
  assert.equal(got,0);
});

test('one quote can include official tracked asking listings and a separately attributed sold range',async t=>{
  let hit=0;
  const tradera=createTraderaTestProvider({deployment:'test',enabled:true,appId:'fake-id',appKey:'fake-key',
    verifiedLeafCategories:{sweatshirt:123},fetcher:async(url,options)=>{
      hit++;
      assert.equal(url.origin,'https://api.tradera.com');
      assert.equal(url.searchParams.get('query'),'Adidas sweatshirt XL');
      assert.equal(options.redirect,'error');
      return Response.json({low:125,suggested:190,high:260,currency:'SEK'});
    }});
  const real={id:'listing-1',price:10},sandbox={id:'fixture',sandbox:true,price:200};
  const {call,limits}=setup(t,{ebay:async payload=>{assert.deepEqual(payload,request);return [real,sandbox];},tradera});
  const res=await call();
  assert.equal(res.statusCode,200);
  assert.deepEqual(res.json(),{comps:[real],soldQuote:{low:125,suggested:190,high:260,currency:'SEK',source:'Tradera',basis:'comparable_sold'},sources:{ebay:'ready',tradera:'ready'}});
  assert.equal(hit,1);
  assert.deepEqual(limits.map(x=>x.max),[40,8,450]);
  assert.match(res.headers['cache-control'],/no-store/);
});

test('disabled, provider outage and local quota fail without prices',async t=>{
  assert.equal((await setup(t,{}).call()).json().error,'test_price_not_configured');
  assert.equal((await setup(t,{tradera:async()=>({state:'unavailable'})}).call()).statusCode,503);
  assert.equal((await setup(t,{ebay:async()=>[]},{limited:true}).call()).statusCode,429);
});

test('official eBay Browse request maps fixed price XL listings and uses the reviewed query', async t=>{
  const {createListingProviders}=await import('../listing-providers.mjs');
  const seen=[];
  const official=createListingProviders({ebayId:'fixture',ebaySecret:'fixture',ebayEnvironment:'approved-production',
    fetcher:async(url,options)=>{
      const u=new URL(url);seen.push(u);
      assert.equal(u.origin,'https://api.ebay.com');
      if(u.pathname.endsWith('/oauth2/token'))return Response.json({access_token:'fixture-token',expires_in:3600});
      assert.equal(u.pathname,'/buy/browse/v1/item_summary/search');
      assert.equal(u.searchParams.get('q'),'Adidas sweatshirt XL');
      assert.match(u.searchParams.get('filter'),/FIXED_PRICE/);
      assert.equal(options.headers['x-ebay-c-marketplace-id'],'EBAY_DE');
      assert.equal(options.redirect,'error');
      const items=[15,25,40,55].map((p,i)=>({
        itemId:'v1|11111111111'+i+'|0', title:'Adidas Sweatshirt XL gebraucht', price:{value:String(p),currency:'EUR'},
        itemWebUrl:'https://www.ebay.de/itm/11111111111'+i,conditionId:'3000',buyingOptions:['FIXED_PRICE']
      }));
      return Response.json({total:items.length,itemSummaries:items});
    }});
  const response=await setup(t,{ebay:input=>official.search(input,{testText:true})}).call();
  assert.equal(response.statusCode,200);
  assert.equal(seen.length,2);
  assert.equal(response.json().comps.length,4);
  assert.ok(response.json().comps.every(c=>c.type==='udbudt'&&c.kilde==='eBay DE'&&!c.sandbox));
});

test('TEST never calls eBay sandbox or image lookup as an automatic quote source',async()=>{
  const {createListingProviders}=await import('../listing-providers.mjs');
  const fetcher=()=>assert.fail('provider request not allowed');
  const sandbox=createListingProviders({ebayEnvironment:'sandbox',ebayId:'fixture',ebaySecret:'fixture',fetcher});
  await assert.rejects(sandbox.search(request,{testText:true}),/approved text access/);
  const approved=createListingProviders({ebayEnvironment:'approved-production',ebayId:'fixture',ebaySecret:'fixture',fetcher});
  await assert.rejects(approved.search(request,{testText:true,image:Buffer.from('fixture')}),/approved text access/);
});

test('reports which provider was unavailable and keeps valid results from the other source',async t=>{
  const c=setup(t,{ebay:async()=>{throw new Error('private upstream details')},tradera:async()=>({
    state:'ready',quote:{low:125,suggested:190,high:260,currency:'SEK',source:'Tradera',basis:'comparable_sold'}
  })});
  const result=await c.call();
  assert.equal(result.statusCode,200);
  assert.deepEqual(result.json().sources,{ebay:'unavailable',tradera:'ready'});
  assert.equal(result.json().soldQuote.suggested,190);
  assert.doesNotMatch(result.body,/private upstream/);
});
