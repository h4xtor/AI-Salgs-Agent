# Salgsassistent

Tag et varefoto. Salgsassistent læser mærkaten, foreslår en pris med kilder og skriver et kort annonceudkast. Åbn din salgsside, tjek udkastet og udgiv selv.

Testudgaven **aisalg test** kan installeres ved siden af Salgsrobot. Uden serveradresse kører den i lokal tilstand; med en testserver kræver den app-login.

## To tilstande
Appen vælger selv tilstand ved opstart ud fra build-indstillingen `salgsApiOrigin`.

| | Lokal tilstand (standard) | Server-tilstand |
|---|---|---|
| Hvornår | APK bygget uden `-PsalgsApiOrigin` | APK bygget med `-PsalgsApiOrigin=https://…` |
| Login | Intet login, appen åbner direkte | Login via Google/Apple/Microsoft gennem serveren |
| AI | Lokal Gemma E2B/E4B (gratis) eller egen sky-nøgle | Samme |
| Priser | Telefonens usynlige browser læser offentlige søgesider på eBay og DBA (som 2.5.1) | eBay Browse API via serveren |
| Billedkontrol og billedsøgning | Ikke tilgængelig; det lokale sikkerhedsfilter kører stadig | Google-billedkontrol, eBay/Google billedsøgning |
| Salgssider | Udfyldes, du trykker selv Udgiv | Samme |

Lokal tilstand bruger en fast lokal konto (`a:000…`), så kladder, historik og salgssidernes login virker, og data fra 2.5.1 bevares. Test: `node tests/lokal-flow/local-mode-e2e.js`.

## Sådan genkendes en vare (2.5)
1. **Konto og lokal AI.** Målet for loginopsætningen er eksisterende Google-, Apple- eller Microsoft-konti via den valgte loginudbyder. E-mailregistrering, e-mail-links og anonym adgang skal være slået fra hos udbyderen. Første gang vælger du den gratis Gemma E2B eller E4B til engangsdownload i appen.
2. **Foto og mærkat.** Tekstlæseren og den lokale AI undersøger varefoto og modelnummer. Ved tvivl kan du rette oplysningerne, tage et nærbillede eller fortsætte med ukendt model.
3. **Krydstjek.** Du kan slå billedsøgning til med eller uden et modelnummer. Det første foto sendes først til billedkontrol. Derefter kan den officielle Google Cloud Vision-tjeneste og eBay bruges til søgningen. Matchende tekniske specifikationer kan tilføjes udkastet, når mærke og model er bekræftet, to forskellige sælgere angiver samme strukturerede værdi, og Google genfinder billedet hos en af dem. Stand, tilbehør og størrelse på dit eksemplar kommer fra dine oplysninger eller fotos.
4. **Pris og udgivelse.** Udkastet viser annoncer med aktuelle udbudspriser. Du logger selv ind hos markedspladsen, kontrollerer udkastet og udgiver. Det er adskilt fra dit Salgsassistent-login.

## Mapper
- `www/` – selve appen (skærme, prisregning, prissøgning)
- `android/` – Android-projektet med den lokale AI-motor (Kotlin, LiteRT-LM, Gemma 4)
- `tests/` – automatiske tests (browser-tests med falsk AI-server og simuleret telefon)
- `tools/model-test/` – lille program, der kører AI-modellen på en computer til test

## Byg APK
1. `npm install`
2. `npx cap sync android`
3. `cd android && ./gradlew assembleDebug`

Til den separate testudgave bruges `assembleDebug -PsalgsPreview=true`. Brug Android Studios Device Manager eller den eksisterende emulator `haxi34` på Windows. Emulatoren kan bruges til at installere APK’en og se skærmene. Kamera og de lokale modellers ydelse afprøves også på en fysisk telefon.

Kør `npm ci`, `npx playwright install chromium` og `npm test` fra roden. Se [login, priskilder, billedkontrol og aisalg test](docs/SECURE-SMART-LISTINGS.md) for backend- og Android-opsætning.

## Samarbejde i GitHub

1. Start i et GitHub-issue. Notér hvilken agent der ejer opgaven, hvilken branch den bruger, og hvilke filer den arbejder i.
2. Hent den nyeste kode med `git fetch origin`. Opret separat branch og worktree, f.eks. `git worktree add -b codex/issue-123 ../salgsassistent-123 origin/main`. Brug `claude/` eller et andet agentpræfiks når relevant. Bygger ændringen på en åben PR, bruges dens branch som base, og afhængigheden angives i PR'en.
3. Commit og push til opgavens egen branch. Opret en lille draft-PR med link til issuet, ændrede flows, kørte tests, risici og rollback. Diskutér kontrakter og del handoffs i GitHub.
4. Ændr kun `main` via en gennemgået PR. Merge først efter relevante checks og ejerens godkendelse. Lad andre agenters branches og historik være, medmindre deres ejer har aftalt en ændring.

Repoets nuværende GitHub-plan håndhæver ikke branchereglen server-side. Indtil branch protection er tilgængelig, følges proceduren ovenfor af alle med push-adgang. Den samlede arbejdsplan står i [issue #1](https://github.com/h4xtor/AI-Salgs-Agent/issues/1).
