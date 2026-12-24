/* Pakke og afhentning. AI'ens skøn vises i ét spørgsmål for alle salgssider, og sælgeren kan ændre det.
   Klassisk script: bruger h, state, persistResult m.m. fra app.js, når funktionerne kaldes. */
const PARCEL_SIZES = [
  ['Ekstra lille', 3, 45, 30, 15], ['Lille', 5, 50, 40, 20], ['Mellem', 10, 50, 40, 20],
  ['Stor', 15, 80, 50, 30], ['Ekstra stor', 20, 100, 50, 40],
];
const PARCEL_WEIGHTS = [['Op til 1 kg', 1], ['1 – 2 kg', 2], ['2 – 3 kg', 3], ['3 – 5 kg', 5], ['5 – 10 kg', 10], ['10 – 15 kg', 15], ['15 – 20 kg', 20], ['Over 20 kg', 21]];
const PARCEL_SITES = ['dba', 'gul'];

function setShipping(r, shipping) {
  r.shipping = shipping;
  for (const [pf, l] of Object.entries(r.listings || {})) {
    const { lang } = window.Publishers.SITES[pf];
    const known = Object.values(SHIP_TXT).map(t => t[lang]);
    r.listings[pf] = { ...l, beskrivelse: l.beskrivelse.split('\n')
      .map(line => known.includes(line.trim()) ? SHIP_TXT[shipping][lang] : line).join('\n') };
  }
  persistResult(r);
}

// Store møbler sendes sjældent. Det er kun et forslag, indtil sælgeren trykker.
const suggestsPickup = r => r.ident.itemType === 'furniture';

function shippingChoice(r) {
  const pickup = r.shipping === 'afhentning';
  const send = () => { setShipping(r, settings.shipping === 'afhentning' ? 'koeber' : settings.shipping); render(); };
  const chip = (id, picked, label, onclick) => h('button', { type: 'button', id, class: 'choice-chip' + (picked ? ' is-picked' : ''), 'aria-pressed': String(picked), onclick }, label);
  return h('div', { class: 'chip-field', role: 'group', 'aria-label': 'Fragt eller afhentning' },
    h('span', { class: 'field-label' }, 'Hvordan får køberen varen?'),
    h('div', { class: 'chip-line' }, chip('ship-send', !pickup, 'Jeg sender den', send),
      chip('ship-pickup', pickup, 'Kun afhentning' + (!pickup && suggestsPickup(r) ? ' · forslag' : ''), () => { choosePickup(r); render(); })));
}

function choosePickup(r) {
  setShipping(r, 'afhentning');
  r.uploadChoices = { ...r.uploadChoices, ebay: false, tradera: false };
  persistResult(r);
  toast('Kun afhentning er valgt. eBay og Tradera er slået fra for varen, for de køber mest på afstand. Du kan slå dem til igen.');
}

function suggestedSize(d) {
  const sides = [...(d.packedSizeCm || d.sizeCm.map(cm => cm + 2))].sort((a, b) => b - a);
  if (!(d.weightKg > 0) || (!sides.length && d.itemType === 'furniture')) return null;
  return PARCEL_SIZES.find(([, kg, ...box]) => d.weightKg <= kg && sides.every((cm, i) => cm <= box[i])) || null;
}
const suggestedWeight = d => d.weightKg > 0 ? PARCEL_WEIGHTS.find(([, kg]) => d.weightKg <= kg || kg === 21) : null;

/** AI'ens eget valg, når den har skønnet både mål og vægt. Ellers null, og sælgeren bliver spurgt. */
function autoParcel(r, sites, d) {
  if (suggestsPickup(r) || !(d.packedSizeCm?.length || d.sizeCm.length)) return null;
  const size = suggestedSize(d), weight = suggestedWeight(d);
  if ((sites.includes('dba') && !size) || (sites.includes('gul') && !weight)) return null;
  return { ...(sites.includes('dba') ? { dba: size[0] } : {}), ...(sites.includes('gul') ? { gul: weight[1] } : {}) };
}
const parcelText = choice => [choice.dba, choice.gul && PARCEL_WEIGHTS.find(([, kg]) => kg === choice.gul)[0]].filter(Boolean).join(', ');

/** Ét spørgsmål for alle sider. Svarer { dba, gul }, 'pickup', 'manual' eller '' ved luk. */
function askParcel(r, sites, d) {
  const size = sites.includes('dba') ? suggestedSize(d) : null, weight = sites.includes('gul') ? suggestedWeight(d) : null;
  const pickup = suggestsPickup(r);
  const kg = Number(d.weightKg).toLocaleString('da-DK');
  const opinion = pickup ? 'Møbler bliver oftest hentet. Jeg foreslår Kun afhentning.'
    : size || weight ? `Jeg skønner, at pakken vejer ca. ${kg} kg` + (size ? ` og passer i ${size[0]} (${size.slice(2).join(' × ')} cm).` : '.') + ' Passer det?'
      : 'Jeg kan ikke skønne størrelsen sikkert. Vælg selv.';
  const pick = (id, label, rows, suggested, text) => h('label', { class: 'field', for: id }, h('span', { class: 'field-label' }, label),
    h('select', { id },
      suggested ? null : h('option', { value: '', selected: true, disabled: true }, 'Vælg her'),
      rows.map((row, i) => h('option', { value: String(i), selected: row === suggested }, text(row) + (row === suggested ? ' (forslag)' : '')))));
  return new Promise(resolve => {
    const fields = [
      sites.includes('dba') && pick('parcel-choice', 'Pakkestørrelse på DBA', PARCEL_SIZES, size, row => `${row[0]} · ${row.slice(2).join(' × ')} cm · ${row[1]} kg`),
      sites.includes('gul') && pick('parcel-weight', 'Vægt på GulogGratis', PARCEL_WEIGHTS, weight, row => row[0]),
    ].filter(Boolean);
    const use = h('button', { class: 'btn ' + (pickup ? 'quiet' : 'go'), id: 'parcel-use', onclick: () => dialog.close('use') }, size || weight ? 'Ja, brug det' : 'Brug mit valg');
    const pickupButton = h('button', { class: 'btn ' + (pickup ? 'go' : 'quiet'), id: 'parcel-pickup', onclick: () => dialog.close('pickup') }, 'Kun afhentning');
    const dialog = h('dialog', { class: 'quick-question', id: 'parcel-dialog', 'aria-labelledby': 'parcel-question' }, h('div', { class: 'stack' },
      h('strong', { id: 'parcel-question' }, 'Hvordan skal varen sendes?'),
      h('p', { id: 'parcel-opinion' }, opinion),
      pickup ? pickupButton : null, fields,
      fields.length ? h('p', { class: 'hint' }, 'Det er et skøn med emballage. Ret det, hvis du ved bedre.') : null,
      fields.length ? use : null, pickup ? null : pickupButton,
      h('button', { class: 'btn quiet', id: 'parcel-manual', onclick: () => dialog.close('manual') }, 'Vælg på salgssiden')));
    const update = () => { use.disabled = [...dialog.querySelectorAll('select')].some(el => el.value === ''); };
    dialog.addEventListener('change', update);
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (dialog.returnValue !== 'use') return resolve(dialog.returnValue);
      const value = id => Number(dialog.querySelector(id)?.value);
      resolve({ ...(sites.includes('dba') ? { dba: PARCEL_SIZES[value('#parcel-choice')][0] } : {}),
        ...(sites.includes('gul') ? { gul: PARCEL_WEIGHTS[value('#parcel-weight')][1] } : {}) });
    }, { once: true });
    document.body.append(dialog);
    update();
    dialog.showModal();
  });
}

const parcelMissing = (r, sites) => r.shipping === 'afhentning' ? [] : sites.filter(pf => PARCEL_SITES.includes(pf) && !r.parcelChoices?.[pf] && !(pf === 'gul' && r.packageWeightKg));

/** Lægger sælgerens valg på formularens data. */
function applyParcel(r, pf, d, manual) {
  if (r.shipping === 'afhentning') { d.pickupOnly = true; return; }
  const choice = r.parcelChoices?.[pf];
  if (pf === 'dba') { if (choice) d.parcelSize = choice; else d.manualParcel = manual; }
  if (pf === 'gul' && !r.packageWeightKg) { d.weightKg = choice || 0; d.weightEstimated = false; }
}
