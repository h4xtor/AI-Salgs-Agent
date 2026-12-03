const assert=require('node:assert/strict');
const {chromium,webkit,devices}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fixture={name:'sample.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWMoW7cbK2IYWhIAuTp3wVjPbAgAAAAASUVORK5CYII=','base64')};
(async()=>{
 const webkitTest=process.env.TEST_ENGINE==='webkit';
 const browser=await (webkitTest?webkit:chromium).launch();
 try {
  const page=await browser.newPage(webkitTest?devices['iPhone 13']:undefined);
  await page.route('**/engine.mjs',r=>r.fulfill({contentType:'text/javascript',body:`
   window.engineRuns=0; window.visionRuns=0;
   export async function scanLabel(blob) {
     const index=++window.engineRuns;
     if(index===1)await new Promise(resolve=>window.releaseOld=resolve);
     return {text:index===1?'BRAND: Old':'BRAND: New',sizeHint:''}
   }
   export async function classify(){window.visionRuns++;return 'a sweatshirt';}
   export async function rankedViews(){return [];}
  `}));
  await page.goto(process.env.APP_URL||'http://127.0.0.1:8760/');
  await page.locator('#photo').setInputFiles(fixture);
  await page.locator('#analyze').click();
  await page.waitForFunction(()=>window.releaseOld);
  await page.locator('#label').setInputFiles(fixture);
  const remainedDisabled=await page.locator('#analyze').isDisabled();
  await page.evaluate(()=>window.releaseOld());
  assert.equal(remainedDisabled,true,'a replacement label must not start a parallel OCR/vision worker');
  await page.locator('#analyze').click();
  await page.waitForFunction(()=>!document.querySelector('#analyze').disabled);
  assert.equal(await page.locator('#brand').inputValue(),'New');
  assert.equal(await page.evaluate(()=>window.visionRuns),1,'stale run cannot proceed to vision');
  await page.locator('#draft').click();
  assert.match(await page.locator('#title').inputValue(),/New/);
  console.log((webkitTest?'WebKit':'Chromium')+': replaced label waits, stale scan does not run vision or populate draft');
 } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
