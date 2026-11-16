/* Opgaver til den lokale model (Gemma 4 på telefonen).
   Skrevet på engelsk, fordi små modeller følger engelske instruktioner bedst.
   Bruges både af appen og af testen på computeren. */
(function (root) {
  'use strict';

  const IDENTIFY_SYSTEM =
    'You identify second-hand items from photos so they can be sold online. ' +
    'You read labels and nameplates exactly, character by character, and copy model numbers without changing them. ' +
    'Never guess a model number you cannot read. Answer with one JSON object and nothing else.';

  function identifyPrompt({ stand, notes, short }) {
    return [
      'Look at the photo(s) of an item for sale.',
      'Step 1: Find the brand name and the model number on labels, nameplates, stickers and packaging and copy them exactly as written. Keep dashes, slashes, letters and digits. Skip legal text, warnings, certification text, serial numbers and MAC addresses.',
      'Step 2: From that text and the photo, decide the brand, the exact model number and what kind of product it is.',
      stand ? `The seller says the condition is: ${stand}.` : '',
      notes ? `Seller notes: ${notes}` : '',
      'weight_kg = your best estimate of the shipping weight in kg including simple packaging.',
      short ? 'Answer briefly. Do not copy any label text.' : '',
      'Return only this JSON:',
      short ? '{"brand":"","model":"exact model number","product":"short English name: brand + model + product type","product_da":"kort dansk navn","category":"","condition_guess":"new|like new|used|worn|broken","search_query":"brand + model","weight_kg":0,"confidence":0.0}' :
      '{"label_text":"only the short lines with brand, model and product type, max 200 characters","brand":"","model":"exact model number from the label","product":"short English name: brand + model + product type","product_da":"kort dansk navn: mærke + model + type","category":"","condition_guess":"new|like new|used|worn|broken","facts":["short facts that are visible, e.g. number of ports"],"search_query":"search words that find the exact same item on eBay, usually brand + model","weight_kg":0,"confidence":0.0}',
    ].filter(Boolean).join('\n');
  }

  const LISTING_SYSTEM =
    'You write short, honest sales listings for a private seller. Use only the facts given. ' +
    'Never invent accessories, warranty, age, condition or specifications. No exclamation marks in titles. ' +
    'Answer with one JSON object and nothing else.';

  const LANG = {
    en: { name: 'English', maxTitle: 80, for: 'eBay' },
    da: { name: 'Danish', maxTitle: 60, for: 'DBA and GulogGratis' },
    sv: { name: 'Swedish', maxTitle: 80, for: 'Tradera' },
  };

  function listingPrompt({ item, notes, langs, seen }) {
    const example = {};
    for (const l of langs) example[l] = { title: '', description: '' };
    return [
      'Write a sales listing for this item.',
      `Item: ${JSON.stringify(item)}`,
      `Seller notes (include if relevant, translated): ${notes || 'none'}`,
      (seen && seen.length) ? `Titles other sellers use for the same model (use them only to learn the product type and technical specs such as port count or speed; ignore their condition, accessories and seller words): ${JSON.stringify(seen)}` : '',
      'Do not write about condition, shipping or price. Those lines are added automatically.',
      ...langs.map((l) => `- "${l}": in ${LANG[l].name} for ${LANG[l].for}. Title at most ${LANG[l].maxTitle - 8} characters, brand and model first, then product type and key spec. Description 3-6 short lines with facts.`),
      `Return only this JSON with exactly these keys: ${JSON.stringify(example)}`,
    ].filter(Boolean).join('\n');
  }

  const api = { IDENTIFY_SYSTEM, identifyPrompt, LISTING_SYSTEM, listingPrompt, LANG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LocalPrompts = api;
})(typeof window !== 'undefined' ? window : globalThis);
