import { readApparelSize } from './draft.mjs';
import { visualLabels } from './vision-evidence.mjs';
const VISION_REVISION='db3405a20a36b388e11e70afe17484666b8f3e1a';
const VISION_MODEL='HuggingFaceTB/SmolVLM2-500M-Video-Instruct';
let ocrWorker, visionEngine;
async function tesseract(blob, onStatus) {
  if (!ocrWorker) {
    onStatus('Starter dansk tekstgenkendelse…');
    ocrWorker=import('https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/+esm').then(({createWorker})=>createWorker(['dan','eng'],1,{
      workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
      corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',
      langPath:'https://tessdata.projectnaptha.com/4.0.0_fast'
    })).catch(e=>{ocrWorker=null;throw e;});
  }
  const worker=await ocrWorker;
  onStatus('Læser tekst på enheden…');
  const {data}=await worker.recognize(blob);
  return data.text || '';
}
let paddleEngine, sizeWorker;
const regionWord=/(?:^|\s)(?:UK|US|EU|EUR)(?=\s|$)/i;
async function cropTag(source,quad) {
  const img=await createImageBitmap(source);
  try {
    const xs=quad.map(p=>p[0]),ys=quad.map(p=>p[1]);
    const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
    if(w<30 || h<15 || w>img.width*.45 || h>img.height*.4) return [];
    const x0=Math.max(0,Math.floor(Math.min(...xs)-w*.10)),y0=Math.max(0,Math.floor(Math.min(...ys)-h*.27));
    const x1=Math.min(img.width,Math.ceil(Math.max(...xs)+w*.25)),y1=Math.min(img.height,Math.ceil(Math.max(...ys)+h*.93));
    const a=Math.atan2(quad[1][1]-quad[0][1],quad[1][0]-quad[0][0]);
    if(Math.abs(a)>.75 || x1<=x0 || y1<=y0) return [];
    const base=document.createElement('canvas');
    base.width=(x1-x0)*2;base.height=(y1-y0)*2;
    const c=base.getContext('2d',{alpha:false,willReadFrequently:true});
    c.drawImage(img,x0,y0,x1-x0,y1-y0,0,0,base.width,base.height);
    const pix=c.getImageData(0,0,base.width,base.height);
    let lo=255,hi=0;
    for(let i=0;i<pix.data.length;i+=4){
      const v=Math.round(.299*pix.data[i]+.587*pix.data[i+1]+.114*pix.data[i+2]);
      pix.data[i]=pix.data[i+1]=pix.data[i+2]=v;lo=Math.min(lo,v);hi=Math.max(hi,v);
    }
    for(let i=0;i<pix.data.length;i+=4){const v=Math.round((pix.data[i]-lo)*255/Math.max(1,hi-lo));pix.data[i]=pix.data[i+1]=pix.data[i+2]=v;}
    c.putImageData(pix,0,0);
    const variants=[];
    for (const offset of [0,-Math.PI/30,Math.PI/30]) {
      const t=-(a+offset), canvas=document.createElement('canvas');
      canvas.width=Math.ceil(Math.abs(base.width*Math.cos(t))+Math.abs(base.height*Math.sin(t)));
      canvas.height=Math.ceil(Math.abs(base.height*Math.cos(t))+Math.abs(base.width*Math.sin(t)));
      const d=canvas.getContext('2d',{alpha:false});
      d.fillStyle='#b4b4b4';d.fillRect(0,0,canvas.width,canvas.height);d.translate(canvas.width/2,canvas.height/2);d.rotate(t);d.drawImage(base,-base.width/2,-base.height/2);
      const blob=await new Promise(ok=>canvas.toBlob(ok,'image/png'));if(blob)variants.push(blob);
    }
    return variants;
  } finally {img.close();}
}
async function scanSizeTable(blob,items,onStatus) {
  const row=items.find(r=>r.score>=.55 && regionWord.test(r.text) && Array.isArray(r.poly) && r.poly.length===4);
  if(!row)return '';
  onStatus('Dobbelttjekker størrelseskolonner lokalt…');
  sizeWorker??=import('https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/+esm').then(async ({createWorker,PSM})=>{
    const worker=await createWorker('eng',1,{
      gzip:false,langPath:new URL('./assets/tess-best/',import.meta.url).href,
      workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
      corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0'
    });
    await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
    return worker;
  }).catch(e=>{sizeWorker=null;throw e;});
  const engine=await sizeWorker;
  const votes=[];
  for(const image of await cropTag(blob,row.poly)){
    const {data}=await engine.recognize(image);
    const size=readApparelSize(data.text,'');
    if(size)votes.push(size);
  }
  return new Set(votes).size===1 ? votes[0] : '';
}
export async function scanLabel(blob,onStatus,hasLabel=false) {
  try {
    onStatus('Starter lokal mærkataflæsning…');
    paddleEngine ??= import('https://cdn.jsdelivr.net/npm/@paddleocr/paddleocr-js@0.4.2/+esm').then(({PaddleOCR})=>PaddleOCR.create({
      textDetectionModelName:'PP-OCRv6_small_det',
      textDetectionModelAsset:{url:new URL('./assets/det.tar',import.meta.url).href},
      textRecognitionModelName:'PP-OCRv6_small_rec',
      textRecognitionModelAsset:{url:new URL('./assets/rec.tar',import.meta.url).href},
      ortOptions:{backend:'wasm',numThreads:1},
    })).catch(e=>{paddleEngine=null;throw e;});
    const p=await paddleEngine;
    const [result]=await p.predict(blob);
    const text=result.items.filter(r=>r.score>=0.74).map(r=>r.text).join('\n').trim();
    if(text) {
      let sizeHint='';
      if(hasLabel) try {sizeHint=await scanSizeTable(blob,result.items,onStatus);}catch{}
      return {text,sizeHint};
    }
  } catch {}
  return {text:await tesseract(blob,onStatus),sizeHint:''};
}
let rankingEngine;
export async function rankedViews(blob,onStatus) {
  onStatus('Sammenligner varetyper på enheden…');
  rankingEngine ??= import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1').then(async mod=>{
    mod.env.allowLocalModels=false;mod.env.backends.onnx.wasm.numThreads=1;
    const rank=await mod.pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{dtype:'q8',device:'wasm',revision:'6b7c523703ae26e39be4b03774966f8571c7f523'});
    return {rank,RawImage:mod.RawImage};
  }).catch(e=>{rankingEngine=null;throw e;});
  const {rank,RawImage}=await rankingEngine;
  const src=await RawImage.fromBlob(blob);
  const clipped=await src.crop([Math.round(src.width*.125),Math.round(src.height*.125),Math.round(src.width*.875),Math.round(src.height*.875)]);
  const opts={hypothesis_template:'This is a product photo of {}.'};
  return [await rank(src,visualLabels,opts),await rank(clipped,visualLabels,opts)];
}
async function openVision(onStatus) {
  const mod=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
  mod.env.allowLocalModels=false;
  mod.env.backends.onnx.wasm.numThreads=1;
  const cachedOpt={revision:VISION_REVISION,progress_callback:(s)=>{
    if (s.status==='progress' && s.file?.includes('onnx')) onStatus('Henter den lokale billedmodel: '+Math.round(s.progress)+' % af en modelfil.');
  }};
  const processor=await mod.AutoProcessor.from_pretrained(VISION_MODEL,cachedOpt);
  const model=await mod.AutoModelForVision2Seq.from_pretrained(VISION_MODEL,{...cachedOpt,device:'wasm',dtype:{embed_tokens:'q4',vision_encoder:'q4',decoder_model_merged:'q4'}});
  return {processor,model,RawImage:mod.RawImage};
}
export async function classify(blob, onStatus) {
  visionEngine??=openVision(onStatus).catch(e=>{visionEngine=null;throw e;});
  const {processor,model,RawImage}=await visionEngine;
  onStatus('Genkender varen på enheden…');
  const image=await RawImage.fromBlob(blob);
  const messages=[{role:'user',content:[{type:'image'},{type:'text',text:'What single item is being photographed for sale? Describe its specific type in a few English words. For clothes name the garment type. For furniture name the type of furniture. Ignore the room, people, floor and overlaid text.'}]}];
  const prompt=processor.apply_chat_template(messages,{add_generation_prompt:true});
  const inputs=await processor(prompt,[image],{do_image_splitting:false});
  const output=await model.generate({...inputs,max_new_tokens:20,do_sample:false});
  return processor.batch_decode(output.slice(null,[inputs.input_ids.dims.at(-1),null]),{skip_special_tokens:true})[0];
}
