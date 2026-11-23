# Feltvalidering før opslag · 23. november 2026

## Hvad og hvorfor
Sælgerens egne redigeringer af annoncekladden blev ikke valideret, før salgssiden blev åbnet. Tegntælleren markerede en overskrift over platformens grænse, men `publish()` blokerede ikke; tom overskrift eller beskrivelse slap igennem; prisen blev kun tjekket på "er den sat". Resultatet: salgssiden kunne åbne med en kladde, platformen alligevel afviser.

Nu validerer `www/listing-validate.js` felterne deterministisk pr. platform, efter SaleGuard og før salgssiden åbnes. Fejl blokerer med en dansk besked, der nævner platform og felt. Sælgerens tekst ændres aldrig, og brugeren kontrollerer og udgiver stadig selv annoncen på salgssiden.

## Regler
| Felt | Regel | Besked (dansk) |
| --- | --- | --- |
| Overskrift | Ikke tom (efter trim) | "Overskriften er tom. Skriv en kort titel på varen." |
| Overskrift | Højst platformens `maxTitle` | "Overskriften er N tegn – max M. Forkort titlen." |
| Beskrivelse | Ikke tom (efter trim) | "Beskrivelsen er tom. Fortæl lidt om varen, før du opretter opslaget." |
| Pris | Positivt, helt antal kroner | "Prisen skal være et positivt, helt antal kroner." |
| Pris mangler/0 | Samme ordlyd som appen hidtil har brugt | "Skriv en pris på prisskiltet først." |

- Tegngrænserne er appens **eksisterende** `PLATFORMS`-værdier: DBA 60, GulogGratis 60, eBay 80, Tradera 80. De er ikke genverificeret mod live platforme.
- Tegn tælles som JS-strenglængde, præcis som appens eksisterende tegntæller.
- Køretøjer (`itemType === 'vehicle'`) kopieres som tekst uden priskrav, præcis som før; overskrift og beskrivelse valideres dog nu også der.
- SaleGuard (sikkerhed/kategori) kører først og er uændret. Eksisterende tjek i `publish()` (pris til stede, billeder, samtykke, billedmoderation) er bevaret.

## Filer
- `www/listing-validate.js` (nyt modul, samme IIFE-mønster som `sale-guard.js`, kan køres i Node-tests).
- `www/index.html`: loader modulet efter sale-guard.js.
- `www/app.js`: validering i `publish()` pr. platform; fejl viser toast med platformnavn + besked og åbner ikke salgssiden.
- `tests/listing-validate.test.js`: 15 unit-tests (grænser, tomme felter, prisgyldighed, køretøjs-undtagelse, ingen mutation, danske beskeder).
- `tests/photo-to-draft.test.js`: +1 browser-regression (61-tegns DBA-titel og tom beskrivelse blokerer; gyldige felter åbner salgssiden som før).
- `package.json`: ny unit-test i `test:unit`. `.github/workflows/smart-listing-checks.yml`: syntakstjek + testkørsel for de nye filer.

## Testet (faktisk kørt, Node 24, Windows, fra repoets rod)
- `npm ci`: 101 pakker, 0 sårbarheder.
- `npm test`: exit 0. Unit: 21 + 24 + 7 + 18 + 15 bestået, 0 fejlet. E2e: 104 + 21 + 57 + 10 bestået, 0 fejlet (heri den nye browser-regression).
- `node tools/verify-android-variants.mjs`: 7/7 PASS.
- Android-build og fysisk telefon-test er **ikke** kørt her. CI bygger **aisalg test** ved merge til develop; kun orkestratorerne bygger og leverer APK'er.

## Begrænsninger
- Valideringen er et ekstra værn, ikke en erstatning for platformens egen validering; platforme kan have yderligere krav (kategori, billeder, fragt), som ikke tjekkes her.
- Tegntælling med JS-strenglængde kan afvige fra platformens optælling ved fx emoji.
- Ingen advarsler (warnings) endnu – feltet findes i modulets svar, men bruges ikke. Kun klare fejl blokerer.
- Testene bruger fixtures og testdata, ikke rigtige salgssider eller betalinger.

## Risiko og rollback
Lav risiko: additivt modul og få linjer i `publish()`. Rollback uden force-push: revert af merge-commit via PR til develop (se `docs/WORKFLOW-AND-ROLLBACK.md`).
