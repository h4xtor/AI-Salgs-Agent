let playwright;
try { playwright=require('../app-source/node_modules/playwright'); }
catch(error) { if(error.code!=='MODULE_NOT_FOUND')throw error;playwright=require('playwright'); }
const {chromium,devices}=playwright;
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch();
 try {
  const origin=process.env.APP_URL || 'http://127.0.0.1:8760/';
  const page=await browser.newPage({...devices['iPhone 13']});
  const external=[]; page.on('request',req=>{if(new URL(req.url()).origin!==new URL(origin).origin)external.push(req.url());});
  await page.goto(origin);
  await page.locator('#item').fill('Sweatshirt'); await page.locator('#brand').fill('Adidas');
  await page.locator('#material').fill('100 % bomuld');
  await page.locator('#draft').click();
  assert.match(await page.locator('#body').inputValue(),/100 % bomuld/);
  await page.locator('#manual-price-input').fill('50\n80\n100\n150');
  await page.locator('#compute-prices').click();
  assert.match(await page.locator('#price-feedback').textContent(),/mindst fem/i);
  await page.locator('#manual-price-input').fill('50\n80\n100\n150\n200');
  await page.locator('#compute-prices').click();
  assert.match(await page.locator('#price-choices').textContent(),/80\s*kr.*100\s*kr.*150\s*kr/s);
  await page.getByText('Normal pris', {exact:false}).last().click();
  assert.match(await page.locator('#price-feedback').textContent(),/100\s*kr/);
  await page.locator('#brand').fill('Lacoste');
  assert.equal(await page.locator('#price-choices').isVisible(),false);
  await page.locator('#draft').click();
  await page.locator('#label').setInputFiles({name:'new-label.png',mimeType:'image/png',buffer:Buffer.from('test')});
  assert.equal(await page.locator('#result').isVisible(),false);
  assert.equal(await page.locator('#price-evidence').isVisible(),false);
  assert.equal(await page.locator('#material').inputValue(),'100 % bomuld');
  assert.deepEqual(external,[]);
  console.log('Pricing UI verified: insufficient data, all three choices, select price, reset, no external traffic');
 } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
