const O = require('../../www/ocr.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const L = (...t) => t.map((text) => ({ text }));
ok(O.findCode('AT-FS750/48', L('Allied Telesis', 'Model: AT-FS750/48')).status === 'exact', 'eksakt modelnummer fundet');
let cf = O.findCode('AT-FS750/48', L('M0del AT-FS75O/48'));
ok(cf.status === 'confusable' && cf.match === 'AT-FS75O/48', 'O/0-forskel er IKKE eksakt; mærkatens tekst bevares (' + cf.match + ')');
cf = O.findCode('A0B128', L('MODEL AOB128'));
ok(cf.status === 'confusable' && cf.match === 'AOB128', 'Codex-case A0B128 vs AOB128 → confusable, ikke exact');
const c = O.findCode('EY1DD2', L('Panasonic', 'EY1DD3 Li-ion'));
ok(c.status === 'close' && c.match === 'EY1DD3', 'ét tegn forkert → mærkatens stavemåde (' + c.match + ')');
ok(O.findCode('XR-500', L('Panasonic', 'EY1DD2')).status === 'none', 'opdigtet model findes ikke');
ok(O.findCode('A1', L('A2')).status === 'none', 'korte koder kræver eksakt match');
ok(O.modelFromLabels(L('Input 100-240V', 'Model No. EY1DD2', 'Made in Japan')) === 'EY1DD2', 'læser "Model No." fra mærkat');
ok(O.modelFromLabels(L('Type: WM14N2G0DN')) === 'WM14N2G0DN', 'læser "Type:" fra mærkat');
ok(O.modelFromLabels(L('Size M', '100% cotton', 'Made 2019')) === '', 'opfinder ikke model på tøjmærke');
ok(O.modelFromLabels(L('Model: 2019')) === '', 'et årstal er ikke et modelnummer');
// verify
const base = () => ({ model: 'EY1DD2', maerke: 'Panasonic', vare: 'Panasonic EY1DD2 boremaskine', product: 'Panasonic EY1DD2', searchQuery: 'Panasonic EY1DD2', searchQueryDa: 'Panasonic EY1DD2', modelOnLabel: true });
let v = O.verify(base(), { lines: L('PANASONIC', 'EY1DD3 14.4V'), engine: 't' });
ok(v.model === 'EY1DD3' && v.searchQuery === 'Panasonic EY1DD3' && v.modelCorrectedFrom === 'EY1DD2' && v.modelUnverified === true, 'nær-match: bruger mærkatens stavemåde, men kræver tjek (kan være anden variant)');
v = O.verify(base(), { lines: L('PANASONIC', 'Li-ion 16V'), engine: 't' });
ok(v.modelUnverified === true && v.model === 'EY1DD2', 'model ikke på mærkat → beholdes, men skal tjekkes');
ok(v.fieldSource.brand === 'label', 'mærke bekræftet på mærkat');
v = O.verify({ model: '', maerke: 'Bosch', vare: 'vaskemaskine', searchQuery: 'Bosch washing machine', searchQueryDa: 'Bosch vaskemaskine' }, { lines: L('BOSCH', 'Type: WAN28208DN', 'E-Nr. 123') });
ok(v.model === 'WAN28208DN' && v.searchQuery === 'Bosch WAN28208DN' && v.modelFromOcr && v.modelUnverified === true, 'finder model på typeskilt, når AI ikke så den – men kræver tjek (kun én læser)');
v = O.verify(base(), null);
ok(v.modelUnverified === false && v.fieldSource.model === 'ai', 'uden tekstlæser: falder tilbage til AI\'ens egen læsning');
v = O.verify({ model: 'X', modelOnLabel: false }, null);
ok(v.modelUnverified === true, 'uden tekstlæser og uden label-tekst: skal tjekkes');
const reg = O.labelRegion({ images: [{ w: 2000, h: 2600, lines: [{ text: 'Model: AT-FS750/48', box: [600, 900, 500, 60] }, { text: 'S/N A12345', box: [600, 980, 300, 50] }] }] });
ok(reg && reg.img === 0 && reg.w < 1000 && reg.x < 600, 'finder mærkat-område til skarpt udsnit');
ok(O.evidence(L('Allied Telesis', 'AT-FS750/48', 'AT-FS750/48', 'CE')).split('\n')[0] === 'AT-FS750/48', 'koder først, uden dubletter');
// Codex-review: afkortede koder må ikke tælle som eksakte
let tr = O.findCode('AT-FS750/4', L('Model AT-FS750/48'));
ok(tr.status === 'close' && tr.match === 'AT-FS750/48', 'afkortet "AT-FS750/4" rettes til hele koden fra mærkaten (' + tr.status + ' ' + tr.match + ')');
ok(O.findCode('A1', L('Serial: XA123456')).status === 'none', '"A1" findes ikke inde i et serienummer');
ok(O.findCode('FS750', L('AT-FS750/48')).status !== 'exact', 'del af en modelkode tæller ikke som eksakt match');
ok(O.findCode('AT-FS750/48', L('Model:AT-FS750/48,')).status === 'exact', 'kode med tegnsætning omkring findes');
v = O.verify({ model: 'AT-FS750/4', maerke: 'Allied Telesis', vare: 'Allied Telesis AT-FS750/4', product: '', searchQuery: 'Allied Telesis AT-FS750/4', searchQueryDa: 'x' }, { lines: L('Model AT-FS750/48') });
ok(v.model === 'AT-FS750/48' && v.searchQuery === 'Allied Telesis AT-FS750/48' && v.modelUnverified === true, 'afkortet model: mærkatens version vises, brugeren bekræfter');
v = O.verify({ model: 'AT-FS750/48', vare: '', searchQuery: '', searchQueryDa: '' }, { lines: L('Model AT-FS750/48') });
ok(v.modelUnverified === false && v.fieldSource.model === 'label', 'tegn-for-tegn ens → kører automatisk videre');
// Private numre (serie-, IMEI- og MAC-numre) må aldrig nå AI'en eller annoncen, uanset stavemåde.
const priv = O.evidence(L('Huawei HG8245H', 'SN: 2131ABC12345', 'IMEI1: 356938035643809', 'Serienr. 77812XQ', 'Ser. No. Q2X99881', 'MAC ID: 00:1A:2B:3C:4D:5E', 'S/N A9988776'), 600);
const leaked = ['2131ABC12345', '356938035643809', '77812XQ', 'Q2X99881', '00:1A:2B', 'A9988776'].filter((x) => priv.includes(x));
ok(leaked.length === 0 && priv.includes('HG8245H'), 'serie-, IMEI- og MAC-numre fjernes, modellen bevares (lækket: ' + JSON.stringify(leaked) + ')');
ok(O.evidence(L('Apple Mac mini M2'), 600).includes('Mac mini M2'), '"Mac mini" er et produktnavn, ikke en MAC-adresse');
const keep = O.evidence(L('WD Black SN 850X NVMe', 'Siemens iQ300 SN 236 I17IE', 'Lego Serie nr. 21 minifigurer'), 600);
ok(keep.includes('SN 850X') && keep.includes('SN 236') && keep.includes('Serie nr. 21'), 'modelnavne med "SN"/"Serie nr." og et kort tal bevares: ' + JSON.stringify(keep));
v = O.verify({ model: '2131ABC12345', maerke: 'Huawei', vare: 'Huawei router', searchQuery: 'Huawei 2131ABC12345', searchQueryDa: 'Huawei router' }, { lines: L('Huawei', 'SN: 2131ABC12345') });
ok(v.model !== '2131ABC12345' && v.modelRejected === '2131ABC12345' && v.modelUnverified === true, 'et serienummer ("SN:") godtages ikke som modelnummer');
// Review: tegnsætning foran etiketten, ingen kolon, delte numre og MAC/IMEI uden etiket må heller ikke lække.
const leakCases = [
  ['Model X123 (S/N: A9988776)', 'A9988776'], ['P/N:123;S/N:45678901', '45678901'], ['Model X123|SN:2131ABC12345', '2131ABC12345'],
  ['*S/N: A9988776*', 'A9988776'], ['S/N2131ABC12345', '2131ABC12345'], ['S/N - A9988776', 'A9988776'],
  ['S/N 1234 5678 9012', '5678'], ['Serial No 1234 5678', '5678'], ['MAC 00:1A:2B:3C:4D:5E', '4D:5E'],
  ['Wi-Fi MAC 00:1A:2B:3C:4D:5E', '4D:5E'], ['WAN MAC 001A2B3C4D5E', '3C4D5E'], ['MAC-adresse: 00-1A-2B-3C-4D-5E', '4D-5E'],
  ['IMEI/MEID 356938035643809', '356938035643809'], ['Router 00:1A:2B:3C:4D:5E', '4D:5E'], ['Telefon 356938035643809', '356938035643809'],
  ['SN 1234567', '1234567'], ['SN 1234 5678', '5678'], ['Serienummer A1', 'A1'],
];
const leaks = leakCases.filter(([text, secret]) => O.evidence(L(text), 600).includes(secret)).map(([text]) => text);
ok(leaks.length === 0, 'ingen serie-/MAC-/IMEI-numre lækker ved tegnsætning, bindestreg eller delte numre (lækket: ' + JSON.stringify(leaks) + ')');
const keep2 = O.evidence(L('Siemens SN 23HI60CE opvaskemaskine', 'USB Serial adapter', 'Apple MacBook Air', 'P/N:123'), 600);
ok(['SN 23HI60CE', 'USB Serial adapter', 'MacBook Air', 'P/N:123'].every((s) => keep2.includes(s)), 'modelnumre og produktnavne bevares: ' + JSON.stringify(keep2));
v = O.verify({ model: 'A9988776', maerke: 'Acme', vare: 'Acme router', searchQuery: 'Acme A9988776', searchQueryDa: 'Acme router' }, { lines: L('Model X123 (S/N: A9988776)') });
ok(v.modelRejected === 'A9988776' && v.model !== 'A9988776', 'serienummer i parentes godtages ikke som modelnummer');
v = O.verify({ model: 'X123', maerke: 'Acme', vare: 'Acme X123', searchQuery: 'Acme X123', searchQueryDa: 'Acme X123' }, { lines: [{ text: 'Model X123', img: 0 }, { text: 'S/N: A9988776', img: 0 }, { text: 'MAC 00:1A:2B:3C:4D:5E', img: 1 }] });
const stored = JSON.stringify(v.ocr.byImage);
ok(!stored.includes('A9988776') && !stored.includes('4D:5E') && stored.includes('Model X123'), 'den gemte tekst pr. billede indeholder ingen private numre: ' + stored);
ok(typeof O.isPrivate === 'function' && O.isPrivate('Serienummer: ABC123') && O.isPrivate('IMEI 356938035643809') && !O.isPrivate('Lego Serie nr. 21') && !O.isPrivate('Passer til Mac mini') && !O.isPrivate('WD Black SN 850X'), 'isPrivate bruger de samme regler som tekstlæseren');
v = O.verify({ model: 'A3AX79BV8' }, { lines: L('Model: PC-4040', 'S/N:', 'A3AX79BV8') });
ok(v.model === 'PC-4040' && !JSON.stringify(v.ocr).includes('A3AX79BV8'), 'et serienummer på den næste OCR-linje gemmes ikke og vælges ikke som model');
ok(O.evidence([{ text: 'S/N:', img: 0 }, { text: 'AB9876', img: 1 }], 600).includes('AB9876'), 'en linje fra et andet foto bindes ikke til serielabelen');
console.log(`Resultat: ${pass} bestået, ${fail} fejlet`); process.exit(fail ? 1 : 0);
