const VISION_REVISION='d039ab0d4b9311b617e8ffec1d06c8464364aeb3';
const VISION_MODEL='HuggingFaceTB/SmolVLM-256M-Instruct';
let ocrWorker, visionEngine;
export async function scanLabel(blob, onStatus) {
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
  const messages=[{role:'user',content:[{type:'image'},{type:'text',text:'What is the main physical object in this picture? Name the object in English in just a few words.'}]}];
  const prompt=processor.apply_chat_template(messages,{add_generation_prompt:true});
  const inputs=await processor(prompt,[image],{do_image_splitting:false});
  const output=await model.generate({...inputs,max_new_tokens:20,do_sample:false});
  return processor.batch_decode(output.slice(null,[inputs.input_ids.dims.at(-1),null]),{skip_special_tokens:true})[0];
}
