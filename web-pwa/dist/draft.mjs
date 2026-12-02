export const supportedItems = Object.freeze({ toilet:'Toilet', wall_toilet:'Væghængt toilet', floor_toilet:'Gulvstående toilet', toilet_seat:'Toiletsæde', cistern:'Cisterne', flush_plate:'Trykplade', 't-shirt':'T-shirt', jacket:'Jakke', dress:'Kjole', trousers:'Bukser', shoes:'Sko', chair:'Stol', lamp:'Lampe', vase:'Vase', laptop:'Bærbar computer', phone:'Mobiltelefon', television:'Fjernsyn', other:'' });
export function parseClass(text) {
  const clean=String(text).trim().toLowerCase().replace(/^[\s"'\x60]+|[\s"'\x60.!]+$/g,'');
  return Object.hasOwn(supportedItems,clean) ? supportedItems[clean] : '';
}
export function makeDraft({item,brand,model,notes}) {
  const trim=s=>String(s??'').trim();
  const i=trim(item), b=trim(brand), m=trim(model), n=trim(notes);
  if (!i) return null;
  const full=[b,m,i].filter(Boolean).join(' ');
  return {title:full.slice(0,60).trim(), body:full+(n?'\n\n'+n:''), query:full};
}
