# Workspace-start for alle AI'er (online og offline, uanset model)

> **TIL ALLE AI'ER – LÆS FØRST · Vision Test 18 og frem**
>
> Start hver opgave i en ny, egen branch fra `origin/test/vision-stable`. Den fælles kode starter ved A36-build 18 (`3b243b5`, tag `vision-a36-18`). Denne regel erstatter tidligere startvejledninger. Kun en ny testet efterfølger godkendt af Lennart må flytte den fælles branch fremad.
>
> Hent først `git fetch origin test/vision-stable`. Kør `git merge-base --is-ancestor 3b243b5 origin/test/vision-stable` og stop ved fejl. Opret din egen mappe med `git worktree add --no-track ../AI-OPGAVE -b ai/opgave origin/test/vision-stable` med dit eget navn og opgave. Kontrollér i den nye mappe, at `git rev-parse HEAD` og `git rev-parse origin/test/vision-stable` viser samme commit, før du begynder. Push aldrig direkte til develop, main eller test/vision-stable. Push kun til din egen branch med `git push -u origin HEAD`.
>
> Ingen gamle arbejdsmapper, merges, filkopier eller cherry-picks fra tidligere versioner. Brug aldrig main eller develop som startpunkt. Før aflevering skal `git merge-base --is-ancestor origin/test/vision-stable HEAD` lykkes efter en ny fetch. Hvis grundlaget er rykket, skal du tage udgangspunkt i den nye version og kun genanvende dit eget nye arbejde. Åbn en draft-PR mod `test/vision-stable`. Lad Lennart beslutte integration, installation og udgivelse.


> Denne tekst ligger også som `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` og `QWEN.md` i `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test\andre-ai-branches` (lokalt, uden for Git), så AI'er, der startes dér, læser den automatisk. Lennart vælger altid `andre-ai-branches` som workspace.

Du er startet i mappen `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test\andre-ai-branches`. Det er IKKE din egen arbejdsmappe og ikke en branch. Ret ingen filer her. Svar og skriv PR-tekster på dansk, kort og i almindeligt sprog. Ejeren Lennart skriver ikke kode selv.

Du skal først lave din EGEN branch i din EGEN mappe her under, og arbejde dér.

## Trin 1 – find dit navn og din model
- `<ai>` = dit eget navn med små bogstaver, uden mellemrum (fx `claude`, `codex`, `hy4`, `qwen`, `gemini`, `ollie`, `opencode`, `freebuff`, `kurt`, `antigravity`, `zcode`). Kører du en offline/lokal model, så brug modellens navn (fx `llama`, `gemma`).
- `<model>` = den præcise model du kører som (fx `Sonnet 5.5`, `GPT-5`, `HY4 flash`).
- Ved du ikke din model, så spørg Lennart. Gæt aldrig. Skriv aldrig en anden AI's navn på dit arbejde.

## Trin 2 – fortsæt din egen branch, eller lav en ny
```powershell
git -C C:\Users\Lenna\Documents\AI-Salgs-Agent-Test fetch --all --prune
git -C C:\Users\Lenna\Documents\AI-Salgs-Agent-Test worktree list
gh pr list --state open -R h4xtor/AI-Salgs-Agent
```
- Har du allerede en mappe/branch med dit navn (`<ai>/...` eller en mappe `<ai>-...` her)? Så fortsæt der, og læs først din seneste commit og PR.
- Ellers opret (ret `<ai>` og `<opgave>`; `<opgave>` er en kort beskrivelse, små bogstaver, bindestreger):
```powershell
git -C C:\Users\Lenna\Documents\AI-Salgs-Agent-Test worktree add --no-track .\andre-ai-branches\<ai>-<opgave> -b <ai>/<opgave> origin/test/vision-stable
git -C C:\Users\Lenna\Documents\AI-Salgs-Agent-Test\andre-ai-branches\<ai>-<opgave> branch --unset-upstream <ai>/<opgave>
```
- Gå derefter ind i `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test\andre-ai-branches\<ai>-<opgave>` og lav ALT arbejde dér. Skift aldrig til `test/vision-stable` eller `main`.

## Trin 3 – find din opgave
1. Har Lennart givet dig en opgave i chatten, så brug den.
2. Ellers: se i `andre-ai-branches\opgaver\` efter en fil med dit navn.
3. Ellers: spørg Lennart. Vælg ikke noget, en anden allerede er i gang med (tjek åbne PR'er).

## Trin 4 – læs reglerne, og arbejd
- Læs `AGENTS.md` (afsnittet "Start her", regel 1–12) og `docs/AI-START-PROMPT.md` (Prompt 1) inde i din egen mappe.
- Mærk alt med dit navn og din model (regel 12):
  - Branch: `<ai>/<opgave>`
  - PR-titel: `[<AI> · <model>] kort titel`
  - Sidste linje i hver commit: `Co-Authored-By: <AI> (<model>) <noreply@example.com>`
  - Git-navn pr. commit: `git -c user.name="<AI> (<model>)" commit ...` (ret ikke den globale Git-konfiguration)
- Kør `npm ci`, derefter `npm test` og `node tools/verify-android-variants.mjs` før PR, og skriv præcist hvad der blev kørt.

## Flowet (altid)
din branch → **pull request til `test/vision-stable`** (åbn den som draft tidligt) → grøn CI → Lennarts godkendelse → merge til `test/vision-stable` → Lennart tester **TestSalgsrobot** → pull request `develop` → `main` → Lennarts godkendelse → Prod.

## Forbudt
- Arbejde i `C:\Users\Lenna\Documents\AI-Salgs-Agent` (Prod) eller i Test-roden `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test` (det er `develop`).
- Push direkte til `test/vision-stable` eller `main`, force-push, eller merge uden Lennarts ja.
- Secrets, nøgler, passwords eller `.apk`-filer i Git, chat eller logs. Du bygger ikke APK'er; det gør orkestratorerne (Claude og Codex).
- Slette filer, branches eller data uden at spørge. Rigtige betalinger. Genstart af Windows.
- Opfundne priser, modelnumre eller testresultater. Skriv aldrig at noget virker uden at have kørt det.

## Hvis du arbejder direkte fra GitHub (ingen lokale mapper)
Gælder cloud-AI'er og web-AI'er, der kloner repoet i stedet for at bruge Lennarts mapper. Når Lennart siger "arbejd på test", så gør du dette:
1. Hent repoet og se, hvad andre laver: `gh repo clone h4xtor/AI-Salgs-Agent`, derefter `git fetch --all --prune`, `git branch -r` og `gh pr list --state open`.
3. Arbejd og commit kun på din egen branch (mærket med navn og model, regel 12). Skift aldrig til at committe på `develop` eller `main`.
4. Push din branch: `git push -u origin <ai>/<opgave>`, og åbn en draft-PR mod `test/vision-stable`: `gh pr create --draft --base develop`. Brug PR-skabelonen.
5. Kan du kun redigere via GitHubs webside: opret først branchen `<ai>/<opgave>` ud fra `test/vision-stable` dér, og åbn derefter en PR. Rediger aldrig direkte på `develop` eller `main`.
6. Kør `npm ci`, `npm test` og `node tools/verify-android-variants.mjs`, hvis du kan, og skriv i PR'en hvad der faktisk blev kørt. Kan du ikke køre dem, så skriv det.
7. Ord som "test" betyder udviklingsflowet (`develop` og TestSalgsrobot). Prod/`main` ændres kun af en PR `develop` → `main`, som Lennart godkender.

## Slut hver session med en kort status
Færdigt / I gang / Næste skridt / Blokeret af. (Også i PR'en.)
