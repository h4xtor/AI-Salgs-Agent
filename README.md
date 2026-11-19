# AI Salgs Agent

Tag et billede af en vare. Appen finder ud af, hvad det er, søger priser og skriver en færdig annonce.

Status: version 2.5.1 (Android). Ikke testet på en rigtig telefon endnu.

## Sådan genkendes en vare (2.5)
1. **Tekstlæser** (Google ML Kit, offline på telefonen) læser al tekst på billederne i høj opløsning: mærkater, typeskilte, vaskemærker.
2. **AI-model** (lokal Gemma 4 E4B, eller sky-model med egen nøgle) ser billederne, et skarpt udsnit af mærkaten og den læste tekst.
3. **Krydstjek** i `www/ocr.js`: et modelnummer tæller kun som bekræftet, hvis det står i den læste tekst. Kun tegn-for-tegn-match kører automatisk videre. Ved tvetydige tegn eller et nært match vises mærkatens bud, og appen beder brugeren tjekke det eller tage et nærbillede.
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

Kør browsertestene med Node 24. Kør `npm ci`, `npx playwright install chromium` og `npm test`. Se [målingerne fra foto til dansk kladde](docs/PHOTO-TO-DRAFT-VERIFICATION.md).

## Samarbejde i GitHub

1. Start i et GitHub-issue. Notér hvilken agent der ejer opgaven, hvilken branch den bruger, og hvilke filer den arbejder i.
2. Hent den nyeste kode med `git fetch origin`. Opret separat branch og worktree, f.eks. `git worktree add -b codex/issue-123 ../salgsassistent-123 origin/main`. Brug `claude/` eller et andet agentpræfiks når relevant. Bygger ændringen på en åben PR, bruges dens branch som base, og afhængigheden angives i PR'en.
3. Commit og push til opgavens egen branch. Opret en lille draft-PR med link til issuet, ændrede flows, kørte tests, risici og rollback. Diskutér kontrakter og del handoffs i GitHub.
4. Ændr kun `main` via en gennemgået PR. Merge først efter relevante checks og ejerens godkendelse. Lad andre agenters branches og historik være, medmindre deres ejer har aftalt en ændring.

Repoets nuværende GitHub-plan håndhæver ikke branchereglen server-side. Indtil branch protection er tilgængelig, følges proceduren ovenfor af alle med push-adgang. Den samlede arbejdsplan står i [issue #1](https://github.com/h4xtor/AI-Salgs-Agent/issues/1).

## Android-testapp

[Hent Salgsassistent Test 2.5.1](https://github.com/h4xtor/AI-Salgs-Agent/releases/tag/android-2.5.1-preview). Testappen har eget app-ID, egne indstillinger og eget modellager. Den kan installeres ved siden af den normale app. Testbygget kræver en arm64-v8a-enhed med Android 8.0 eller nyere. Lokal Gemma kræver en separat modelinstallation i testappen.

Byg test-APK'en med Node 24, JDK 21 og Android SDK 35:

~~~sh
npm ci
npx cap sync android
cd android
./gradlew -PsalgsPreview=true :app:testDebugUnitTest :app:assembleDebug
~~~

Kør `.\gradlew.bat -PsalgsPreview=true :app:testDebugUnitTest :app:assembleDebug` fra `android/` i PowerShell. Gem en kopi af `android/app/build/outputs/apk/debug/app-debug.apk` før et almindeligt debug-build, som overskriver samme fil med det almindelige app-ID. Fra repoets rod kan OCR-krydstjek og eksport testes med `node tests/lokal-flow/ocr-unit.js` og `node --test tests/eval/from-app.test.js`.
