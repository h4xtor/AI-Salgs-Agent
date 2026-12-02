import {supportedItems,parseClass,makeDraft} from './draft.mjs';
import {scanLabel,classify} from './engine.mjs';
const $=id=>document.getElementById(id);
let previewUrl, task=0;
function refreshPhoto() {
  task++;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  const photo=$('photo').files[0];
  $('preview').hidden=!photo;
  $('analyze').disabled=!photo;
  $('status').textContent='';
  $('result').hidden=true;
  $('evidence').hidden=true;
  for (const id of ['item','brand','model','notes','ocr']) $('ocr'===id ? $(id).textContent='' : $(id).value='');
  if (photo) $('preview').src=previewUrl=URL.createObjectURL(photo);
  else $('preview').removeAttribute('src');
}
$('photo').addEventListener('change',refreshPhoto);
$('label').addEventListener('change',()=>{task++; $('status').textContent=''; $('analyze').disabled=!$('photo').files[0]; $('evidence').hidden=true;});
async function jpeg(file,max) {
  const img=new Image(), url=URL.createObjectURL(file);
  try {
    img.src=url; await img.decode();
    const scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return await new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(new Error('encode')),'image/jpeg',.92));
  } finally {URL.revokeObjectURL(url);}
}
$('analyze').addEventListener('click',async()=>{
  const photo=$('photo').files[0], label=$('label').files[0];
  if (!photo) return;
  const id=++task;
  const status=s=>{if(id===task)$('status').textContent=s;};
  $('analyze').disabled=true;
  status('Klargør foto på enheden…');
  const errors=[];
  try {
    try {
      const ocr=await scanLabel(await jpeg(label || photo,1600),status);
      if(id!==task)return;
      $('evidence').hidden=!ocr.trim();$('ocr').textContent=ocr.trim();
      const lines=ocr.split('\n').map((text,index)=>({text,img:0,top:index,left:0}));
      const model=globalThis.Ocr.verify({model:'',searchQuery:'',searchQueryDa:''},{lines});
      if(model.fieldSource.model==='label-only') $('model').value ||= model.model;
      if(model.fieldSource.model==='label-conflict') errors.push('Mærkatet viser flere mulige modelnumre. Vælg selv.');
      const brand=ocr.match(/^\s*(?:brand|mærke|fabrikat|manufacturer)\s*[:=]\s*([^\n]{2,45})$/im)?.[1]?.trim();
      if(brand) $('brand').value ||= brand;
    } catch {errors.push('Tekstgenkendelse kunne ikke køres. Skriv evt. mærkatets oplysninger selv.');}
    try {
      const hint=parseClass(await classify(await jpeg(photo,512),Object.keys(supportedItems),status));
      if(id!==task)return;
      if(hint) $('item').value ||= hint;
      else errors.push('Varetypen var usikker. Skriv den selv.');
    } catch {errors.push('Billedgenkendelse kunne ikke startes på denne enhed. Tjek forbindelsen eller udfyld varetypen selv.');}
    status(errors.length?errors.join(' '):'Analysen er klar. Tjek oplysningerne nedenfor.');
  } finally {if(id===task) $('analyze').disabled=false;}
});
$('draft').addEventListener('click',()=>{
  const draft=makeDraft(Object.fromEntries(['item','brand','model','notes'].map(k=>[k,$(k).value])));
  if(!draft){$('item').setCustomValidity('Indtast en varetype.');$('item').reportValidity();$('item').addEventListener('input',()=> $('item').setCustomValidity(''),{once:true});return;}
  $('title').value=draft.title;$('body').value=draft.body;
  $('dba').href='https://www.dba.dk/recommerce/forsale/search?q='+encodeURIComponent(draft.query);
  $('result').hidden=false;$('copy-status').textContent='';
  $('result').scrollIntoView({block:'start'});
});
$('copy').addEventListener('click',async()=>{
  try {await navigator.clipboard.writeText($('title').value+'\n\n'+$('body').value);$('copy-status').textContent='Annoncen er kopieret.';}
  catch {$('copy-status').textContent='Kopiér titel og beskrivelse manuelt.';}
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
