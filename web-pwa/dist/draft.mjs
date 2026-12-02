export const supportedItems = Object.freeze({ toilet:'Toilet', wall_toilet:'Væghængt toilet', floor_toilet:'Gulvstående toilet', toilet_seat:'Toiletsæde', cistern:'Cisterne', flush_plate:'Trykplade', 't-shirt':'T-shirt', jacket:'Jakke', dress:'Kjole', trousers:'Bukser', shoes:'Sko', chair:'Stol', lamp:'Lampe', vase:'Vase', laptop:'Bærbar computer', phone:'Mobiltelefon', television:'Fjernsyn', other:'' });
export function parseClass(text) {
  const clean=String(text).trim().toLowerCase().replace(/^[\s"'\x60]+|[\s"'\x60.!]+$/g,'');
  if (Object.hasOwn(supportedItems,clean)) return supportedItems[clean];
  const phrase=clean
    .replace(/^(?:the main (?:physical )?object (?:in (?:this|the) (?:photo|picture|image) )?is |(?:this|it) is |(?:this|the) (?:picture|image|photo) shows |(?:this|the) (?:picture|image|photo) is of )/, '')
    .replace(/^(?:an?|the) /,'').replace(/^(?:(?:white|black|blue|red|gray|grey|beige|plastic|porcelain|ceramic|wooden|small|large) )+/, '');
  const forms=[
    [/^(?:wall[ -](?:hung|mounted)) toilet\b/, 'wall_toilet'],
    [/^floor[ -](?:standing|mounted) toilet\b/,'floor_toilet'],
    [/^toilet seat\b/,'toilet_seat'], [/^toilet (?:tank|cistern)\b|^cistern\b/,'cistern'],
    [/^flush (?:button|plate)\b/,'flush_plate'],[/^toilet\b/,'toilet'],
    [/^t[ -]?shirt\b/,'t-shirt'],[/^jacket\b/,'jacket'],[/^dress\b/,'dress'],
    [/^(?:pair of )?(?:pants|trousers)\b/,'trousers'], [/^(?:pair of )?(?:shoes|sneakers)\b/,'shoes'],
    [/^chair\b/,'chair'],[/^lamp\b/,'lamp'],[/^vase\b/,'vase'],
    [/^laptop\b/,'laptop'],[/^(?:mobile |smart)?phone\b/,'phone'],[/^(?:tv|television)\b/,'television']
  ];
  return supportedItems[forms.find(([rule])=>rule.test(phrase))?.[1]] || '';

}
export function makeDraft({item,brand,model,notes}) {
  const trim=s=>String(s??'').trim();
  const i=trim(item), b=trim(brand), m=trim(model), n=trim(notes);
  if (!i) return null;
  const full=[b,m,i].filter(Boolean).join(' ');
  return {title:full.slice(0,60).trim(), body:full+(n?'\n\n'+n:''), query:full};
}
