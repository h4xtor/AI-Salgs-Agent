const load = name => {try{return require('../../app-source/node_modules/'+name);}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;return require(name);}};
const { chromium,devices } = load('playwright');
const assert=require('node:assert/strict');
const sharp=load('sharp');
(async()=>{
 const browser=await chromium.launch(process.env.HTTPS_PROXY ? {proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{});
 const page=await browser.newPage({...devices['iPhone 13'],ignoreHTTPSErrors:true});
 page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text());});
 page.on('requestfailed',q=>console.log('FAILED',q.url(),q.failure()?.errorText));
 if(process.env.LOG_STATUS) page.exposeFunction('testingStatus',s=>console.log('STATUS',s));
 const sends=[];page.on('request',q=>{if(!['GET','HEAD','OPTIONS'].includes(q.method()))sends.push(q.method()+' '+q.url());});
 try {
 await page.goto(process.env.APP_URL || 'http://127.0.0.1:8760/');
 if(process.env.LOG_STATUS) await page.evaluate(()=>new MutationObserver(()=>testingStatus(document.querySelector('#status').textContent)).observe(document.querySelector('#status'),{childList:true,subtree:true}));
 await page.locator('#item').fill('Væghængt toilet');
 await page.locator('#brand').fill('Ifö');
 await page.locator('#draft').click();
 assert.match(await page.locator('#title').inputValue(),/Ifö Væghængt toilet/);
 assert.equal(new URL(await page.locator('#dba').getAttribute('href')).searchParams.get('q'),'Ifö Væghængt toilet');
 await page.evaluate(()=>navigator.serviceWorker.ready);
 console.log('Draft/DBA link/Service worker passed (iPhone layout in Chromium)');
 if(process.env.REAL==='1'){
 const payload=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="250"><rect width="100%" height="100%" fill="white"/><text x="40" y="115" font-family="sans-serif" font-size="66" fill="black">MODEL: ZX-7240</text><text x="40" y="205" font-family="sans-serif" font-size="65" fill="black">FABRIKAT: NORD</text></svg>')).png().toBuffer();
 await page.locator('#photo').setInputFiles(process.env.TEST_ITEM || {name:'label.png',mimeType:'image/png',buffer:payload});
 if(process.env.TEST_ITEM) await page.locator('#label').setInputFiles({name:'label.png',mimeType:'image/png',buffer:payload});
 await page.locator('#analyze').click();
 try {await page.waitForFunction(()=>document.querySelector('#ocr').textContent.includes('ZX-7240')||!document.querySelector('#analyze').disabled,{},{timeout:65000});}catch(e){console.log('OCR status:',await page.locator('#status').textContent());throw e}
 assert.equal(await page.locator('#model').inputValue(),'ZX-7240');
 console.log('Real local OCR recognized exact label.');
 await page.waitForFunction(()=>!document.querySelector('#analyze').disabled,{},{timeout:220000});
 console.log('Vision finish:',await page.locator('#status').textContent(),await page.locator('#item').inputValue());
 if(process.env.TEST_ITEM) assert.match(await page.locator('#item').inputValue(),/toilet$/i);
 }
 assert.deepEqual(sends,[]);
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
