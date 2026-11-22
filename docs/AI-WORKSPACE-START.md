# Workspace-start for alle AI'er (online og offline, uanset model)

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
git -C C:\Users\Lenna\Documents\AI-Salgs-Agent-Test worktree add .\andre-ai-branches\<ai>-<opgave> -b <ai>/<opgave> origin/develop
git -C C:\Users\Lenna\Documents\AI-Salgs-Agent-Test\andre-ai-branches\<ai>-<opgave> branch --unset-upstream <ai>/<opgave>
```
- Gå derefter ind i `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test\andre-ai-branches\<ai>-<opgave>` og lav ALT arbejde dér. Skift aldrig til `develop` eller `main`.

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
din branch → **pull request til `develop`** (åbn den som draft tidligt) → grøn CI → Lennarts godkendelse → merge til `develop` → Lennart tester **TestSalgsrobot** → pull request `develop` → `main` → Lennarts godkendelse → Prod.

## Forbudt
- Arbejde i `C:\Users\Lenna\Documents\AI-Salgs-Agent` (Prod) eller i Test-roden `C:\Users\Lenna\Documents\AI-Salgs-Agent-Test` (det er `develop`).
- Skrive i en anden AI's branch eller mappe. Du må læse og `cherry-pick` idéer ind i din egen branch (nævn kilden i PR'en).
- Push direkte til `develop` eller `main`, force-push, eller merge uden Lennarts ja.
- Secrets, nøgler, passwords eller `.apk`-filer i Git, chat eller logs. Du bygger ikke APK'er; det gør orkestratorerne (Claude og Codex).
- Slette filer, branches eller data uden at spørge. Rigtige betalinger. Genstart af Windows.
- Opfundne priser, modelnumre eller testresultater. Skriv aldrig at noget virker uden at have kørt det.

## Slut hver session med en kort status
Færdigt / I gang / Næste skridt / Blokeret af. (Også i PR'en.)
