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
async function open(t,{rows=comps,configured=true,soldQuote=null,rpc,offline=false,browserReply=null,nonClothing=false,browserMarkets=[],unconfirmedSize=false,condition=''}={}){
  const page=await browser.newPage({viewport:{width:390,height:844},locale:'da-DK'});
  t.after(()=>page.close());
  if(rpc)await page.exposeFunction('__previewPricesRPC',rpc);
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.route('**/v6/latest/DKK',r=>r.fulfill({json:erapi}));
  await page.addInitScript(installAccountFixture);
  await page.addInitScript(({rows,soldQuote,offline,browserReply,nonClothing,unconfirmedSize})=>{
    localStorage.setItem('sr.onboarded','true');
    localStorage.setItem('sr.settings',JSON.stringify({provider:'local',platforms:{ebay:false,dba:true,gul:false,tradera:false}}));
    window.__previewSoldQuote=soldQuote; window.__priceOutage=offline; window.__marketBrowserCalls=[];
    window.__priceFixture=async()=>rows;
    window.__LOCALAI_MOCK={
      status:async()=>({downloaded:true,loaded:true,backend:'cpu'}),
      ocr:async({images})=>({images:images.map(()=>({w:840,h:840,lines:[
        {text:nonClothing?'Brand: Ifö':'Brand: Adidas',conf:.98,box:[50,60,250,42]},...(!unconfirmedSize ? [{text:nonClothing?'Model: 6860':'Size: XL',conf:.98,box:[50,115,200,40]}] : [])
      ]}))}),
      generate:async()=>({text:JSON.stringify(nonClothing?{product:'Ifö toilet 6860',product_da:'Ifö toilet 6860',product_type_da:'toilet',brand:'Ifö',model:'6860',item_type:'toilet',category:'bolig',confidence:.98,missing:[]}:{product:'Adidas sweatshirt XXL',product_da:'sweatshirt adidas',product_type_da:'sweatshirt',brand:'Adidas',item_type:'clothing',category:'clothing',attributes:{size:unconfirmedSize?'XL':'XXL'},confidence:.98,missing:[]}),ms:0}),
      fetchPage:async data=>{
        if (!browserReply) throw new Error('Browser fixture unavailable');
        window.__marketBrowserCalls.push(data);
        const url = new URL(data.url);
        const query = url.searchParams.get('q') || url.searchParams.get('search_text') || url.searchParams.get('_nkw') || decodeURIComponent(url.pathname.split('/q-')[1] || '');
        const reply = browserReply.byQuery?.[url.host]?.[query] || (browserReply.byHost ? browserReply.byHost[url.host] : browserReply);
        if (!reply) throw new Error('No fixture for host');
        if (window.__blockMarket || reply.blocked) throw Object.assign(new Error('PUBLIC_MARKET_BLOCKED'),{code:'PUBLIC_MARKET_BLOCKED'});
        return {...reply,finalUrl:data.url};
      }
    };
  },{rows,soldQuote,offline,browserReply,nonClothing,unconfirmedSize});
  // Set test audience and simulate a preview build with or without a configured server.
  await page.route('**/account.js',async route=>{
    const original=await route.fetch();
    const prefix=`window.__SALGS_ACCOUNT_FIXTURE.preview=true; window.__SALGS_ACCOUNT_FIXTURE.localMode=${!configured}; window.__SALGS_ACCOUNT_FIXTURE.previewBrowserMarkets=${JSON.stringify(browserMarkets)};\n`;
    await route.fulfill({response:original,body:prefix+await original.text()});
  });
  await page.goto(origin);
  if(configured)await signInFixture(page);
  await page.setInputFiles('#file-camera',fixture);
  await page.locator('.shot').first().waitFor();
  if(condition) await page.selectOption('#f-stand',condition);
  await page.click('#btn-run');
  if(nonClothing||unconfirmedSize){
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

const browserMarketHtml={
  'www.dba.dk':{html:[165,185,225,250].map((p,i)=>
    `<article><a href="/recommerce/forsale/item/${1000+i}"><h2>Adidas sweatshirt XL</h2></a><span>${p} kr</span></article>`).join('')},
  'www.ebay.com':{html:[15,20,30,40].map((p,i)=>
    `<li class="s-item"><a href="/itm/${1111111100+i}"></a><span class="s-item__title">Adidas sweatshirt XL</span><span class="s-item__price">$${p}.00</span><span class="SECONDARY_INFO">Pre-owned</span></li>`).join('')},
  'www.guloggratis.dk':{html:''}
};
test('BROWSER RESTORE: approved DBA and eBay browser sources power automatic prices without a server',async t=>{
  const page=await open(t,{configured:false,browserMarkets:['dba','ebay'],browserReply:{byHost:browserMarketHtml}});
  await page.locator('#price-input').waitFor();
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  assert.deepEqual(calls.map(c=>new URL(c.url).host).sort(),['www.dba.dk','www.ebay.com','www.guloggratis.dk']);
  assert.equal((await page.evaluate(()=>window.__accountCalls)).length,0);
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.match(await page.locator('#preview-source-status').innerText(),/DBA: data modtaget/);
  assert.match(await page.locator('#preview-source-status').innerText(),/eBay: data modtaget/);
  for(const c of calls.filter(c=>!c.strictPublicGul)) assert.ok(['dba','ebay'].includes(c.strictPublicMarket));
});
test('BROWSER RESTORE: blocked DBA does not stop eBay or retry the challenge',async t=>{
  const page=await open(t,{configured:false,browserMarkets:['dba','ebay'],browserReply:{byHost:{...browserMarketHtml,'www.dba.dk':{blocked:true}}}});
  await page.locator('#price-input').waitFor();
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  assert.equal(calls.filter(c=>new URL(c.url).hostname==='www.dba.dk').length,1);
  assert.equal(calls.filter(c=>new URL(c.url).hostname==='www.ebay.com').length,1);
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.match(await page.locator('#preview-source-status').innerText(),/DBA: blokering/);
});
test('BROWSER RESTORE: the ordinary TEST build does not query unapproved browser sources',async t=>{
  const page=await open(t,{configured:false,browserReply:{byHost:browserMarketHtml}});
  await page.locator('#price-input').waitFor();
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  assert.deepEqual(calls.map(c=>new URL(c.url).host),['www.guloggratis.dk']);
});

test('BROWSER RESTORE: approved Tradera and Vinted collect fixed asking prices, not bids or buyer fees',async t=>{
  const catalog={
    'www.tradera.com':{html:[150,180,210,270].map((p,i)=>
      `<article><a href="/item/100000/${34567000+i}/adidas"><h3>Adidas sweatshirt XL</h3></a><p>Mycket gott skick</p><p>Köp nu ${p} kr</p></article>`).join('')+
      '<article><a href="/item/100000/90000001/adidas"><h3>Adidas sweatshirt XL</h3></a><p>Mycket gott skick</p><p>Ledande bud 5 kr</p></article>'},
    'www.vinted.dk':{html:[130,170,215,265].map((p,i)=>
      `<article><a href="/items/${7833183500+i}-adidas"><h3>Adidas sweatshirt XL</h3></a><p>Meget god</p><p data-testid="item-price">${p} kr</p><p>${p+17} kr inkl. køberbeskyttelse</p></article>`).join('')},
    'www.guloggratis.dk':{html:''},
  };
  const page=await open(t,{configured:false,browserMarkets:['tradera','vinted'],browserReply:{byHost:catalog}});
  await page.locator('#price-input').waitFor();
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  assert.deepEqual(calls.map(c=>new URL(c.url).host).sort(),['www.guloggratis.dk','www.tradera.com','www.vinted.dk']);
  assert.equal((await page.evaluate(()=>window.__accountCalls)).length,0);
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.match(await page.locator('#preview-source-status').innerText(),/Tradera: data modtaget/);
  assert.match(await page.locator('#preview-source-status').innerText(),/Vinted: data modtaget/);
  await page.locator('summary').filter({hasText:'Se de 8 sammenligninger'}).click();
  assert.equal(await page.locator('.comp a').count(),8);
  assert.ok(!(await page.locator('.comp a').evaluateAll(nodes=>nodes.map(a=>a.href))).some(url=>url.includes('90000001')));
  const rows=await page.locator('.comp').allTextContents();
  assert.ok(rows.every(row=>!row.includes('147 kr')));
});

test('S24 regression: unconfirmed size still searches all five approved browser sources, with documented provisional pricing',async t=>{
  const catalog={
    ...browserMarketHtml,
    'www.ebay.com':{html:browserMarketHtml['www.ebay.com'].html.replaceAll('Adidas sweatshirt XL','Adidas hooded sweatshirt XL')},
    'www.tradera.com':{html:''},
    'www.vinted.dk':{html:''},
  };
  const page=await open(t,{configured:true,unconfirmedSize:true,browserMarkets:['dba','ebay','tradera','vinted'],browserReply:{byHost:catalog}});
  await page.locator('#price-input').waitFor();
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  assert.deepEqual([...new Set(calls.map(c=>new URL(c.url).host))].sort(),['www.dba.dk','www.ebay.com','www.guloggratis.dk','www.tradera.com','www.vinted.dk']);
  for (const c of calls) {
    assert.match(decodeURIComponent(c.url).replace(/\+/g,' '),/Adidas (?:sweatshirt|sweattrøje|collegetröja)/i);
    assert.doesNotMatch(decodeURIComponent(c.url),/XL|notes|data:image/i);
  }
  assert.equal((await page.evaluate(()=>window.__accountCalls)).filter(c=>c.path==='/v1/listings/test-prices').length,0);
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.ok(Number(await page.inputValue('#price-input'))>0);
  assert.match(await page.locator('#app').innerText(),/størrelse er ikke bekræftet/i);
  assert.equal(await page.inputValue('#l-title'),'Adidas sweatshirt');
  await page.locator('summary').filter({hasText:'Se de 4 sammenligninger'}).click();
  assert.ok((await page.locator('.comp a').evaluateAll(nodes=>nodes.map(a=>a.href))).every(x=>x.startsWith('https://www.dba.dk/')));
});

test('S24: Som ny still gets used asking prices, all five source statuses, and a Vinted draft handoff',async t=>{
  const page=await open(t,{
    configured:false,unconfirmedSize:true,condition:'Som ny',browserMarkets:['dba','ebay','tradera','vinted'],
    browserReply:{byHost:{...browserMarketHtml,'www.ebay.com':{blocked:true},'www.tradera.com':{html:''},'www.vinted.dk':{html:''}}}
  });
  await page.locator('#price-input').waitFor();
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  assert.deepEqual([...new Set(calls.map(c=>new URL(c.url).host))].sort(),['www.dba.dk','www.ebay.com','www.guloggratis.dk','www.tradera.com','www.vinted.dk']);
  assert.ok(Number(await page.inputValue('#price-input'))>0,'Som ny should not require factory-new comparisons');
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.match(await page.locator('#preview-source-status').innerText(),/eBay: blokering/);
  assert.match(await page.locator('#preview-source-status').innerText(),/Gul & Gratis: for få sammenligninger/);
  assert.match(await page.locator('#app').innerText(),/Som ny.*brugtmarkedet/);
  assert.equal(await page.locator('#btn-vinted-handoff').getAttribute('href'),'https://www.vinted.dk/items/new');
  assert.match(await page.locator('#vinted-export-text').inputValue(),/Adidas sweatshirt.*Som ny/s);
});

test('S24: with several markets but insufficient evidence, the result never blames only Gul & Gratis',async t=>{
  const page=await open(t,{configured:false,browserMarkets:['dba','ebay','tradera','vinted'],
    browserReply:{byHost:{'www.guloggratis.dk':{html:''},'www.dba.dk':{html:''},'www.ebay.com':{blocked:true},'www.tradera.com':{html:''},'www.vinted.dk':{html:''}}}});
  await page.locator('#price-input').waitFor();
  assert.equal(await page.locator('.seg-price').count(),0);
  assert.match(await page.locator('.notice.warn').first().innerText(),/på tværs af markedspladserne/);
  assert.doesNotMatch(await page.locator('.notice.warn').first().innerText(),/fra Gul & Gratis/);
});

test('S24 coverage: a full DBA result does not stop careful search of other markets',async t=>{
  const catalog={
    ...browserMarketHtml,
    'www.ebay.com':{blocked:true},
    'www.tradera.com':{html:''},
    'www.vinted.dk':{html:''},
  };
  const page=await open(t,{configured:false,unconfirmedSize:true,browserMarkets:['dba','ebay','tradera','vinted'],
    browserReply:{byHost:catalog,byQuery:{
      'www.tradera.com':{'Adidas collegetröja':{html:'<article><a href="/item/100000/90000001/adidas"><h3>Adidas collegetröja XL</h3></a><p>Mycket gott skick</p><p>Köp nu 280 kr</p></article>'}},
      'www.vinted.dk':{'Adidas sweattrøje':{html:'<article><a href="/items/7833183500-adidas"><h3>Adidas sweattrøje XL</h3></a><p>Meget god</p><p data-testid="item-price">220 kr</p></article>'}},
      'www.guloggratis.dk':{'Adidas sweattrøje':{html:publicCards('Adidas sweattrøje XL')}},
    }}
  });
  await page.locator('#price-input').waitFor();
  const calls=await page.evaluate(()=>window.__marketBrowserCalls);
  const count=host=>calls.filter(c=>new URL(c.url).host===host).length;
  assert.equal(count('www.ebay.com'),1,'no retry after an access challenge');
  assert.equal(count('www.dba.dk'),1,'no unnecessary repeat with four matches');
  assert.equal(count('www.tradera.com'),2,'second safe Swedish query finds a relevant offer');
  assert.equal(count('www.vinted.dk'),2);
  assert.equal(count('www.guloggratis.dk'),2);
  const basis = await page.locator('#preview-price-basis').innerText({timeout:1500});
  assert.match(basis,/DBA: 4/);
  assert.match(basis,/Tradera: 1/);
  assert.match(basis,/Vinted: 1/);
  assert.match(basis,/Gul & Gratis: 4/);
  assert.doesNotMatch(basis,/eBay/);
  assert.equal(await page.locator('.seg-price').count(),3);
});

test('S24: current Vinted grid cards use the seller price and structured size, never buyer protection',async t=>{
  const cards=[155,188,220,260].map((p,i)=>{
    const id=8511419914+i, prefix='product-item-id-'+id;
    return `<div data-testid="grid-item"><div data-testid="${prefix}">
      <a href="/items/${id}-sweatshirt?referrer=catalog" data-testid="${prefix}--overlay-link" aria-labelledby="name-${id}">
        <span id="name-${id}" hidden>Adidas sweattrøje, varemærke: adidas, artiklens stand: Meget god, størrelse: XL / 42 / 14, ${p}.00 kr, ${p+9}.00 kr</span>
      </a><p data-testid="${prefix}--description-title">adidas</p>
      <p data-testid="${prefix}--description-subtitle">XL / 42 / 14 · Meget god</p>
      <span data-testid="${prefix}--price-text">${p},00 kr.</span><button>${p+9},00 kr. inkl. køberbeskyttelse</button>
    </div></div>`;
  }).join('');
  const page=await open(t,{configured:false,browserMarkets:['dba','ebay','tradera','vinted'],
    browserReply:{byHost:{'www.guloggratis.dk':{html:''},'www.dba.dk':{html:''},'www.ebay.com':{blocked:true},
      'www.tradera.com':{html:''},'www.vinted.dk':{html:''}},byQuery:{'www.vinted.dk':{'Adidas sweattrøje':{html:cards}}}}});
  await page.locator('#price-input').waitFor();
  assert.match(await page.locator('#preview-price-basis').innerText({timeout:1500}),/Vinted: 4/);
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.deepEqual((await page.locator('.comp-price').allTextContents()).sort(),['155 DKK','188 DKK','220 DKK','260 DKK']);
});

test('Gul & Gratis: real UUID + slug and listed condition reach TEST prices, with one count per UUID',async t=>{
  const cards=[100,130,165,200].map((p,i)=>
    `<article><a href="/annonce/83c85185-3835-4223-93e1-c9cac5f9000${i}/adidas-sweatshirt-xl"><h4>Adidas sweatshirt XL</h4></a><p>${p} kr.</p><span>God, men brugt</span></article>`
  ).join('')+`<article><a href="/annonce/83c85185-3835-4223-93e1-c9cac5f90000/opdateret-titel"><h4>Adidas sweatshirt XL</h4></a><p>120 kr.</p><span>Næsten som ny</span></article>
    <article><a href="https://invalid.example/annonce/83c85185-3835-4223-93e1-c9cac5f90001/adidas-sweatshirt-xl"><h4>Adidas sweatshirt XL</h4></a><p>5 kr.</p><span>God, men brugt</span></article>
    <article><a href="/annonce/83c85185-3835-4223-93e1-c9cac5f90005/adidas-sweatshirt-xl"><h4>Adidas sweatshirt XL</h4></a><p>Fragt 25 kr.</p><span>God, men brugt</span></article>
    <article><a href="/annonce/83c85185-3835-4223-93e1-c9cac5f90006/adidas-sweatshirt-xl"><h4>Adidas sweatshirt XL</h4></a><p>30 kr.</p></article>`;
  const page=await open(t,{configured:false,browserReply:{html:cards}});
  await page.locator('#price-input').waitFor();
  assert.equal(await page.locator('.seg-price').count(),3);
  assert.match(await page.locator('#preview-price-basis').innerText({timeout:1500}),/Gul & Gratis: 4/);
  const links=await page.locator('.comp a').evaluateAll(nodes=>nodes.map(a=>a.href));
  assert.equal(links.length,4);
  assert.ok(links.every(url=>url.startsWith('https://www.guloggratis.dk/annonce/')&&url.endsWith('adidas-sweatshirt-xl')));
});


test('TEST: Facebook handoff keeps the Danish draft and current price local until the user opens a fixed link',async t=>{
  const page=await open(t,{configured:false});
  await page.locator('#price-input').waitFor();
  const facebook=page.locator('#facebook-export-text');
  assert.match(await facebook.inputValue({timeout:3000}),/Adidas sweatshirt/);
  assert.doesNotMatch(await facebook.inputValue(),/Pris:/,'never copy a missing price as zero');
  await page.fill('#price-input','499');
  await page.locator('#facebook-export').getByRole('heading').click();
  assert.match(await facebook.inputValue(),/Pris: 499 kr[.]/);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__fbCopy=text;}}}));
  await page.click('#btn-facebook-copy');
  assert.equal(await page.evaluate(()=>window.__fbCopy),await facebook.inputValue());
  assert.equal((await page.evaluate(()=>window.__marketBrowserCalls)).length,0);
  assert.equal((await page.evaluate(()=>window.__accountCalls)).length,0);
  const target='https://www.facebook.com/marketplace/create/item';
  assert.equal(await page.locator('#btn-facebook-handoff').getAttribute('href'),target);
  await page.context().route(target,route=>route.fulfill({body:'Facebook navigation fixture'}));
  const [popup]=await Promise.all([page.waitForEvent('popup'),page.click('#btn-facebook-handoff')]);
  await popup.waitForURL(target);
});
