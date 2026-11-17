# AI Salgs Agent

Tag et billede af en vare. Appen finder ud af, hvad det er, søger priser og skriver en færdig annonce.

Status: version 2.4 (Android, versionCode 6). Ikke testet på en rigtig telefon endnu.

## Mapper
- `www/` – selve appen (skærme, prisregning, prissøgning)
- `android/` – Android-projektet med den lokale AI-motor (Kotlin, LiteRT-LM, Gemma 4)
- `tests/` – automatiske tests (browser-tests med falsk AI-server og simuleret telefon)
- `tools/model-test/` – lille program, der kører AI-modellen på en computer til test

## Byg APK
1. `npm install`
2. `npx cap sync android`
3. `cd android && ./gradlew assembleDebug`

Testene bruger faste stier fra udviklingsmaskinen og skal rettes til, før de kan køres andre steder.
