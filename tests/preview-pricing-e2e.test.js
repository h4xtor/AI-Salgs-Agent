const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const { chromium } = require('playwright');
const sharp = require('sharp');
const { serveApp } = require('./browser');
const { installAccountFixture, signInFixture } = require('./account-fixture');
const { erapi } = require('./lokal-flow/fixtures');

let browser, server, origin, fixture;
before(async () => {
  const served = await serveApp(); server = served.server; origin = served.url;
  browser = await chromium.launch();
  fixture = {name:'label.jpg',mimeType:'image/jpeg',buffer:await sharp({
    create:{width:840,height:840,channels:3,background:'#27476b'}
  }).jpeg().toBuffer()};
});
after(async () => { await browser?.close(); await new Promise(resolve => server ? server.close(resolve) : resolve()); });

const comps = [15,25,40,55].map((pris,index)=>({
  id:'v1|11111111111'+index+'|0', titel:'Adidas Sweatshirt XL gebraucht', kilde:'eBay DE',
  pris, valuta:'EUR', type:'udbudt', stand:'brugt', match:'similar',
  url:'https://www.ebay.de/itm/11111111111'+index, checkedAt:new Date().toISOString()
}));
async function open(t,{rows=comps,configured=true,soldQuote=null,rpc,offline=false,browserReply=null,nonClothing=false}={}){
  const page=await browser.newPage({viewport:{width:390,height:844},locale:'da-DK'});
  t.after(()=>page.close());
  if(rpc)await page.exposeFunction('__previewPricesRPC',rpc);
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.route('**/v6/latest/DKK',r=>r.fulfill({json:erapi}));
  await page.addInitScript(installAccountFixture);
  await page.addInitScript(({rows,soldQuote,offline,browserReply,nonClothing})=>{
    localStorage.setItem('sr.onboarded','true');
    localStorage.setItem('sr.settings',JSON.stringify({provider:'local',platforms:{ebay:false,dba:true,gul:false,tradera:false}}));
    window.__previewSoldQuote=soldQuote; window.__priceOutage=offline; window.__marketBrowserCalls=[];
    window.__priceFixture=async()=>rows;
    window.__LOCALAI_MOCK={
      status:async()=>({downloaded:true,loaded:true,backend:'cpu'}),
      ocr:async({images})=>({images:images.map(()=>({w:840,h:840,lines:[
        {text:nonClothing?'Brand: Ifö':'Brand: Adidas',conf:.98,box:[50,60,250,42]},{text:nonClothing?'Model: 6860':'Size: XL',conf:.98,box:[50,115,200,40]}
      ]}))}),
      generate:async()=>({text:JSON.stringify(nonClothing?{product:'Ifö toilet 6860',product_da:'Ifö toilet 6860',product_type_da:'toilet',brand:'Ifö',model:'6860',item_type:'toilet',category:'bolig',confidence:.98,missing:[]}:{product:'Adidas sweatshirt XXL',product_da:'sweatshirt adidas',product_type_da:'sweatshirt',brand:'Adidas',item_type:'clothing',category:'clothing',attributes:{size:'XXL'},confidence:.98,missing:[]}),ms:0}),
      fetchPage:async data=>{
        if (!browserReply) throw new Error('Browser fixture unavailable');
        window.__marketBrowserCalls.push(data);
        if (window.__blockMarket || browserReply.blocked) throw Object.assign(new Error('PUBLIC_MARKET_BLOCKED'),{code:'PUBLIC_MARKET_BLOCKED'});
        return {...browserReply,finalUrl:data.url};
      }
    };
  },{rows,soldQuote,offline,browserReply,nonClothing});
  // Set test audience and simulate a preview build with or without a configured server.
  await page.route('**/account.js',async route=>{
    const original=await route.fetch();
    const prefix=`window.__SALGS_ACCOUNT_FIXTURE.preview=true; window.__SALGS_ACCOUNT_FIXTURE.localMode=${!configured};\n`;
    await route.fulfill({response:original,body:prefix+await original.text()});
  });
  await page.goto(origin);
  if(configured)await signInFixture(page);
  await page.setInputFiles('#file-camera',fixture);
  await page.locator('.shot').first().waitFor();
  await page.click('#btn-run');
  if(nonClothing){
    const confirm=page.locator('#btn-confirm');
    await confirm.or(page.locator('#price-input')).waitFor({timeout:8000});
    if(await confirm.isVisible())await confirm.click();
  }
  return page;
}

test('TEST: local Vision/OCR automatically gets traceable listings and three price tiers',async t=>{
  const page=await open(t);
  await page.locator('#price-input').waitFor({timeout:8000});
  assert.equal(await page.locator('.item-name').innerText(),'Adidas sweatshirt – XL');
  const sent=await page.evaluate(()=>window.__accountCalls.filter(c=>c.path.startsWith('/v1/listings/')));
  assert.equal(sent.length,1);
  assert.equal(sent[0].path,'/v1/listings/test-prices');
  assert.equal(sent[0].data.size,'XL');
  assert.match(sent[0].data.query,/Adidas sweatshirt XL/i);
  assert.doesNotMatch(JSON.stringify(sent[0].data),/XXL|data:image|images|consent|notes/i);
  const picks=await page.locator('.seg-price').allTextContents();
  assert.equal(picks.length,3);
  assert.equal(new Set(picks).size,3);
  await page.click('[data-strategy=over]');
  assert.equal(await page.inputValue('#price-input'),picks[2].replace(/\D/g,''));
  await page.locator('summary').filter({hasText:'Se de 4 sammenligninger'}).click();
  assert.equal(await page.locator('.comp a').count(),4);
  assert.match(await page.locator('#app').innerText(),/udbudspriser fra eBay Tyskland/i);
});

test('TEST: duplicates, sandbox, and too few approved matches never fabricate tiers',async t=>{
  const page=await open(t,{rows:[comps[0],comps[0],{...comps[1],sandbox:true}, {...comps[2],url:'https://example.com/not-a-listing'},
    {...comps[3],titel:'Adidas Pullover XL'}, {...comps[2],titel:'Adidas Sweatshirt XXL'}]});
  await page.locator('#price-input').waitFor({timeout:8000});
  assert.equal(await page.locator('.seg-price').count(),0);
  assert.equal(await page.inputValue('#price-input'),'');
  assert.match(await page.locator('#app').innerText(),/for få dokumenterede/i);
});
test('TEST: no configured price backend leaves draft available and explains the blocker',async t=>{
  const page=await open(t,{configured:false});
  await page.locator('#price-input').waitFor({timeout:8000});
  assert.equal(await page.inputValue('#price-input'),'');
  assert.match(await page.locator('#app').innerText(),/TEST-prisserver er ikke tilsluttet/i);
  assert.equal((await page.evaluate(()=>window.__accountCalls)).length,0);
});

test('TEST: Tradera sold range stays separate from eBay asking prices', async t=>{
  const page=await open(t,{rows:comps,soldQuote:{low:125,suggested:190,high:260,currency:'SEK',source:'Tradera',basis:'comparable_sold'}});
  await page.locator('#price-input').waitFor();
  assert.match(await page.locator('#preview-sold-source').innerText(),/Tradera.*125 \/ 190 \/ 260 SEK/);
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.match(await page.locator('#app').innerText(),/Udbudspriser fra eBay Tyskland/);
});

test('TEST: failed provider keeps the draft; retry does not rescan or overwrite a manual price', async t=>{
  const page=await open(t,{offline:true});
  await page.locator('#price-input').waitFor();
  assert.match(await page.locator('#app').innerText(),/priskilde svarede ikke/i);
  await page.fill('#price-input','499');
  await page.evaluate(()=>window.__priceOutage=false);
  await page.click('#btn-test-price-retry');
  await page.locator('.seg-price').first().waitFor();
  assert.equal(await page.inputValue('#price-input'),'499');
  assert.equal((await page.evaluate(()=>window.__accountCalls)).filter(c=>c.path==='/v1/listings/test-prices').length,2);
});
test('TEST: native interface through the real authenticated TEST backend contract', {skip:!process.env.PREVIEW_PRICE_BACKEND_INJECT}, async t=>{
  const {createApp}=await import('../backend/app.mjs');
  const app=createApp({verify:async()=>null,objects:{},store:{},mobile:{
    verify:async token=>/^Bearer mob_/.test(token)?'fixture':null,
    limit:async()=>true
  },assist:{},testPricing:{ebay:async()=>comps}});
  t.after(()=>app.close());
  const rpc=async({data,headers})=>{
    const result=await app.inject({method:'POST',url:'/v1/listings/test-prices',headers,payload:data});
    return {status:result.statusCode,data:result.json()};
  };
  const page=await open(t,{rpc});
  await page.locator('#price-input').waitFor();
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.match(await page.locator('#app').innerText(),/eBay Tyskland/);
  assert.match(await page.locator('#preview-source-status').innerText(),/eBay: data modtaget.*Tradera: ikke tilsluttet/);
});

test('TEST: price refresh replaces or clears an automatic price when evidence changes', async t=>{
  const page=await open(t);
  await page.locator('#price-input').waitFor();
  const original=+(await page.inputValue('#price-input'));
  assert.ok(original>0);
  await page.evaluate(()=>{
    const previous=window.__priceFixture;
    window.__priceFixture=async(...args)=>(await previous(...args)).map(c=>({...c,pris:c.pris*2}));
  });
  await page.click('#btn-test-price-retry');
  await page.waitForFunction(()=>!document.querySelector('#btn-test-price-retry').disabled);
  assert.ok(+(await page.inputValue('#price-input'))>original,'automatically selected price should follow new evidence');
  await page.evaluate(()=>window.__priceFixture=async()=>[]);
  await page.click('#btn-test-price-retry');
  await page.waitForFunction(()=>!document.querySelector('#btn-test-price-retry').disabled);
  assert.equal(await page.inputValue('#price-input'),'','old automatic price must not outlive its evidence');
  assert.equal(await page.locator('.seg-price').count(),0);
});

test('TEST: reviewed size is carried to all marketplace fallback links', async t=>{
  const page=await open(t);
  await page.locator('#price-input').waitFor();
  const links=await page.locator('#local-price-links a').evaluateAll(nodes=>nodes.map(a=>[a.innerText,decodeURIComponent(a.href).replace(/\+/g,' ')]));
  assert.equal(links.length,5);
  for(const [name,url] of links) {
    assert.match(url,/\bAdidas sweatshirt XL\b/i,name);
    assert.doesNotMatch(url,/XXL|data:image/i,name);
  }
});

test('TEST: hoodies do not influence three prices for a regular sweatshirt', async t=>{
  const page=await open(t,{rows:[...comps.slice(0,3),{...comps[3],titel:'Adidas hooded sweatshirt XL'}]});
  await page.locator('#price-input').waitFor();
  assert.equal(await page.locator('.seg-price').count(),0);
  assert.equal(await page.inputValue('#price-input'),'');
  assert.match(await page.locator('#app').innerText(),/for få dokumenterede/i);
});

test('TEST: Google discovery starts only on click and sends reviewed search words, not photos',async t=>{
  const page=await open(t,{configured:false});
  await page.locator('#price-input').waitFor();
  const link=page.locator('#test-google-discovery');
  await link.waitFor({timeout:1800});
  const url=new URL(await link.getAttribute('href'));
  assert.equal(url.origin,'https://www.google.com');
  assert.equal(url.pathname,'/search');
  assert.equal(url.searchParams.get('q'),'Adidas sweatshirt XL');
  assert.match(await link.getAttribute('rel'),/\bnoreferrer\b/);
  assert.deepEqual(await page.evaluate(()=>window.__accountCalls),[]);
  assert.equal(await page.inputValue('#price-input'),'');
  assert.equal(await page.locator('.seg-price').count(),0);
  let requested;
  await page.context().route('https://www.google.com/search?*',async route=>{
    requested=route.request().url();
    await route.fulfill({contentType:'text/html',body:'<p>Google test fixture</p>'});
  });
  assert.equal(requested,undefined);
  const popupPromise=page.waitForEvent('popup');
  await link.click();
  const popup=await popupPromise;
  await popup.waitForURL('https://www.google.com/search?*');
  assert.equal(new URL(requested).searchParams.get('q'),'Adidas sweatshirt XL');
  await popup.close();
});

test('TEST: approved public catalog can produce traceable prices without an API account',async t=>{
  const html=[100,130,165,200].map((p,i)=>`<article><a href="/annonce/adidas-sweatshirt-xl-${1000+i}"><h4>Adidas sweatshirt XL</h4></a><p>${p} kr.</p><span>Brugt</span></article>`).join('');
  const page=await open(t,{configured:false,browserReply:{html,title:'Offentlige søgeresultater'}});
  await page.locator('#price-input').waitFor();
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  assert.equal(calls.length,1);
  assert.equal(calls[0].strictPublicGul,true);
  assert.equal(new URL(calls[0].url).hostname,'www.guloggratis.dk');
  assert.match(decodeURIComponent(calls[0].url),/Adidas sweatshirt XL/);
  assert.doesNotMatch(JSON.stringify(calls),/XXL|data:image/i);
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.match(await page.locator('#app').innerText(),/udbudspriser.*Gul & Gratis/i);
});
test('TEST: a blocked public page stops after one request and keeps the draft',async t=>{
  const page=await open(t,{configured:false,browserReply:{blocked:true}});
  await page.locator('#price-input').waitFor();
  assert.equal((await page.evaluate(()=>window.__marketBrowserCalls)).length,1);
  assert.equal(await page.locator('.seg-price').count(),0);
  assert.match(await page.locator('#app').innerText(),/Gul & Gratis: blokering/i);
  assert.equal(await page.inputValue('#l-title'),'Adidas sweatshirt – XL');
});

const publicCards=(title,prices=[100,130,165,200])=>prices.map((p,i)=>
  `<article><a href="/annonce/vare-${i}"><h4>${title}</h4></a><p>${p} kr.</p><span>Brugt</span></article>`).join('');

test('RESTORE: automatic local price lookup starts for a confirmed non-clothing item without a server',async t=>{
  const html=publicCards('Ifö toilet 6860',[1600,1800,2200,2500])+publicCards('Ifö toiletsæde 6860',[5]);
  const page=await open(t,{configured:false,nonClothing:true,browserReply:{html,title:'Offentlige søgeresultater'}});
  await page.locator('#price-input').waitFor();
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  assert.equal(calls.length,1);
  assert.match(decodeURIComponent(calls[0].url),/6860/);
  assert.equal(calls[0].strictPublicGul,true);
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.doesNotMatch(await page.locator('#app').innerText(),/toiletsæde/);
  assert.equal((await page.evaluate(()=>window.__accountCalls)).length,0);
});

test('RESTORE: the browser lookup still runs automatically when the configured TEST provider fails',async t=>{
  const page=await open(t,{offline:true,browserReply:{html:publicCards('Adidas sweatshirt XL'),title:'Offentlige søgeresultater'}});
  await page.locator('#price-input').waitFor();
  assert.equal((await page.evaluate(()=>window.__marketBrowserCalls)).length,1);
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.match(await page.locator('#app').innerText(),/udbudspriser.*Gul & Gratis/i);
});

test('RESTORE: local refresh and deep search keep a hand-edited price and stop on a challenge',async t=>{
  const page=await open(t,{configured:false,browserReply:{html:publicCards('Adidas sweatshirt XL'),title:'Offentlige søgeresultater'}});
  await page.locator('#price-input').waitFor();
  await page.fill('#price-input','499');
  await page.click('#btn-test-price-retry',{timeout:1500});
  await page.waitForFunction(()=>window.__marketBrowserCalls.length===2);
  assert.equal(await page.inputValue('#price-input'),'499');
  await page.evaluate(()=>window.__blockMarket=true);
  await page.click('#btn-deep-search',{timeout:1500});
  await page.locator('#preview-source-status').getByText(/blokering/).waitFor({timeout:1500});
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  assert.equal(calls.length,3);
  assert.equal(await page.inputValue('#price-input'),'499');
  assert.ok(calls.every(c=>c.strictPublicGul && new URL(c.url).hostname==='www.guloggratis.dk'));
});
