const text = (maxLength) => ({ type:'string',minLength:1,maxLength, pattern:"^[^<>:@\\\\\\r\\n]+$" });
const category = ['sweatshirt','hoodie','trainingsjacke','t-shirt','jeans','kleid','jacke'];
const traderaWords = { sweatshirt:'sweatshirt', hoodie:'huvtröja', trainingsjacke:'träningsjacka',
  't-shirt':'t-shirt', jeans:'jeans', kleid:'klänning', jacke:'jacka' };

// Dedicated TEST route: no images and no provider sandbox or manual sample fallback.
export function registerTestPricing(app, { mobile, authenticate, providers, now=Date.now }) {
  if (!providers) return;
  app.post('/v1/listings/test-prices', { onRequest:authenticate, bodyLimit:1024, schema:{body:{
    type:'object',additionalProperties:false,required:['brand','product','itemType','size','query','condition'],
    properties:{brand:text(48),product:{enum:category},itemType:{const:'clothing'},size:text(16),
      model:text(32),query:text(100),condition:{enum:['ny','brugt']}}
  }}}, async (req,reply)=>{
    if (!await mobile.limit(req.actor,'test-price',40)) return reply.code(429).send({error:'rate_limited'});
    const { brand,product,size,model,condition }=req.body;
    // Regenerate transmitted query from structured fields. Ignore free-form model captions/OCR.
    const normalized=[brand,product,size,model].filter(Boolean).join(' ');
    if (normalized.length>100 || req.body.query!==normalized) return reply.code(400).send({error:'invalid_request'});
    const ebay=providers.ebay ? Promise.resolve().then(()=>providers.ebay({...req.body,query:normalized})) : Promise.resolve(null);
    const tradera=providers.tradera ? (async()=>{
      // This source's aggregate cannot be filtered for condition. Don't call it for new stock.
      if (condition!=='brugt') return {state:'not_applicable'};
      if (!await mobile.limit('test-market-app','tradera-test-minute-'+Math.floor(now()/60000),8) ||
          !await mobile.limit('test-market-app','tradera-test-day',450)) return {state:'busy'};
      return providers.tradera({category:product,brand,description:[traderaWords[product],model].filter(Boolean).join(' '),size,consent:true});
    })() : Promise.resolve(null);
    const [active,sold]=await Promise.allSettled([ebay,tradera]);
    const comps=active.status==='fulfilled' && Array.isArray(active.value) ? active.value.filter(c=>c && !c.sandbox).slice(0,20) : [];
    const quote=sold.status==='fulfilled' && sold.value?.state==='ready' ? sold.value.quote : null;
    const activeReturned=active.status==='fulfilled' && Array.isArray(active.value);
    const soldState=sold.status==='fulfilled' ? sold.value?.state : undefined;
    const sources={
      ebay:!providers.ebay ? 'disabled' : activeReturned ? comps.length ? 'ready' : 'insufficient' : 'unavailable',
      tradera:!providers.tradera || soldState==='disabled' ? 'disabled' :
        ['ready','insufficient','busy','not_applicable'].includes(soldState) ? soldState : 'unavailable'
    };
    if (!providers.ebay && !providers.tradera) return reply.code(503).send({error:'test_price_not_configured',sources});
    if (!activeReturned && !['ready','insufficient','not_applicable'].includes(sources.tradera))
      return reply.code(503).send({error:'test_sources_unavailable',sources});
    return {comps,soldQuote:quote,sources};
  });
}
