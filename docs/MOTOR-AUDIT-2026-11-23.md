# Motor-audit: foto → identifikation → pris → opslag · 23. november 2026

Gennemgang af hele pipeline-koden i `www/` (app.js, market.js, ocr.js, local-prompts.js, publishers.js, account.js) og Android-broen (`LocalAiPlugin.kt`) med ejerens ønske for øje: **tag et billede → appen finder automatisk varen → søger lignende varer på markedspladser → beregner pris → brugeren trykker udgiv.**

Alt nedenstående er enten målt/verificeret her eller markeret som ikke-verificeret. Ingen tal er opfundet.

## Sådan virker motoren i dag (verificeret i kode + tests)

1. **Foto:** Op til 4 billeder, EXIF-rotation, 1024 px til vision + 2560 px til OCR (`addFiles`). Gemmes versioneret i IndexedDB med localStorage-reserve.
2. **Identifikation:** Lokal Gemma 4 (E4B/E2B) via LiteRT-LM eller sky-AI. Offline ML Kit-OCR læser mærkater; modelnumre kræver belæg på mærkaten (`Ocr.verify`, `applyLabelEvidence`). Klippede/ulæselige JSON-svar reddes (`salvageJson`) og prøves igen. Usikre varer stopper i en review-skærm (`needsCheck`) – bevidst: ingen blind gætning. Sikre varer kører automatisk videre.
3. **Prissøgning:** Lokal tilstand læser offentlige søgesider på eBay + DBA i telefonens usynlige WebView (`fetchPage`, 25 s timeout, login/robot-sider genkendes og springes over). Sky-tilstand bruger backend eller AI-websøgning. Sammenligninger matches på modelnummer eller ord (`makeMatcher`), tilbehør ("til/for") frasorteres, dubletter fjernes.
4. **Prisberegning:** `computeStats` – stand-pulje, solgte foretrækkes (≥3), IQR-outlierfilter (≥5), median/kvartiler/gennemsnit. Tre strategier (hurtigt/normalt/god tid) udfylder prisen automatisk. Gennemsnit vises alongside median.
5. **Annonce:** Danske kladder bygges deterministisk fra belagte fakta; engelsk/svensk via AI med stramme fakta-regler. Sælgerens redigeringer bevares ved regenerering.
6. **Opslag:** SaleGuard + feltvalidering (PR #44) → billedmoderation (kun sky) → salgssiden åbnes i app-vindue → formularen udfyldes, men **brugeren trykker selv Udgiv** (platformens krav og tillid). aldrig automatisk publicering.

## Fund og rettelser i denne PR

### F1 – Valutakurser var hardcodede og drev (rettet)
`DEFAULTS.rates` (USD 6,6 / NOK 0,63 …) blev brugt til at omregne sammenligninger til kroner og til eBay/Tradera-priser – uden dato eller opdatering. Målt mod ExchangeRate-API's åbne endpoint 23.11.2026: USD 6,81 (ca. 3 % afvigelse), **NOK 0,70 (ca. 11 % afvigelse)**, GBP 8,92 (ca. 2,6 %). Issue #1 kræver netop "currency FX with timestamp".
**Rettelse:** Nyt `www/fx.js` henter dagens kurser fra `open.er-api.com/v6/latest/DKK` (gratis, uden nøgle, CORS `*` verificeret; frankfurter.app blev fravalgt fordi det **ikke** sender CORS-headers). Kurser vendes om til DKK pr. enhed, gemmes med dato og kilde, højst ét kald pr. dag. Fejler kaldet, beholdes de indbyggede ca.-kurser, og resultatvisningen siger ærligt "ca.-kurser uden dato". Ingen persondata forlader telefonen ved kurshentning. Test: `tests/fx.test.js` (7) + browser-assert i claude-flow.

### F2 – GulogGratis blev ikke søgt, selvom Android tillod det (rettet)
`LocalAiPlugin.fetchPage` tillader allerede `guloggratis.dk` og `tradera.com`, men `market.js` søgte kun eBay + DBA. Færre sammenligninger → mere usikker pris, især for danske varer uden modelnummer.
**Verificeret 23.11.2026:** Offentlig søgning på `guloggratis.dk/kategori/q-<søgeord>` (også med `%20` for flere ord) returnerer server-renderede resultater; `robots.txt` siger `Allow: /`. Samme mønster som DBA: offentlig søgning i telefonens browser, login/robot-sider genkendes (`looksBlocked`), ingen omgåelse.
**Vigtig faldgrube fundet:** Søgesiden blander **kommercielle PriceRunner-kort med nypriser** (observeret op til 327.495,82 kr. for en plæneklipper) ind mellem private annoncer. De har ikke `/annonce/`-links. `parseGul` kræver annonce-link og frasorterer dem – ellers ville gennemsnitsprisen blive voldsomt fordrejet.
**Rettelse:** `parseGul` + søge-URL + tredje kilde i `research`; kilde-navne i fejlbesked og resultatlinje. Test: `tests/gul-market.test.js` (7, fixture afsat fra den observerede struktur med testdata) + opdateret e2e-assert (3 søgesider).

### F3 – Fejlbesked navngav kilder forkert (rettet)
`researchWithoutServer` kaldte alle ikke-eBay-kilder "DBA" i fejlbeskeden. Med tre kilder ville GulogGratis-fejl hedde DBA. Rettet til et rigtigt navne-map.

### F4 – 5-minutters timer blev ikke ryddet op ved AI-fejl (rettet)
`localAsk` clear'ede kun sin timeout ved succes. Ved fejl hang timeren i op til 5 minutter (resurse-spild, ingen brugerfejl). Ryddes nu i `finally`.

### F5 – Ingen retry ved netværksfejl i prissøgning (rettet)
Mobilnet er ustabilt; ét timeout tabte en hel kilde. `research()` prøver nu hver kilde én ekstra gang ved kastet fejl (700 ms pause). Login-/robot-sider retry'es **ikke** (de kræver brugerens egen handling – ingen omgåelse). Vedvarende fejl giver stadig pæn besked pr. kilde. Bemærk (review #47): en hentning kan dermed tage op til ca. 2× timeout (~50 s) i værste fald; kilderne kører parallelt, og dyb søgning viser progress. Test: 3 nye checks i `tests/lokal-flow/unit.js`.

### F6 – Kun ét manuelt søge-link (udvidet)
Resultatet havde kun "Søg selv på DBA". Nu er der manuelle links til **alle fire** platforme (DBA, GulogGratis, eBay, Tradera) med de rigtige søgeord. Det er brugerstyret handoff (brugeren åbner og søger selv) – også lovligt for Tradera, hvor automatiseret søgning er afvist (A2). Virker også når appen ikke kunne hente priser. Test: 3 nye e2e-asserts.

### F7 – Priser kunne ikke opdateres uden at køre hele flowet igen (tilføjet)
Ny knap **"Opdater priser"** på resultatet: henter aktuelle sammenligninger for samme vare uden ny AI-identifikation. Sælgerens valgte pris, strategi og redigerede annoncetekst bevares; det nye prisleje vises, og strategiknapperne kan anvende det. Fejler opdateringen, beholdes de seneste hentede priser med ærlig besked. Test: ny browser-regression (ingen nye AI-kald, pris og redigering bevaret).

### F8 – Priser fra sider, der ikke må scrapes, kunne ikke bruges (tilføjet)
Ejerens ønske: priser fra eBay, DBA, GulogGratis, Tradera og andre salgssider. Tradera m.fl. forbyder automatisk søgning (A2), så den lovlige vej er **brugerens egne observationer**: Nyt **"Tilføj sammenligning fra en anden side"** – brugeren finder varen via de manuelle søge-links (Tradera, Vinted, Facebook …), indtaster titel, pris, valuta, kilde og evt. https-link. Indtastningen markeres **"Manuelt tilføjet"**, tæller med i prislejet på samme vilkår som andre comps og indgår i annonce-ordforrådet ved regenerering. Validering: titel påkrævet, pris > 0, link skal være https. Stand sættes til sælgerens egen stand (`r.target`), så sammenligningen altid tæller med (review #47). **Manuelle sammenligninger bevares ved både "Opdater priser" og "Søg dybt"** (review #47: de filtreres fra og lægges forrest i `dedupComps`). Test: browser-regressions for tilføjelse, ugyldig pris, og overlevelse ved begge knapper.

### F9 – Dyb søgning: "tag god tid" for bedre hit (tilføjet)
Ny knap **"Søg dybt – grundig søgning"**: kører op til 3 søgeords-varianter (søgeord, dansk søgeord, modelnummer) på tværs af alle tre kilder, runde for runde med progress-toast. Længere timeout (35 s) og settle-tid (2,5 s) pr. side. Resultaterne dubletfiltreres på tværs af runder (`Market.dedupComps`, samme regler som F3/A3), kildetal summeres, og de brugte søgeord vises ærligt ("Dyb søgning brugte: …"). Sælgerens valgte pris og redigeringer bevares; ingen ny AI-identifikation. Test: ny browser-regression (≥2 runder × 3 kilder, dubletter tæller kun én gang, ingen nye AI-kald, pris bevaret).

## Fund uden rettelse i denne PR (anbefalinger, prioriteret)

- **A1 – Solgte priser fra eBay: BLOKERET af sikkerhedskontrol (23.11.2026).** Den offentlige sold-søgning (`LH_Sold=1&LH_Complete=1`) gav HTTP 403 ved direkte hentning og "Security Measure"-side i ejerens egen browser. Ingen omgåelse forsøgt (regel 5). Parseren kan ikke skrives uden verificeret sidestruktur. Næste skridt: ejer gennemfører sikkerhedskontrollen i browseren, eller en fysisk telefon-test viser om appens WebView møder samme kontrol (looksBlocked fanger den pænt). Indtil da: kun udbudspriser, som appen allerede mærker ærligt.
- **A2 – Tradera som priskilde: AFVIST af compliance-hensyn (23.11.2026).** Traderas robots.txt siger eksplicit `Disallow: /search?*` og blokerer desuden AI-crawlere (Bytespider, PerplexityBot, CCBot m.fl.) fra hele sitet. Automatiseret prishentning fra søgningen ville være i strid med platformens udtrykte vilkår (regel 5). Derfor implementeres `parseTradera` **ikke**, selvom Android-broens allowlist allerede tillader tradera.com (den er tiltænkt den brugerstyrede udgivelses-flow, som er lovlig manuel handoff). Strukturen blev verificeret live (SSR, `data-item-card-id`, SEK-priser), men bruges ikke. DBA's robots.txt forbyder derimod ikke den brugte søgesti, og GulogGratis siger `Allow: /` – de eksisterende og nye kilder er i orden.
- **A3 – Dubletfiltrering på tværs af kilder: IMPLEMENTERET i denne PR.** Samme vare annonceret på flere platforme med samme titel+pris+valuta tæller nu kun én gang. Ens annoncer fra samme kilde beholdes (reelle separate udbud, fx flere stk. hos samme forhandler). 3 nye checks i `tests/lokal-flow/unit.js`.
- **A4 – GulogGratis har forhandler-annoncer blandt private** (fx møbelbutikker). De er legitime udbud, men stand/nypris kan afvige. GG har et "Privat/Forhandler"-filter i UI'et; URL-parameteren er ikke verificeret – gættet ikke.
- **A5 – Publishers (formularudfyldere) kan ikke verificeres her.** DOM-selektorer på DBA/eBay/GG/Tradera kræver login og levende sider; ingen omgåelse tilladt. Bør testes fysisk af orkestrator/Lennart ved hver release. Banneret siger allerede ærligt "Udfyld resten selv", hvis formularen ikke findes.
- **A6 – Køretøjer:** tekst+pris kopieres, men DBA Motor/Bilbasen udfyldes ikke (bevidst, dokumenteret i appen). Kræver særskilt adapter og verifikation.
- **A7 – Visuel billedsøgning** kræver backend (Codex PR2). Ikke en del af lokal tilstand.
- **A8 – Gennemsnit vs. median:** Appen viser begge og bruger median/kvartiler til strategier (mere robust mod outliers end rent gennemsnit). Ejerens "gennemsnitlig pris" er dermed dækket – men ordet "gennemsnit" kunne fremhæves tydeligere i UI hvis ønsket.

## Bevaret
Alle eksisterende funktioner, UI, modeller, prompts og integrationer er urørt. Nye kurser erstatter kun fallback-tal når de faktisk hentes; søgning tilføjer en kilde og fjerner ingen. Eksisterende prisasserts i e2e er uændrede (tests bruger et deterministisk kurssvar svarende til fallback).

## Testet (faktisk kørt, Node 24, Windows, fra worktree-roden)
- `npm ci`: 101 pakker, 0 sårbarheder.
- `node --test tests/fx.test.js`: 7/7 bestået.
- `node --test tests/gul-market.test.js`: 7/7 bestået.
- `npm test`: exit 0. Unit: 27 + 24 + sale-guard + 7 + 6 + 18 + 7 + 7 = 96 kontroller bestået, 0 fejlet. E2e: 107 + 21 + 58 + 12 = 198 bestået, 0 fejlet (heri nye FX-, GulogGratis-, dublet-, retry-, link-, "Opdater priser"-, manuel-sammenligning- og dyb-søgning-asserts).
- `node tools/verify-android-variants.mjs`: 7/7 PASS.
- Android-build og fysisk telefon-test er ikke kørt her (CI bygger aisalg test ved merge; orkestratorer leverer APK).

## Begrænsninger
- Kurser er dagens referencekurser, ikke real-time; weekend/helligdage giver ældre dato (vises ærligt).
- GulogGratis-parseren er afsat fra én offentlig søgning 23.11.2026; DOM-drift kan ske (samme risiko som DBA/eBay). Fejl fanges af `looksBlocked`/tomt resultat og degraderer pænt.
- Ingen af ændringerne er testet på fysisk Android-enhed endnu.
