# CLAUDE.md

> **TIL ALLE AI'ER – LÆS FØRST · Vision Test 17 og frem**
>
> Start hver opgave i en ny, egen branch fra `origin/test/vision-stable`. Den fælles kode starter ved A36-build 17 (`96808e9`). Denne regel erstatter tidligere startvejledninger. Kun en ny testet efterfølger godkendt af Lennart må flytte den fælles branch fremad.
>
> Hent først `git fetch origin test/vision-stable`. Kør `git merge-base --is-ancestor 96808e9 origin/test/vision-stable` og stop ved fejl. Opret din egen mappe med `git worktree add ../AI-OPGAVE -b ai/opgave origin/test/vision-stable` med dit eget navn og opgave. Kør `git branch --unset-upstream` i den nye mappe før arbejdet. Push aldrig direkte til develop, main eller test/vision-stable. Push kun til din egen branch med `git push -u origin HEAD`.
>
> Ingen gamle arbejdsmapper, merges, filkopier eller cherry-picks fra tidligere versioner. Brug aldrig main eller develop som startpunkt. Før aflevering skal `git merge-base --is-ancestor origin/test/vision-stable HEAD` lykkes efter en ny fetch. Hvis grundlaget er rykket, skal du tage udgangspunkt i den nye version og kun genanvende dit eget nye arbejde. Åbn en draft-PR mod `test/vision-stable`. Lad Lennart beslutte integration, installation og udgivelse.


Læs og følg `AGENTS.md` i roden af repoet, især boksen øverst ("TIL ALLE AI'ER – LÆS FØRST") og `docs/AI-START-PROMPT.md`.
