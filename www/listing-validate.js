/* Deterministisk feltvalidering af annoncekladder, før salgssiden åbnes.
   Supplerer SaleGuard (sikkerhed/kategori) med de felter, salgssiderne selv kræver:
   overskriftens længde pr. platform, tomme felter og pris i hele kroner.
   Reglerne er bevidst konservative: de blokerer kun ugyldige felter,
   ændrer aldrig sælgerens tekst og erstatter ikke platformens egen validering.
   Samme mønster som sale-guard.js: kan bruges både i browseren og i Node-tests. */
(function (root) {
  'use strict';

  // Pris mangler: samme ordlyd som appens eksisterende besked, så brugeren genkender den.
  const PRICE_MISSING = 'Skriv en pris på prisskiltet først.';
  const PRICE_INVALID = 'Prisen skal være et positivt, helt antal kroner.';

  function validate(raw) {
    const input = raw || {};
    const errors = [];
    const warnings = [];
    const title = String(input.title ?? input.titel ?? '').trim();
    const description = String(input.description ?? input.beskrivelse ?? '').trim();
    const maxTitle = Number(input.maxTitle);
    const requirePrice = input.requirePrice !== false;

    if (!title) {
      errors.push({ field: 'title', message: 'Overskriften er tom. Skriv en kort titel på varen.' });
    } else if (Number.isFinite(maxTitle) && maxTitle > 0 && title.length > maxTitle) {
      // Tæller tegn på samme måde som appens eksisterende tegntæller (JS-strenglængde).
      errors.push({ field: 'title', message: `Overskriften er ${title.length} tegn – max ${maxTitle}. Forkort titlen.` });
    }

    if (!description) {
      errors.push({ field: 'description', message: 'Beskrivelsen er tom. Fortæl lidt om varen, før du opretter opslaget.' });
    }

    if (requirePrice) {
      const price = input.priceDkk;
      if (price === null || price === undefined || price === '' || Number(price) === 0) {
        errors.push({ field: 'price', message: PRICE_MISSING });
      } else if (!Number.isFinite(Number(price)) || Number(price) < 0 || !Number.isInteger(Number(price))) {
        errors.push({ field: 'price', message: PRICE_INVALID });
      }
    }

    return { ok: errors.length === 0, errors, warnings };
  }

  const api = { validate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ListingValidate = api;
})(typeof window !== 'undefined' ? window : globalThis);
