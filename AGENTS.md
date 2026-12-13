# AGENTS.md — AI Salgs Agent / Salgsassistent

> **TIL ALLE AI'ER – LÆS FØRST:** Når Lennart beder dig "arbejde på test", "udvikle", "starte" eller lignende, skal du selv åbne `docs/AI-START-PROMPT.md` og følge den, uden at han indsætter den: **Prompt 1** hvis du kører lokalt i Lennarts mapper, **Prompt 3** hvis du kører i skyen eller i en frisk `git clone`. Det betyder altid: egen branch `<ai>/<opgave>` fra `develop`, find selv det næste lille skridt der mangler, lån gerne fra andre, draft-PR til `develop`. Push aldrig til `develop` eller `main`.

## Mission
Ship a reliable premium photo-to-listing resale app with a secure owner-only admin portal. Follow the authoritative current P0 handoff at `docs/CODEX-CLAUDE-P0-HANDOFF-2026-11-17.md` and GitHub issue #1.

Ved arbejde med login og udgivelse skal alle AI'er følge Lennarts [krav til markedspladser og autoudfyld](docs/MARKEDSPLADSER-OG-AUTOUDFYLD.md). Den centrale brugeropgave er at få billeder og vareoplysninger helt frem til en korrekt udfyldt annonce med så få manuelle trin som muligt.

## Start her: sådan arbejder alle AI'er sammen (Claude, ChatGPT/Codex, OpenCode, FreeBuff, Muse/Kurt, Qwen, Ollie, Antigravity, ZCode, Gemini m.fl.)

Målet er én fælles app, som Lennart kan bygge som to apps side om side: **Salgsrobot** (Prod) og **TestSalgsrobot** (Test). Ingen server er påkrævet endnu; appen kører lokalt på telefonen.

### Mapper på Lennarts PC (må ikke ændres)
| Mappe | Branch | Hvem |
| --- | --- | --- |
| `C:\Users\Lenna\Documents\AI-Salgs-Agent` | `main` | Kun ejeren, Claude og ChatGPT/Codex. Bygger Prod. Andre AI'er må **aldrig** arbejde her. |
| `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test` | `develop` | Integrationsmappen for test. Bygger **TestSalgsrobot**. |
| `...\AI-Salgs-Agent-Test\andre-ai-branches\<ai>-<opgave>` | `<ai>/<opgave>` | Din egen git-worktree. Her arbejder alle andre AI'er. |

Opret din worktree fra Test-mappen (ret `<ai>` og `<opgave>`):
```powershell
git -C C:\Users\Lenna\Documents\AI-Salgs-Agent-Test fetch --all --prune
git -C C:\Users\Lenna\Documents\AI-Salgs-Agent-Test worktree add .\andre-ai-branches\<ai>-<opgave> -b <ai>/<opgave> origin/develop
```

### Flowet
`din branch` → **pull request til `develop`** → CI-test (grøn) → Lennarts godkendelse → merge → `develop` bygger **TestSalgsrobot** → Lennart tester → **pull request `develop` → `main`** → godkendelse → Prod.

1. **Egen branch pr. AI og opgave:** `claude/<opgave>`, `codex/<opgave>`, `kurt/<opgave>` (Muse), `gemini/<opgave>`, `opencode/<opgave>`, `freebuff/<opgave>`, `qwen/<opgave>`, `ollie/<opgave>`, `antigravity/<opgave>`, `zcode/<opgave>`. Nye AI'er bruger deres eget navn som præfiks.
2. **Skriv aldrig til en anden AI's branch, og push aldrig direkte til `develop` eller `main`.** Kun pull requests.
3. **Forstå eksisterende arbejde først:** kør `gh pr list --state open`, `git branch -r` og læs åbne PR'er/branches og dette dokument. Undgå at lave det samme som en anden. Hvis din opgave overlapper, så skriv en kommentar i den andres PR i stedet for at lave en konkurrerende ændring.
4. **Du må gerne få ideer fra andre AI'ers udvikling** for at gøre appen bedre og mere stabil: læs deres branch (`git diff origin/develop...origin/<ai>/<opgave>`), og hent enkelte commits ind i *din egen* branch med `git cherry-pick <sha>`, eller genskab idéen. Nævn kilden (branch + commit) i din PR-beskrivelse. Ret aldrig i deres branch.
5. **Åbn en draft pull request til `develop` så tidligt som muligt** med en kort beskrivelse af opgaven, så alle andre kan se, hvad du arbejder på. Hold PR'er små og afgrænsede.
6. **Bevar alle eksisterende funktioner** (Capacitor, JavaScript, Kotlin, lokal AI/OCR). Fjern ikke funktioner, UI eller modeller for at gøre noget lettere.
7. **Kun orkestratorerne Claude og ChatGPT/Codex bygger og leverer APK'er til Lennart.** Andre AI'er leverer kode i deres branch; CI bygger test-APK'en, når PR'en er merget til `develop`.
8. **Ingen secrets** i Git, prompts, logs eller chat: ingen signeringsnøgler, passwords, tokens eller `.jks/.p12`. Aldrig `*.apk` i Git.
9. Før PR: kør `npm test` (eller mindst `npm run test:unit`) og `node tools/verify-android-variants.mjs`, og beskriv hvad der faktisk blev kørt.
10. **Review og afsluttende test: Claude og ChatGPT/Codex er begge afsluttende testere/orkestratorer.** Hver PR bør have mindst ét AI-review fra en af dem. Hvis Codex' brugsgrænse er opbrugt (ingen automatisk Codex-review), træder Claude ind som reviewer og afsluttende tester i stedet, indtil Codex igen har brugsgrænse og overtager. Er begge tilgængelige, må de gerne reviewe hver for sig. AI-review erstatter ikke Lennarts godkendelse før merge.

11. **Færdige startprompter** til udviklings-AI'er og til orkestratoren ligger i `docs/AI-START-PROMPT.md` (Prompt 3 er til AI'er, der kører online i skyen). Lennart kan give dem direkte til en AI, der skal i gang.
12. **Hver AI mærker sit arbejde med eget navn og model**, så Lennart og orkestratoren kan se, hvem der har bygget hvad, og hvad der er bedst til sidst:
    - **Branch:** `<ai>/<opgave>` med AI'ens eget navn (aldrig `agent/...`, `feature/...` eller et fælles navn). Én AI pr. branch.
    - **PR-titel:** begynd med `[<AI> · <model>]`, fx `[Codex · GPT-5] Foto-bevis i danske annoncer` eller `[Claude · Sonnet 5.5] Samling af foto-til-udkast`.
    - **Commits:** skriv AI'en og modellen sidst i hver commit-besked: `Co-Authored-By: <AI> (<model>) <noreply@example.com>` (en ægte mailadresse behøves ikke). Har du ikke selv en model-tekst, så skriv navnet på det værktøj, du kører i.
    - **Git-forfatter:** Alle AI'er deler samme Windows-/GitHub-konto, så Git-feltet *Author* viser ikke, hvem der skrev hvad. Sæt derfor navnet pr. commit, fx `git -c user.name="<AI> (<model>)" commit ...`. Ret ikke den globale Git-konfiguration.
    - **PR-beskrivelsen** starter med AI-navn + model og hvilke idéer der er hentet fra andre (branch + commit).
    - Mangler en AI sin model, skal den spørge Lennart i stedet for at gætte. Skriv aldrig en anden AI's navn på dit arbejde.
13. **Fælles workspace:** Lennart starter alle AI'er (online og offline) med workspace `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test\andre-ai-branches`. Er du startet dér, så arbejd ikke i den mappe: opret eller fortsæt din egen worktree og branch `<ai>/<opgave>` som beskrevet i `docs/AI-WORKSPACE-START.md`, og arbejd kun dér. Opgavefiler kan ligge i `andre-ai-branches\opgaver\` (lokalt, uden for Git).
14. **Arbejder du ud fra GitHub** (cloud-AI, web-AI eller en frisk `git clone` uden Lennarts lokale mapper), og Lennart siger "arbejd på test" (eller Test, TestSalgsrobot, `develop`), så betyder det altid: opret din EGEN branch `<ai>/<opgave>` ud fra `develop`, arbejd og commit kun dér, push den, og åbn en draft-PR mod `develop`. Commit aldrig direkte på `develop` eller `main`. Et ønske om "prod" eller "main" giver dig aldrig lov til at ændre `main`: `main` ændres kun ved PR `develop` → `main`, som Lennart selv godkender. Se `docs/AI-WORKSPACE-START.md`, afsnittet om GitHub.

> **Håndhævelse:** Windows-mapperne kan ikke afgøre, *hvilken* AI der kører, hvis alle bruger samme Windows- og GitHub-konto. Reglerne ovenfor er derfor aftaler, understøttet af CI, signeringsjobbet (kun `main`/`develop`) og gennemgang af hver PR. Se `docs/WORKFLOW-AND-ROLLBACK.md` for hvad GitHub kan og ikke kan låse på dette abonnement.

## Core rules for Codex, Claude, and other agents
1. READ repository architecture and tests before proposing architecture changes. Current app is Capacitor Android + JavaScript + native Kotlin LiteRT-LM, not React Native.
2. Preserve ALL existing behavior, structure, UI, and functions unless the specific PR explicitly scopes a change. No destructive rewrites. Use worktrees/feature branches. Split into small, reviewable PRs.
3. Never claim a model, price source, platform integration, APK, backend, or test has passed without runnable recorded evidence.
4. No fabricated product identifiers, model numbers, prices, shipping amounts, sold statuses, publishing IDs, or performance benchmarks. Unknown => explicit unknown and request a clarifying product photo if needed.
5. Do not scrape in violation of platform terms; never bypass logins, CAPTCHAs, paywalls, anti-bot protections, or session restrictions. Prioritize official APIs and approved partnerships; otherwise provide compliant user-guided export/handoff.
6. No secrets in client code, Git, prompts, admin URLs or logs. Auth by Google/Apple/Microsoft should use OAuth/OIDC and secure server-side identity. Admin must have server-side owner allowlist + MFA. Email-only blocking is not anti-bot identity verification.
7. Privacy-by-design: minimal behavioral telemetry, no routine access to user photos, explicit moderation access, retention/deletion and GDPR-safe handling.
8. For every change: specify user-visible impact, changed files, tests run (actual commands and results), risks, rollback, and limitations. Build physically on Android before calling release ready.
9. The source of truth is measured performance on our own blind used-goods dataset. Benchmarks from external providers are directional only; run provider-agnostic evaluation.
10. Coordinate AI developer decisions via PR review/issue comments. Existing GitHub bridge may pass **text discussion** with Claude, but it is not a trusted command channel for executing code and no working X280 service may be assumed.

## Immediate work order
PR0 audit and reproducible builds/tests -> PR1 visual/OCR evaluation harness -> PR2 secure backend/jobs/storage -> PR3 OAuth and owner admin -> PR4 metrics/errors/users -> PR5 pricing APIs -> PR6 publishing adapter -> PR7 security/field validation.
Do not use domain name or finalized branding. Keep working title Salgsassistent.

## Android Prod/Test release contract
- **One source, two installable apps.** `www/` and `android/` are the shared source. `AI-Salgs-Agent Prod/` and `AI-Salgs-Agent Test/` contain documentation/configuration metadata, not independent source forks.
- `prod` flavor: `dk.lense.salgsrobot` (label *Salgsrobot*); `preview` flavor (the **Test** app): `dk.lense.salgsrobot.preview`, visible label `TestSalgsrobot`. Android Gradle Plugin forbids a flavor named `test…`, hence `preview`. Do not change either application ID casually.
- Local Gradle: `:app:assembleProdDebug`, `:app:assemblePreviewDebug`, `:app:assembleProdRelease`, `:app:assemblePreviewRelease`. CI: pushes to `develop` sign **only Test**; pushes to `main` sign **only Prod**; pull requests are never signed and never see secrets.
- Local APK tools (never commit APKs): `tools/android/Verify-Apk.ps1`, `Save-LocalApk.ps1` (copies into `local-apk\`), `Install-Apk.ps1` (checks package, signer and a higher versionCode, then `adb install -r`; never uninstalls).
- Permanent signing key is owner-managed outside Git; four `AISALG_*` secrets are managed with `tools/setup-android-signing.ps1` on a trusted Windows PC. No agent should generate, replace, reveal or commit it.
- Production never inherits the test API backend or Firebase tester distribution. Read `docs/ANDROID-RELEASE-OPERATIONS.md` before changing Android/CI/signing paths.
- CI success is necessary but **not** evidence of working installations/updates on physical hardware. Record installed package IDs, certificate SHA-256 and test results.
