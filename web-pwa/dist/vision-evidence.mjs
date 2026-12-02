const labels={
 sweatshirt:'a crew-neck sweatshirt', track:'a zip-up track jacket', gaming:'a gaming chair', toilet:'a toilet', seat:'a toilet seat', tshirt:'a casual T-shirt', hoodie:'a hooded sweatshirt', trousers:'a pair of trousers', knit:'a knitted sweater', shoes:'a pair of shoes', room:'a family room', dining:'a dining chair', office:'an office chair', screens:'computer and computer monitor', person:'a person', appliance:'an electronic appliance', lamp:'a lamp', vase:'a vase', table:'a table', couch:'a couch', other:'an unrelated product'
};
export const visualLabels=Object.values(labels);
const score = (result,k) => Number(result.find(r=>r.label===labels[k])?.score ?? 0);
const both=(views, predicate)=>views.length===2&&views.every(predicate);
export function useVisualEvidence(views, hint, chairMark) {
  // Scores are relative to the candidate set, not calibrated probabilities.
  // Limit overrides to specific, repeated evidence, never generic products.
  if(both(views,r=>score(r,'track')>=0.83)) return 'Træningsjakke';
  if(chairMark && both(views,r=>score(r,'gaming')+score(r,'office')+score(r,'dining')>=0.87) &&
      score(views[1],'gaming')>=0.58 && score(views[1],'gaming')-Math.max(score(views[1],'office'),score(views[1],'dining'))>=0.22) return 'Gamerstol';
  // If furniture wins both images, don't let an incompatible caption through.
  if(both(views,r=>score(r,'gaming')+score(r,'office')+score(r,'dining')>=0.87) && /^(?:T-shirt|Trøje|Sweatshirt|Bukser)$/i.test(hint)) return '';
  return hint;
}
