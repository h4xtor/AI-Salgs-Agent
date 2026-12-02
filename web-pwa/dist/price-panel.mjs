import {soldPriceTiers} from './pricing.mjs';

const $=id=>document.getElementById(id);
const panel=$('price-evidence');
if(panel){
 panel.innerHTML=`<h2>Prisgrundlag</h2>
  <p>Automatisk prisopslag er endnu ikke slået til. Her kan du bruge dine egne bekræftede salgspriser for lignende varer. Udbudspriser tæller ikke som salg.</p>
  <label>Salgspriser i DKK, én pr. linje<textarea id="manual-price-input" rows="3" maxlength="400" placeholder="Indtast mindst fem priser for forskellige salg"></textarea></label>
  <button id="compute-prices" type="button">Beregn tre prisforslag</button>
  <p id="price-feedback" role="status"></p><div id="price-choices" hidden></div>`;
 const input=$('manual-price-input'), feedback=$('price-feedback'), choices=$('price-choices');
 const format=new Intl.NumberFormat('da-DK',{style:'currency',currency:'DKK',maximumFractionDigits:0});
 function clear(){
   input.value='';choices.replaceChildren();choices.hidden=true;feedback.textContent='';
 }
 $('draft').addEventListener('click',()=>{if(!$('result').hidden)panel.hidden=false;});
 for(const id of ['photo','label'])$(id).addEventListener('change',()=>{panel.hidden=true;clear();});
 for(const id of ['item','brand','model','size','notes','material'])
   $(id).addEventListener('input',()=>{panel.hidden=true;clear();});
 input.addEventListener('input',()=>{choices.replaceChildren();choices.hidden=true;feedback.textContent='';});
 $('compute-prices').addEventListener('click',()=>{
   choices.replaceChildren();choices.hidden=true;
   const lines=input.value.trim().split(/\s*\n\s*/u).filter(Boolean);
   if(lines.some(line=>!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(line)||Number(line.replace(',','.'))<=0)){
      feedback.textContent='Brug kun beløb større end nul, én salgspris pr. linje.';return;
   }
   const tiers=soldPriceTiers(lines.map((line,i)=>({id:String(i),amount:Number(line.replace(',','.')),currency:'DKK',kind:'sold'})));
   if(!tiers){feedback.textContent='Indtast mindst fem bekræftede salg for forskellige varer, der ligner din.';return;}
   feedback.textContent='Beregnet ud fra '+tiers.sample+' salg, du har indtastet. Det er ikke en garanti for salg.';
   for(const [key,name] of [['quick','Hurtigt salg'],['normal','Normal pris'],['patient','Tålmodig pris']]){
     const price=format.format(tiers[key]),button=document.createElement('button');
     button.type='button';button.textContent=name+': '+price;button.setAttribute('aria-pressed','false');
     button.addEventListener('click',()=>{
      for(const row of choices.children)row.setAttribute('aria-pressed',String(row===button));
      feedback.textContent='Valgt pris: '+price+'. Indtast beløbet, når du opretter opslaget.';
     });
     choices.append(button);
   }
   choices.hidden=false;
 });
}
