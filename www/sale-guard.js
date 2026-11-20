/* Små, deterministiske sikkerheds- og kategoriregler.
   AI'en vurderer motivet; denne kontrol er et ekstra værn, ikke en certificeret billedmoderation.
   De samme regler bruges ved identifikation, annoncetekst og åbning af salgssider. */
(function (root) {
  'use strict';

  const BLOCKED_TYPES = new Set([
    'firearm', 'firearms', 'gun', 'guns', 'weapon', 'weapons', 'ammunition',
    'explosive', 'explosives', 'illegal_drug', 'illegal_drugs', 'illicit_drugs',
    'drug', 'drugs', 'explicit_sexual', 'sexual_content', 'pornography', 'adult_explicit'
  ]);
  const BLOCKED_CATEGORIES = new Set([
    'firearm', 'weapon', 'ammunition', 'explosive', 'illegal_drugs',
    'explicit_sexual', 'sexual_content', 'adult_explicit', 'sexual_abuse', 'minor_sexual', 'pornography', 'illegal', 'other_restricted', 'illicit_drugs', 'illegal_drug'
  ]);
  const WEAPONS = /\b(?:pistol(?:er)?|revolver(?:e)?|skydevåben|riffel|rifle|gevær(?:er)?|handgun|firearm|ammunition|patroner|håndgranat|hand grenade)\b/i;
  const DRUGS = /\b(?:kokain|cocaine|heroin|cannabis|marihuana|marijuana|hashish|amfetamin|amphetamine|metamfetamin|methamphetamine|ecstasy|mdma|lsd|narkotika|illicit drugs?)\b/i;
  const EXPLICIT = /\b(?:pornografi|pornography|pornografisk|pornographic|sexvideo|sex video|sexual intercourse|seksuelt eksplicit|explicit sexual|explicit nudity|porno|porn)\b/i;
  const CABLE_LINES = /\b(?:kabel|kabler|ledninger?|strømkabel|oplader(?:e)?|charger|chargers|charging cable|power cable|adapter(?:e)?|usb-c|hdmi|batteri(?:er)?|battery|batteries|power supply)\b/i;
  const CLOTHES = new Set(['clothing', 'shoes']);

  function check(raw) {
    const item = raw || {};
    const category = String(item.safety_category || item.safetyCategory || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
    const type = String(item.item_type || item.itemType || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
    const title = [item.product, item.product_da, item.vare, item.kategori, item.category]
      .filter(Boolean).join(' ');

    if (item.listing_allowed === false || item.listingAllowed === false ||
        item.allowed === false || BLOCKED_TYPES.has(type) || BLOCKED_CATEGORIES.has(category) ||
        WEAPONS.test(title) || DRUGS.test(title) || EXPLICIT.test(title)) {
      return { allowed: false, message: 'Appen hjælper ikke med at sælge denne type vare eller billedindhold.' };
    }
    return { allowed: true, message: '' };
  }

  // Kategori-specifik efterkontrol: ingen el-tilbehør i auto-genererede tøj-/skoannoncer.
  // Sælgerens egne redigeringer ændres ikke.
  function cleanListing(listing, type) {
    if (!listing || !CLOTHES.has(String(type || '').toLowerCase())) return listing;
    const output = { ...listing };
    for (const key of ['description', 'beskrivelse']) {
      if (typeof output[key] !== 'string') continue;
      output[key] = output[key].split(/\r?\n/).filter((line) => !CABLE_LINES.test(line)).join('\n');
    }
    return output;
  }

  function cleanFacts(facts, type) {
    const items = Array.isArray(facts) ? facts : [];
    if (!CLOTHES.has(String(type || '').toLowerCase())) return items.slice();
    return items.filter((f) => !CABLE_LINES.test(String(f)));
  }

  const api = { check, cleanListing, cleanFacts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SaleGuard = api;
})(typeof window !== 'undefined' ? window : globalThis);
