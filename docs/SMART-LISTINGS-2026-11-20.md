# Smart salgsflow – ændringer og resterende integration

Status: arbejdsbranch, endnu ikke verificeret på fysisk Android-enhed. Eksisterende to lokale modeller, offline OCR, prislogik, platformindstillinger og manuel udgivelse er bevaret.

## Faktiske ændringer
- Lokal billed-AI bliver bedt om at markere klart forbudte motiver; `www/sale-guard.js` afviser eksplicitte safety-flags og tydelige produktindikatorer før research. Samme regel tjekkes igen før åbning af udgiver. Dette er ikke en certificeret foto-moderator, og både falske positiver og falske negativer er mulige.
- Auto-genererede tøj- og skoannoncer renses for irrelevante linjer om kabler, opladere, batterier mv. AI-prompten gøres kategorispecifik. Brugerens egne ændringer overskrives ikke.
- Modelvalg/engangsdownload får kort forklaring: gratis model i privat app-lager, brug af egne valgte varebilleder, internet til prissøgning, første login hos platforme.
- Formular-JavaScript køres kun på den oprindeligt valgte salgsplatforms HTTPS-host; ikke på eksterne login- eller betalingsomdirigeringer.
- Eksisterende OCR/modelnummerkontrol og manuel udgivelse er bevaret. En platform kan fortsat kræve 2FA/nyt login, når cookien udløber.
- Testfil: `node tests/lokal-flow/sale-guard-unit.js`. GitHub Actions checker JS-syntaks og guardcases. Android-native build og end-to-end-test på S24 Ultra mangler.

## Ægte billedsøgning er IKKE implementeret endnu
Den eksisterende `www/market.js` laver tekstbaseret søgning med mærke, type og evt. model. En model-løs vare kan derfor stadig få sammenligninger, men disse er ikke verificeret via visuel lighed.

For at lave egentlig omvendt billedsøgning uden skjulte brugerbetalinger eller API-nøgler i APK'en skal vi bruge en serveradapter med tilladt API-adgang (fx Google Cloud Vision `WEB_DETECTION`; det er ikke det samme som Google Lens), fuld priskontrol og brugersamtykke, før fotos forlader telefonen.

Foreslået flow ved ukendt model:
1. AI og offline OCR forsøger sikker identifikation og kategorisering.
2. Hvis ingen model er bekræftet: tilvalgt billedsøgning gennem backend, kun hvis brugeren har accepteret upload til denne specifikke tjeneste.
3. Find kildesider for visuelt lignende varer. Tag ikke visuel lighed som bevis for identisk model, størrelse eller materiale. Sammenlign kategori, mærke, OCR og væsentlige variationer.
4. Brug kun verificerede annoncelinks/dato/priser, og vis om data er aktivt udbud eller dokumenteret solgt.
5. Lær formulering/produktterminologi fra titler, men kopiér ikke tekst, fotos eller uprøvede påstande. Ved for få sikre match: "Usikkert prisforslag" eller spørg om nærbillede.

## Login og privatliv
Brugeren logger selv ind på platformens side. Salgsrobotten implementerer ikke egen lagring af platform-login eller adgangskoder. WebView og platformen kan opbevare sessionscookies for at huske login; dette er forskelligt fra at lagre et password. Der er ikke garanti for altid at være logget ind, og det er ikke det samme som officiel publicerings-API-adgang. Bevar brugerens endelige godkendelse, også efter automatisk formularudfyldning.
