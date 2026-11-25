# Arbejdsflow, GitHub-beskyttelse og rollback

Dette dokument beskriver Prod/Test-opsætningen på Lennarts Windows-PC og i GitHub, hvad der er låst, hvad der kun er en aftale, og hvordan alt rulles tilbage.

## 1. Mapper og branches

| Mappe | Git-branch | Bygger | Hvem |
| --- | --- | --- | --- |
| `C:\Users\Lenna\Documents\AI-Salgs-Agent` | `main` | Prod: **Salgsrobot** `dk.lense.salgsrobot` | Ejeren, Claude, ChatGPT/Codex |
| `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test` | `develop` | Test: **TestSalgsrobot** `dk.lense.salgsrobot.preview` | Alle AI'er via egne branches/worktrees |

Begge mapper er almindelige Git-checkouts af `h4xtor/AI-Salgs-Agent` med samme kodebase. Der findes ingen tredje projektmappe. Lokale, ikke-committede mapper (listet i `.git/info/exclude` i hver mappe): `apk\`, `local-apk\`, `local-archive\`, `andre-ai-branches\`, `claude-worktrees\`.

```
egen branch  →  PR til develop  →  CI grøn  →  ejer godkender  →  develop (bygger TestSalgsrobot)
                                                              →  PR develop → main  →  ejer godkender  →  main (bygger Prod)
```

Detaljerede regler til AI'erne står i `AGENTS.md`.

## 2. Hvad GitHub kan låse på dette abonnement

Repositoryet er **privat på GitHub Free**. Målt via GitHub API den 22.11.2026:

| Kontrol | Status |
| --- | --- |
| Branch protection / rulesets på `main` og `develop` (kræv PR, kræv review, forbyd force-push) | **Ikke tilgængelig** – API svarer *"Upgrade to GitHub Pro or make this repository public"* |
| CODEOWNERS som krav for merge | Filen findes (`.github/CODEOWNERS`) og anmoder om ejerens review, men kan **ikke gøres obligatorisk** uden branch protection |
| Environment-regler (kræv godkender, begræns til branches) på `android-beta` | Kun beskyttelsesregler i Pro/Team; miljøet findes uden regler |
| Signeringssecrets kun til godkendte workflows | **Delvist**: `android-delivery.yml` giver kun `sign`-jobbet adgang, kun ved `push` til `main`/`develop`, aldrig ved pull requests (kontrolleres af `tools/verify-android-variants.mjs` i CI) |

**Begrænsning, der ikke kan løses uden opgradering:** Alle med skriveadgang kan pushe en ny workflow-fil på en vilkårlig branch og dermed læse repository-secrets. Repositoryet har i dag kun én bruger med adgang (`h4xtor`), og alle AI-agenter bruger samme GitHub-login via `gh`. Derfor kan GitHub ikke skelne mellem ejeren og en agent, og aftalen i `AGENTS.md` (kun PR'er, egne branches) er ikke teknisk tvunget. Lokale Windows-mapper kan heller ikke tvinge en agentidentitet.

**Anbefalede reelle adgangskontroller (kræver et valg fra ejeren):**
1. Opgrader til **GitHub Pro** (eller gør repoet offentligt – ikke anbefalet, da det er et privat projekt), og kør derefter `tools/github/Apply-BranchProtection.ps1`. Det slår beskyttelse til på `main` og `develop`: PR kræves, 1 godkendelse, CODEOWNERS-review, ingen force-push/sletning, obligatoriske checks.
2. Giv hver ekstern AI/kollega en **egen GitHub-konto** med skriveadgang kun til deres egne branches (eller fork-baseret flow), i stedet for at dele ejerens login.
3. Opret et **Environment** `android-beta` med påkrævede godkendere og kun tilladte branches `main`/`develop`.

## 3. APK'er lokalt (aldrig i Git)

- Prod: `C:\Users\Lenna\Documents\AI-Salgs-Agent\local-apk`
- Test: `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test\local-apk`
- Filnavn: `<salgsrobot|testsalgsrobot>-v<versionName>-c<versionCode>-<sha8>.apk` (+ `.json` med pakke, versionCode, certifikat-SHA-256).

```powershell
.\tools\android\Verify-Apk.ps1  -Apk <fil.apk> -Environment test
.\tools\android\Save-LocalApk.ps1 -Apk <fil.apk>
.\tools\android\Install-Apk.ps1 -Apk <fil.apk> -CheckOnly     # kun kontrol
.\tools\android\Install-Apk.ps1 -Apk <fil.apk>                # adb install -r
```

`Install-Apk.ps1` installerer kun, hvis pakke-ID passer, signaturen er gyldig, **signeringscertifikatet er det samme som på telefonen**, og `versionCode` er **højere**. Den afinstallerer aldrig og rydder aldrig data. Åbn aldrig ADB-porten mod internettet; brug kun trådløs fejlfinding på det lokale netværk.

## 4. Rollback

**Kode (GitHub).** Brug aldrig force-push. Find merge-commit'et og lav en revert via PR:
```powershell
git switch -c claude/revert-<emne> origin/develop
git revert -m 1 <merge-sha>
git push -u origin claude/revert-<emne>     # åbn PR til develop (eller main)
```

**App (telefon).** Android afviser downgrade til lavere `versionCode`. Rollback af en app = byg den gamle, rettede kode igen med et **nyt, højere** versionCode (CI gør det automatisk: `100000 + run_number`). Tidligere signerede APK'er kan hentes under GitHub Actions, hvis uploaden lykkedes (Test 7 dage, Prod 30 dage), og fra lokale kopier i `local-apk\`.

**Mapper på PC'en.** Fuld backup (alle filer + `git bundle` med alle refs) fra før migrationen ligger her:
`C:\Users\Lenna\Backups\AI-Salgs-Agent\pre-migration-20261122-154139\`
- `AI-Salgs-Agent\` og `AI-Salgs-Agent-Test\` = uændrede kopier af de to mapper før flytningen (kildekoden lå dengang i undermappen `kode\`).
- `prod-kode-all-refs.bundle`, `test-kode-all-refs.bundle` = hele Git-historikken inkl. lokale branches. Gendan med `git clone <bundle> <mappe>`.

Gendan en mappe (først flyttes den nuværende væk, intet slettes):
```powershell
Rename-Item C:\Users\Lenna\Documents\AI-Salgs-Agent C:\Users\Lenna\Documents\AI-Salgs-Agent.efter-migration
robocopy "C:\Users\Lenna\Backups\AI-Salgs-Agent\pre-migration-20261122-154139\AI-Salgs-Agent" C:\Users\Lenna\Documents\AI-Salgs-Agent /E /COPY:DAT /DCOPY:DAT
```

**Signeringsnøgle.** Roter aldrig en udgivet nøgle. Mistes den, kan ingen opdatere de eksisterende apps. Opbevar nøglefilen (`%USERPROFILE%\.aisalg\signing\aisalg-release.p12`) og adgangskoden i en adgangskodeadministrator **plus** en kopi uden for PC'en. Den offentlige certifikat-SHA-256 ligger i `certificate-sha256.txt` ved siden af nøglen og i GitHub-variablen `AISALG_CERT_SHA256`.

## 5. Kendte begrænsninger

- Telefonens nuværende apps er signeret med **debug-nøgler** (Prod `4e4e8376…`, Test `32570895…` = denne PCs debug-nøgle). Android accepterer ikke en opdatering signeret med den permanente nøgle ovenpå dem. Den første overgang kræver en bevidst, manuel geninstallation (der sletter appens data). Scriptet gør det aldrig automatisk.
- Firebase App Distribution til testere er valgfri og kræver tre TEST-secrets (`FIREBASE_TEST_ANDROID_APP_ID`, `FIREBASE_TESTER_EMAILS`, `FIREBASE_SERVICE_ACCOUNT_JSON`). GitHub-hostede runners kan ikke nå telefonen via ADB; installation via ADB sker fra PC'en med `Install-Apk.ps1`.
- CI-succes beviser ikke en vellykket installation på hardware; registrér pakke-ID, certifikat og testresultat ved fysisk test.
