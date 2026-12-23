/* Godkendelseskortet: det vigtigste som tryk-valg, resten foldet sammen. Husker også trinnet, når appen lukkes.
   Klassisk script som item-frame.js: bruger h, state, go m.m. fra app.js, når funktionerne kaldes. */
function chipRow({ id, label, options, value, suggestion, onPick, scroll = false, hint = '' }) {
  const all = value && !options.includes(value) ? [value, ...options] : options;
  let picked = value || '';
  const buttons = all.map(option => h('button', { type: 'button', class: 'choice-chip', 'data-value': option, onclick: () => {
    picked = picked === option ? '' : option;
    paint();
    onPick(picked);
  } }, option === suggestion && !value ? option + ' · forslag' : option));
  const paint = () => buttons.forEach(b => {
    b.classList.toggle('is-picked', b.dataset.value === picked);
    b.setAttribute('aria-pressed', String(b.dataset.value === picked));
  });
  paint();
  const line = h('div', { class: 'chip-line' + (scroll ? ' scroll' : '') }, buttons);
  if (scroll && picked) requestAnimationFrame(() => {
    const chosen = buttons.find(b => b.dataset.value === picked);
    line.scrollLeft = Math.max(0, chosen.offsetLeft - line.offsetLeft - 40);
  });
  return h('div', { class: 'chip-field', id, role: 'group', 'aria-label': label },
    h('span', { class: 'field-label' }, label), line, hint ? h('span', { class: 'hint' }, hint) : null);
}

function setDetail(ident, key, value) {
  ident.details = { ...ident.details, [key]: value };
  ident.fieldSource = { ...ident.fieldSource, [key]: 'user' };
  ident.detailConflicts = (ident.detailConflicts || []).filter(k => k !== key);
}

// Uden stand stopper alle salgssider. Appen sætter derfor sit bedste bud, som sælgeren ser og kan ændre på kortet.
// Den skriver aldrig "Ny" eller "Defekt" selv: det første er et løfte til køberen, det andet fjerner prisen.
function suggestStand(ident) {
  if ((state.stand && state.stand !== state.standGuess) || ident.stand_gaet === 'defekt') return;
  state.standGuess = { ny: 'Som ny', 'som ny': 'Som ny', slidt: 'Brugt, slidt' }[ident.stand_gaet] || 'Brugt, god stand';
  state.stand = state.standGuess;
}

const standChips = ident => chipRow({
  id: 'c-stand', label: 'Stand', options: STAND.filter(Boolean), value: state.stand, suggestion: ident.stand_gaet,
  onPick: value => { state.stand = value; saveDraftForm(); },
  hint: state.stand ? (state.stand === state.standGuess ? 'Mit bedste bud. Tryk på en anden, hvis den er forkert.' : '')
    : ident.stand_gaet ? 'Billedet ligner “' + ident.stand_gaet + '”. Du bestemmer.' : 'Vælg stand. Så udfylder jeg den overalt.',
});

function wearChips(ident) {
  if (!Clothing.isWear(ident)) return [];
  const { size, gender } = ident.details || {};
  const read = ident.fieldSource?.size === 'label' && size;
  const conflict = ident.detailConflicts?.includes('size') ? ident.detailConflictOptions?.size || [] : [];
  return [
    Clothing.needsSize(ident) ? chipRow({ id: 'c-size', label: 'Størrelse', scroll: true, options: [...new Set([...conflict, ...Clothing.sizes(ident)])], value: size,
      suggestion: ident.suggestedSize, onPick: value => setDetail(ident, 'size', value),
      hint: conflict.length ? 'Mærkaterne viser ' + conflict.join(' og ') + '. Vælg den rigtige.' : read ? 'Læst på mærkaten. Tjek den.' : '' }) : null,
    chipRow({ id: 'c-gender', label: 'Til', scroll: true, options: Clothing.GENDERS, value: gender,
      onPick: value => { setDetail(ident, 'gender', value); render(); } }),
    chipRow({ id: 'c-colour-chips', label: 'Farve', scroll: true, options: Clothing.COLOURS, value: ident.observedColour,
      onPick: value => { ident.observedColour = value; ident.colourEdited = true; } }),
  ].filter(Boolean);
}

// Skal sælgeren tage stilling til noget, åbnes rettelserne fra start. Ellers er kortet nok.
function needsAttention(ident) {
  return !!(ident.modelUnverified || ident.brandConflict || ident.detailConflicts?.length || ident.nameUnknown ||
    ident.lowResolutionLabel || ident.itemType === 'vehicle' || state.photosDirty || !ident.vare ||
    (ident.brandSuggestion && !Clothing.isWear(ident)));
}

const confirmName = ident => ident.titleEdited && !Clothing.isWear(ident) ? ident.vare : danishTitle(ident) || 'Ukendt vare';
// Det, kortet allerede spørger om, skal der ikke spørges om igen.
const askable = ident => (ident.missing || []).filter(q => !(Clothing.isWear(ident) && /størrelse|mærke|farve|stand|materiale/i.test(q)));

function readWearLabel(ident, lines) {
  const cloth = Clothing.material(lines);
  if (cloth && !ident.details.material) { ident.details.material = cloth; ident.fieldSource.material = 'label'; }
  const gender = !ident.details.gender && Clothing.genderHint(lines.map(l => l.text), ident);
  if (gender) { ident.details.gender = gender; ident.fieldSource.gender = 'ai'; }
  const size = Clothing.labelSize(lines, ident);
  if (size && !ident.details.size && !ident.detailConflicts.includes('size')) { ident.details.size = size; ident.fieldSource.size = 'label'; }
  if (ident.maerke || ident.brandSuggestion) return;
  const found = Clothing.brand(lines, []);
  if (found.printed) { ident.maerke = found.printed; ident.fieldSource.brand = 'label'; } else ident.brandSuggestion = found.suggestion || '';
}

/* ---------- husk trinnet ---------- */
function saveStep() {
  if (!account.active || !['home', 'confirm', 'result'].includes(screen)) return;
  const step = screen === 'confirm' && state.pendingIdent ? { screen, ident: state.pendingIdent }
    : screen === 'result' && state.result && state.photosFor === state.result.id ? { screen, id: state.result.id } : null;
  LS.set('sr.step', step);
}
function restoreStep(owner) {
  const step = LS.get('sr.step', null);
  if (!step || account.id !== owner || screen !== 'home' || running || showMarkets || !onboarded || !state.photos.length) return;
  if (step.screen === 'confirm' && step.ident && typeof step.ident === 'object' && step.ident.itemType) {
    state.pendingIdent = step.ident;
    return go('confirm');
  }
  const saved = step.screen === 'result' && history.find(item => item.id === step.id);
  if (!saved) return;
  state.photosFor = saved.id;
  openHistory(saved.id);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveStep(); });
window.addEventListener('pagehide', () => saveStep());
