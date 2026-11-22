# AI-Salgs-Agent Prod

Dette er den reserverede mappe til **produktionsmiljøet** i AI-Salgs-Agent.

## Formål
- Dokumentation og fremtidig miljøspecifik konfiguration til den stabile Android-app.
- Udgivelser skal bygge på reviewet og testet kode med en permanent signeringsnøgle.
- Produktions-APK må ikke overskrives af testbygninger, og produktionsdata skal holdes adskilt fra testdata.

## Nuværende projektstruktur
Indtil en særskilt migration er gennemført, ligger den fælles aktive kildekode fortsat i repository-roden, primært `www/` og `android/`. Denne mappe indeholder **ikke** en selvstændig eller produktionsklar kopi af appen.

Den faktiske Android-`applicationId` og signing/build-konfiguration skal verificeres i `android/app/build.gradle` og CI-konfigurationen, før en udgivelse. Der er stadig forskelle mellem aktive udviklingsbranches.

## Regler
- Check aldrig `.jks`, `.keystore`, passwords, tokens eller andre secrets ind i Git.
- Hold produktionens app-identitet stabil, og brug aldrig automatisk testdata mod live-integrationer.
- Ændringer i den fælles kildekode sker via separate branches og pull requests.
