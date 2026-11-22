# AI-Salgs-Agent Test

Dette er den reserverede mappe til **test-/previewmiljøet** i AI-Salgs-Agent.

## Formål
- Dokumentation og fremtidig miljøspecifik konfiguration til Android-testappen **TestSalgsrobot**.
- APK-builds til emulatorer, fysiske testtelefoner og afprøvning hos testbrugere.
- Testdistribution må ikke påvirke en installeret produktionsapp eller rigtige brugerdata.

## Nuværende projektstruktur
Indtil en særskilt migration er gennemført, ligger den fælles aktive kildekode fortsat i repository-roden, primært `www/` og `android/`. Denne mappe indeholder **ikke** en selvstændig kopi eller en separat fungerende buildpipeline.

Der findes forskellige app-ID- og preview-konfigurationer på aktive branches. Kontrollér den faktiske `applicationId` og CI-varianten før APK-distribution; målet er, at test og produktion kan være installeret samtidig.

## Regler
- Brug en særskilt test-`applicationId` og testservices, når buildvarianterne er samlet.
- Udgiv ikke testbuilds som produktion, og ændr ikke eller overskriv produktionens signeringsnøgle.
- Opbevar aldrig signeringsnøgler, passwords, tokens eller andre secrets i denne mappe eller i Git.
- Fælles udvikling og kodeændringer styres med branches og pull requests.

## Kurt (Lennarts personlige Muse-agent)
- Kurt må arbejde i mappen `AI-Salgs-Agent Test/` og i `tests/` på branchen `kurt/test`.
- Ændringer leveres altid via pull request til gennemgang. Kurt merger aldrig selv.
- Kurt må aldrig røre mappen `AI-Salgs-Agent Prod/`, produktionskonfiguration eller signeringsnøglen.
