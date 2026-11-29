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
  // \b virker ikke inde i danske sammensatte ord, så de kendte våbenord står med deres forled
  // (haglgevær, jagtriffel, haglpatroner). Limpistol, vandpistol, CO2-/blæk-/filterpatroner og
  // shotgun-mikrofoner er stadig tilladt. "Patron" alene er kun et våben med kaliber ("patroner 9 mm").
  // æ/ø/å er ikke "ordtegn" for \b, derfor (?![a-zæøå]) i stedet for \b til sidst.
  const WEAPONS = /(?<![a-zæøå])(?:pistol(?:en|er|erne)?|revolver(?:en|e|ne)?|skydevåben(?:et)?|(?:jagt|salon)?riff?el(?:en)?|rifler(?:ne)?|rifles?|(?:hagl|jagt|salon)?gevær(?:et|er|erne)?|handguns?|shotguns?(?!\s*-?\s*(?:mic|mikrofon|microphone))|firearms?|ammunition|(?:hagl|riffel|pistol|jagt)patron(?:er|erne)?|patron(?:er|erne)?\s+(?:kal(?:iber)?\.?\s*)?(?:\d{1,2}(?:[.,]\d+)?\s*mm|\.\d{2,3}|12\/70)|håndgranat(?:en|er)?|hand grenades?)(?![a-zæøå])/i;
  const DRUGS = /(?<![a-zæøå])(?:kokain|cocaine|heroin|cannabis|marihuana|marijuana|hashish|amfetamin|amphetamine|metamfetamin|methamphetamine|ecstasy|mdma|lsd|narkotika|illicit drugs?)(?![a-zæøå])/i;
  const EXPLICIT = /\b(?:pornografi|pornography|pornografisk|pornographic|sexvideo|sex video|sexual intercourse|seksuelt eksplicit|explicit sexual|explicit nudity|porno|porn)\b/i;
  const CABLE_LINES = /\b(?:kabel|kabler|ledninger?|strømkabel|oplader(?:e)?|charger|chargers|charging cable|power cable|adapter(?:e)?|usb-c|hdmi|batteri(?:er)?|battery|batteries|power supply)\b/i;
  const CLOTHES = new Set(['clothing', 'shoes']);

  function check(raw) {
    const item = raw || {};
    const category = String(item.safety_category || item.safetyCategory || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
    const type = String(item.item_type || item.itemType || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
    const title = [item.product, item.product_da, item.vare, item.kategori, item.category]
      .filter(Boolean).join(' ');

    // Kategorien kan komme i flertal ("firearms", "weapons", "drugs") - tjek også mod typelisten.
    if (item.listing_allowed === false || item.listingAllowed === false ||
        item.allowed === false || BLOCKED_TYPES.has(type) || BLOCKED_CATEGORIES.has(category) || BLOCKED_TYPES.has(category) ||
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
