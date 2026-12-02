const assert=require('node:assert/strict');
const loadPlaywright=()=>{
  try {return require('../app-source/node_modules/playwright');}
  catch (err) {
    if(err.code!=='MODULE_NOT_FOUND')throw err;
    return require('playwright');
  }
};
const { chromium,devices } = loadPlaywright();
(async()=>{
  const browser=await chromium.launch();
  try {
    const origin=process.env.APP_URL || 'http://127.0.0.1:8763/';
    const context=await browser.newContext({...devices['iPhone 13']});
    const external=[];
    await context.route('**/*',async route=>{
      const url=route.request().url();
      if (new URL(url).origin===new URL(origin).origin) return route.continue();
      external.push(url);
      return route.fulfill({contentType:'text/html',body:'<p>Handed off</p>'});
    });
    const page=await context.newPage();
    await page.goto(origin);
    assert.match(await page.locator('#welcome + p').textContent(),/adgangskoder/);
    const markets=['dba','vinted','tradera','guloggratis','ebay'];
    for (const id of markets) assert.equal(await page.locator('#'+id).getAttribute('href'),null);
    await page.locator('#item').fill('Træningsjakke');
    await page.locator('#brand').fill('H&M');
    await page.locator('#notes').fill('FOO Private Notes');
    await page.locator('#size').fill('XXL');
    await page.locator('#draft').click();
    assert.equal(await page.locator('#handoff-query').textContent(),'H&M Træningsjakke XXL');
    assert.deepEqual(external,[]);
    for (const id of markets){
      const link=page.locator('#'+id);
      assert.equal(await link.isVisible(),true);
      assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
      assert.doesNotMatch(await link.getAttribute('href'),/FOO|Private|Notes/);
    }
    await page.locator('#size').fill('XL');
    assert.equal(await page.locator('#handoff-links').isVisible(),false);
    assert.equal(await page.locator('#handoff-stale').isVisible(),true);
    for(const id of markets) assert.equal(await page.locator('#'+id).getAttribute('href'),null);
    await page.locator('#draft').click();
    assert.equal(await page.locator('#handoff-query').textContent(),'H&M Træningsjakke XL');
    const beforeClick=await page.locator('#vinted').getAttribute('href');
    assert.deepEqual(external,[]);
    const [pop]=await Promise.all([context.waitForEvent('page'),page.locator('#vinted').click()]);
    await pop.waitForLoadState('domcontentloaded');
    assert.deepEqual(external,[beforeClick]);
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
