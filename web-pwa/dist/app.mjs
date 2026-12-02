import {parseClass,readBrand,readApparelSize,makeDraft} from './draft.mjs';
import {scanLabel,classify,rankedViews} from './engine.mjs';
import {makeHandoff} from './marketplace-handoff.mjs';
import {useVisualEvidence} from './vision-evidence.mjs';
const $=id=>document.getElementById(id);
let previewUrl, task=0;
const searchFields=['item','brand','model','size'];
const markets=['dba','vinted','tradera','guloggratis','ebay'];
function clearHandoff() {
  $('handoff-query').textContent='';
  $('handoff-stale').hidden=$('result').hidden;
  $('handoff-links').hidden=true;
  for (const id of markets) $(id).removeAttribute('href');
}
for (const id of searchFields) $(id).addEventListener('input',clearHandoff);

function refreshPhoto() {
  task++;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  const photo=$('photo').files[0];
  $('preview').hidden=!photo;
  $('analyze').disabled=!photo;
  $('status').textContent='';
  $('result').hidden=true;
  clearHandoff();
  $('evidence').hidden=true;
  for (const id of ['item','brand','model','size','notes','ocr']) $('ocr'===id ? $(id).textContent='' : $(id).value='');
  if (photo) $('preview').src=previewUrl=URL.createObjectURL(photo);
  else $('preview').removeAttribute('src');
}
$('photo').addEventListener('change',refreshPhoto);
$('label').addEventListener('change',()=>{clearHandoff();task++; $('status').textContent=''; $('analyze').disabled=!$('photo').files[0]; $('evidence').hidden=true;});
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
async function labelInput(file) {
  // Avoid JPEG recompression of fine print when a close-up already fits the local OCR limit.
  if(file.type==='image/jpeg' && file.size<=4*1024*1024 && 'createImageBitmap' in window) {
    try {
      const probe=await createImageBitmap(file);
      const small=Math.max(probe.width,probe.height)<=2400;
      probe.close();
      if(small)return file;
    } catch {}
  }
  return jpeg(file,2200);
}
$('analyze').addEventListener('click',async()=>{
  const photo=$('photo').files[0], label=$('label').files[0];
  if (!photo) return;
  clearHandoff();
  const id=++task;
  const status=s=>{if(id===task)$('status').textContent=s;};
  $('analyze').disabled=true;
  status('Klargør foto på enheden…');
  const errors=[];
  let labelText='', sizeHint='';
  try {
    try {
      const candidate=await scanLabel(await labelInput(label || photo),status,!!label);
      const ocr=labelText=candidate.text; sizeHint=candidate.sizeHint;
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
      const visualInput=await jpeg(photo,512);
      const raw=await classify(visualInput,status);
      if(id!==task)return;
      const brand=readBrand(labelText, raw, !!label);
      if (brand) $('brand').value ||= brand;
      let hint=parseClass(raw,$('brand').value);
      const unconfirmedMark=readBrand(labelText, raw, true);
      if (!hint || /^(?:jakke|t-shirt|stol)$/i.test(hint)) {
        try {
          const views=await rankedViews(visualInput,status);
          if(id!==task)return;
          hint=useVisualEvidence(views,hint,unconfirmedMark==='Secretlab');
          if (hint==='Gamerstol' && unconfirmedMark==='Secretlab') $('brand').value ||= 'Secretlab';
        } catch { hint=''; }
      }
      if (label && /^(?:trøje|sweatshirt|jakke|træningsjakke|t-shirt|kjole|bukser|sko)$/i.test(hint)) {
        const labeled=readApparelSize(labelText,$('brand').value);
        const size=labeled && sizeHint && labeled!==sizeHint ? '' : labeled || sizeHint;
        if (size) $('size').value ||= size;
        else errors.push('Størrelsen skal bekræftes. Brug et skarpere nærfoto, eller skriv den selv.');
      }
      if(hint) $('item').value ||= hint;
      else errors.push('Varetypen var usikker. Skriv den selv.');
    } catch {errors.push('Billedgenkendelse kunne ikke startes på denne enhed. Tjek forbindelsen eller udfyld varetypen selv.');}
    status(errors.length?errors.join(' '):'Analysen er klar. Tjek oplysningerne nedenfor.');
  } finally {if(id===task) $('analyze').disabled=false;}
});
$('draft').addEventListener('click',()=>{
  const reviewed=Object.fromEntries([...searchFields,'notes'].map(k=>[k,$(k).value]));
  const draft=makeDraft(reviewed);
  if(!draft){$('item').setCustomValidity('Indtast en varetype.');$('item').reportValidity();$('item').addEventListener('input',()=> $('item').setCustomValidity(''),{once:true});return;}
  $('title').value=draft.title;$('body').value=draft.body;
  const handoff=makeHandoff(reviewed);
  if (handoff) {
    $('handoff-query').textContent=handoff.query;
    $('handoff-links').hidden=false;
    $('handoff-stale').hidden=true;
    for (const [id,url] of Object.entries(handoff.urls)) $(id).href=url;
  }
  $('result').hidden=false;$('copy-status').textContent='';
  $('result').scrollIntoView({block:'start'});
});
$('copy').addEventListener('click',async()=>{
  try {await navigator.clipboard.writeText($('title').value+'\n\n'+$('body').value);$('copy-status').textContent='Annoncen er kopieret.';}
  catch {$('copy-status').textContent='Kopiér titel og beskrivelse manuelt.';}
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
