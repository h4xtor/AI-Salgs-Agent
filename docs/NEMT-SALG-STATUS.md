# Nemt salg: status, opsætning og prøvekørsel

Gælder branchen `claude/nemt-salg`, der bygger på `test/vision-stable` (Vision Test 18). Kilder: PR #91 og #92 er flettet ind. Idéen om at filtrere tilbehør kommer fra PR #83 og er skrevet på ny.

## Salgssider

| Side | Udfyldning | Login | Priser | Kendte grænser |
|---|---|---|---|---|
| DBA | Appens eget vindue | Tjekkes usynligt højst én gang i døgnet | Annoncepriser, 10 % trukket fra | Pakkestørrelse vælges. Fragtfirma (DAO) vælger sælgeren selv, for knappen er ikke verificeret. |
| GulogGratis | Appens eget vindue | Som DBA | Annoncepriser, 10 % trukket fra | Kategori kan være et gæt og vises gult. |
| Facebook Marketplace | Appens eget vindue | Som DBA | Ingen automatisk prissøgning | Kun link til egen søgning. |
| eBay | Appens eget vindue | Som DBA | Varer til salg, 10 % trukket fra. Solgte varer, når eBay viser dem uden login | "Best offer accepted" tæller ikke som salgspris. |
| Tradera | Officielt API; browser som reserve | API-login. Google-login i browseren kan ikke tjekkes og vises gult | Solgte varer med slutpris og "Köp nu" | Login via API mangler en vellykket prøve. |

eBay, DBA og GulogGratis læses som almindelige websider på telefonen. Det er samme metode og samme risiko i forhold til sidernes vilkår som før. Beder en side om robot-tjek, stopper søgningen dér, og appen omgår det ikke.

## Hvad er nyt, og hvad er bevaret

- Bevaret: Vision-relæ, lokal model, OCR, valutakurser, felter pr. salgsside, historik og gemte kladder. Gamle varer kan åbnes uden ændringer.
- Nye filer: `photo-flow.js`, `confirm-card.js`, `clothing.js`, `price-filter.js`, `parcel.js`, `login-check.js`, `dba-categories.js`.
- Appen trykker aldrig Udgiv på en salgsside. Eneste undtagelse er sælgerens eget tryk på **Udgiv på Tradera** i appen.

## Test-APK 24 på Galaxy S24 Ultra, 23. december 2026

- GulogGratis og Facebook åbner direkte på loginformularen (adressen for "opret annonce").
- Appen vælger altid kun nødvendige cookies. Valget er fjernet fra opsætningen. Prøvet i en tom browserprofil på telefonen for GulogGratis, Facebook, DBA og Tradera. eBay er kun prøvet i en computerbrowser.
- Google Lens-knappen er fjernet.
- "Telefonens adgang til billedsøgning skal fornyes" betyder, at telefonens offentlige nøgle mangler i tabellen `devices` (se `VISION-A36.md`). Det sker på en ny telefon og efter afinstallation. En opdatering bevarer nøglen.

## Bedre varegenkendelse, Test-APK 25

- Kender Google ikke varen, eller er svaret usikkert, kigger telefonens egen Gemma-model på fotoet (`secondLook` i `www/app.js`). Det kræver, at modellen er hentet.
- Vision-serveren sender nu `hints`: Googles forslag uanset score og sidetitler. De er støtteord til Gemma og aldrig et facit. Samme ene opslag som før. Serverversion `7aa57c89`, forrige version `747d9ca4`.
- Målt på S24 med to fotos af tre udskårne træaber: før gav appen op med "chainsaw carving", nu "træfigurer af aber" på 35 sekunder. Det er én vare og ikke en samlet måling.

## Færre manuelle trin, Test-APK 27

Gennemgået på S24 den 23. december 2026 med tre udskårne træaber. Intet blev udgivet.

- **Stand** foreslås på kortet "Er det din vare?" (`suggestStand`), ellers stopper alle salgssider. Appen vælger aldrig selv "Ny" eller "Defekt".
- **Kategori** vælges på GulogGratis, eBay og Facebook ud fra varens hovedord (`closest` i `www/publishers.js`). Ligner intet, tages sidens øverste forslag og vises som "mit bedste gæt". Reservedele og tilbehør vælges aldrig.
- **Pakken** sættes uden spørgsmål, når AI'en har skønnet mål og vægt. Skønnet fejlede før hver gang, fordi modellen udelader ordet "Size:". Møbler og ukendte mål spørger stadig.
- **Spørgsmålet "Må jeg spørge om én ting?"** popper ikke længere op. Det ligger under "Ret eller tilføj oplysninger".
- **GulogGratis** sender sælgeren til en reklame for betalt fremhævning efter "Opret annonce" (`/annonce/fremhaev/<id>?isNew=true`). Appen lukker vinduet dér, markerer varen som udgivet og går til næste side.
- **eBay** når nu hele annoncen: "Continue to listing" trykkes igen, hvis siden overhører det, og beskrivelsen gemmes ved `focusout`.

## De 12 onde tests

| # | Situation | Status |
|---|---|---|
| 1 | To fotos: stopper og spørger | Automatisk test |
| 2 | Samme foto igen: ingen ekstra opslag | Automatisk test |
| 3 | 80 % og 100 % af 900 opslag | Automatisk test. Optællingen kræver, at Vision-serveren opdateres |
| 4 | Én side logget ud | Automatisk test med efterlignet svar |
| 5 | Login eller 2FA udløber undervejs | Kladden er gemt. Skal prøves på telefon |
| 6 | Cover eller tom æske prissættes ikke som varen | Automatisk test |
| 7 | En side blokerer | Automatisk test for prissøgning. Formularer skal prøves på telefon |
| 8 | To prisgrupper giver advarsel | Automatisk test |
| 9 | `1.250` og `1250.00` | Automatisk test |
| 10 | Tradera har travlt eller afviser login | Automatisk test |
| 11 | Ingen falske flueben | Automatisk test. Rigtige formularer skal prøves på telefon |
| 12 | Dobbelt tryk eller dobbelt annonce | Automatisk test. Uden for Tradera kan appen kun spørge, for den kan ikke se, om du trykkede Udgiv |

## Nøgler og indstillinger

Ingen af dem må ligge i Git, chat eller logs.

- Cloudflare, Vision-server: `VISION_KEY` (secret).
- Cloudflare, Tradera-server: `TRADERA_APP_KEY` (secret), `TRADERA_APP_ID`, `TRADERA_PUBLIC_KEY`.
- Android-byg: `salgsVisionRelay` (Gradle-egenskab, kun preview). Uden den kører appen kun lokalt.
- Claude/OpenRouter: valgfri egen nøgle under Indstillinger på telefonen.

## Prøvekørsel uden at udgive (DRY_RUN)

Appen har ingen særskilt `DRY_RUN`-variabel. Brug i stedet:

1. **Prøv uden upload** på skærmen "Hvor vil du sælge?". Hele flowet virker, men ingen salgsside åbnes.
2. Rigtig formular: tryk Upload, se tjeklisten, og luk med X. Der udgives kun, hvis du selv trykker Udgiv.
3. På computer: `npm ci`, `npm run test:unit`, `node --test tests/photo-to-draft.test.js`, `node tests/lokal-flow/local-mode-e2e.js`. Alt kører mod efterlignede sider.

## Fem faste testfotos

Tag dem én gang, og brug de samme hver gang.

1. **Kjole eller trøje med synligt mærke** (hel, bagside, nakkemærke). Forventet: mærke og størrelse aflæst, tre priser, lille pakke.
2. **Sneakers med størrelsesmærke i pløsen.** Forventet: EU-størrelse, ikke UK eller US.
3. **iPhone-cover alene.** Forventet: vises som cover, aldrig med pris som en telefon.
4. **Tom PlayStation-æske.** Forventet: du kan rette varen, og konsolpriser bruges ikke.
5. **Jakke og taske på samme billede.** Forventet: appen spørger, hvad du sælger, og tilbyder at klippe.

## Senere

Påmindelse om solgt (ikke hvor siden selv markerer det), forslag om lavere pris efter ca. en uge, stregkode, kort fotoguide med video, overblik over kommentarer, flere varer i træk og Tradera-salgspriser.

## Nyt design og priser pr. salgsside, Test-APK 38, 23. december 2026

- Appen hedder **AI Salgs Agent**, og testappen vises som **AI Salgs Agent test** på telefonen. Ældre dokumenter kalder den stadig "aisalg test". Pakkenavnene er de samme.
- Skærmene ligger nu i egne filer: `shell.js` (menu, trin og tilbage), `home-view.js`, `settings-view.js`, `result-view.js` og `opening.js`.
- Tilbage lukker aldrig appen. Svarer siden ikke, sendes appen i baggrunden.
- Er animationer slået fra i Android, vises åbningen uden bevægelse.
- Priser hentes fra DBA, GulogGratis, eBay, Tradera og Vinted og vises hver for sig. Nypris hentes fra PriceRunner-kortene på GulogGratis.
- Prisen bygger på danske annoncer, når der er mindst tre. Ellers bruges solgte varer, hvis der er mindst tre, og til sidst alle fund. Det erstatter "solgte priser først".
- RAM og drev sammenlignes på størrelse og type, når der er få annoncer med samme varenummer.
- Spillekonsoller får pris efter den dyre prisgruppe, fordi spil bærer konsollens navn. Andre varer med to prisgrupper spørger stadig sælgeren.
- Kendt grænse: "16GB 2x" læses som 32 GB.

Prøvet på Galaxy S24 Ultra: åbning, forside, annonceside, indstillinger, tilbage-knappen og prissøgning på fem varer. Ikke prøvet i det nye design: et foto hele vejen til en udfyldt annonce.

## Test-APK 40 (23.12.2026, S24)

- Prisen vælges med en skyder. Tilbage virker kun ved strøg fra skærmens venstre kant.
- Menuerne til selv at scanne og knappen "Kun på Facebook Marketplace" er fjernet. "Din annonce" vælges efter sprog.
- Flere fotos vises samlet for telefonens model. Ét løst ord fra Google godtages ikke uden støtte.
- GulogGratis: "Har du et minut?" og reklamer lukkes. Regninger, login og vinduer, sælgeren selv åbner, bliver stående. Kategorien ventes der op til 20 sekunder på.
- DBA: et sløret og et skarpt billede i samme felt tælles som ét foto.
- Fejler Tradera, kan rækken fortsætte til næste salgsside.

Kørt på S24 med tre fotos af et iFixit-sæt: Facebook, DBA, GulogGratis og eBay nåede 100 % uden udgivelse. Tradera er ikke afprøvet med login. Prisen på 300 kr. bygger på 5 DBA-annoncer for forskellige iFixit-sæt, ikke den præcise model.
