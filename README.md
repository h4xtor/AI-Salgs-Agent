# AI Salgs Agent

Tag et billede af en vare. Appen finder ud af, hvad det er, søger priser og skriver en færdig annonce.

Status: version 2.5.1 (Android). Ikke testet på en rigtig telefon endnu.

## Sådan genkendes en vare (2.5)
1. **Tekstlæser** (Google ML Kit, offline på telefonen) læser al tekst på billederne i høj opløsning: mærkater, typeskilte, vaskemærker.
2. **AI-model** (lokal Gemma 4 E4B, eller sky-model med egen nøgle) ser billederne, et skarpt udsnit af mærkaten og den læste tekst.
3. **Krydstjek** i `www/ocr.js`: et modelnummer tæller kun som bekræftet, hvis det står i den læste tekst. Én tegnfejl rettes til mærkatens stavemåde. Står nummeret der ikke, stopper appen og beder brugeren tjekke det eller tage et nærbillede. Appen kører aldrig videre med et ubekræftet modelnummer.
4. Fælles dataformat: `docs/schemas/identification.schema.json`. Testsæt-format til blind modelsammenligning: `tests/eval/manifest.example.json`.

## Mapper
- `www/` – selve appen (skærme, prisregning, prissøgning)
- `android/` – Android-projektet med den lokale AI-motor (Kotlin, LiteRT-LM, Gemma 4)
- `tests/` – automatiske tests (browser-tests med falsk AI-server og simuleret telefon)
- `tools/model-test/` – lille program, der kører AI-modellen på en computer til test

## Byg APK
1. `npm install`
2. `npx cap sync android`
3. `cd android && ./gradlew assembleDebug`

Kør `npm ci`, `npx playwright install chromium` og `npm test` fra roden. Se [login, priskilder, billedkontrol og aisalg test](docs/SECURE-SMART-LISTINGS.md) for backend- og Android-opsætning.
