# TestSalgsrobot

Den nye Android-testudgave fortsætter PR #19 og bruger backend, database og ejerlogin fra den eksisterende PR0–PR3-stak. Den kan installeres sammen med hovedappen. Appen åbner først efter godkendt login. Herefter vælger brugeren den lille eller store lokale Gemma-model og henter den i appen. Brugere med en eksisterende sky-AI-konfiguration kan fortsætte med den. På salgssiderne logger brugeren separat ind og trykker selv på Udgiv.

## Byg og kør

Kør `npm ci`, `npx cap sync android` og derefter følgende fra `android/` med JDK 21 og Android SDK 35.

```sh
./gradlew :app:testDebugUnitTest :app:assembleDebug -PsalgsPreview=true -PsalgsApiOrigin=https://DIT-TEST-HOSTNAVN
```

På Windows bruges `gradlew.bat`. Testpakken hedder **TestSalgsrobot** med applicationId `dk.lense.salgsrobot.preview` og version `2.5.1-preview`. Uden preview-flag bygger Gradle det normale applicationId `dk.lense.salgsrobot`. GitHub Actions bruger den offentlige repo-variabel `SALGS_TEST_API_ORIGIN`. En APK bygget uden en adresse viser loginlåsen og oplyser, at serveren mangler. Brug en særskilt HTTPS-testserver og testdatabase til integrationstesten.

## Backend

Sæt først basisvariablerne, brug de eksisterende database- og lagerroller og kør migrationerne fra [backend-guiden](../backend/README.md). Kør derefter `backend/sql/003-mobile-auth.sql` som den samme migrationsrolle. Brug testhostens nøjagtige adresse i appen og på serveren.

| Miljøvariabel | Brug |
| --- | --- |
| `APP_LOGIN_ORIGIN` | Offentlig HTTPS-origin uden sti. OIDC-callback er `/app-login/callback`. |
| `APP_LOGIN_ISSUER`, `APP_LOGIN_CLIENT_ID`, `APP_LOGIN_CLIENT_SECRET` | Separat fortrolig appklient i en OIDC-broker. Registrér præcis callback, Authorization Code Flow med S256 og `client_secret_basic`. Brug en broker med passende kontoverificering. Ejerportalen bruger sin egen klient og MFA. |
| `APP_LOGIN_TURNSTILE_SITE_KEY`, `APP_LOGIN_TURNSTILE_SECRET` | Turnstile-widget med testhostens værtsnavn. Serveren tjekker token, værtsnavn, handling og loginforsøg hos Cloudflare. |
| `EBAY_APP_ID`, `EBAY_APP_SECRET`, `EBAY_ENVIRONMENT` | Vælg `sandbox` med sandbox-nøgler eller `approved-production` efter skriftlig eBay-godkendelse til prisreference og hjælp på tværs af markedspladser. |
| `IMAGE_MODERATION_KEY`, `IMAGE_MODERATION_MODEL` | Betalt Gemini API-projekt og en tilgængelig model med billedinput og struktureret svar. Indstillinger, kvoter og leverandørens databehandling skal valideres for testmiljøet. |
| `GOOGLE_WEB_DETECTION_KEY` | Valgfri servernøgle begrænset til Google Cloud Vision API. Aktivér Web Detection og konfigurér fakturering, kvoter og databehandling i testprojektet. |

Appens browserlogin bruger state, nonce og S256. Serveren verificerer brokerens signerede ID-token og udsteder derefter en app-session gennem et engangsflow, der kræver appens egen verifier. Android viser en sekscifret kode til at forbinde app og browser. Sessionen lever i hukommelsen og udløber efter højst otte timer. Serveren gemmer et hash af sessionstokenet, kan tilbagekalde det og rydder udløbne forsøg, sessioner og kvoter op. HTTPS-ingress skal undgå at logge query strings, cookies, tokens og request bodies.

Brug en særskilt brokerklient med fødereret login og kun de valgte Google-, Apple- og Microsoft-forbindelser. Deaktivér lokal e-mail/adgangskode, e-mail-links, anonyme forbindelser og andre selvregistreringsmetoder for appklienten. Verificér afvisningerne gennem den konkrete broker før åbning. Sociale konti kan stadig misbruges, så Turnstile og serverkvoter beholdes. Brokerens pris, eventuelle Apple-medlemskaber og billed-API'ernes forbrug afregnes særskilt.

Loginforsøg og providerkald begrænses server-side. Priser og billedkontrol har PostgreSQL-kvoter pr. konto og samlet for tjenesten på tværs af serverinstanser. Eksisterende jobruter accepterer fortsat verificerede API-tokens. Når den nye opsætning er slået til, kræver den eksisterende lagerupload desuden `X-Image-Consent: 1` og godkendt moderation. Markedspladsernes sessionsdata er adskilt pr. konto på Android WebView med profilunderstøttelse. Ældre WebView kan stadig åbne salgssider for den første konto på installationen. Ved kontoskift kræver indbygget opslag en WebView-opdatering.

## Pris, billeder og testgrænser

- eBay Browse leverer aktive fastprisannoncer. Appen viser kildelink, valuta, stand og opslagstidspunkt. Kilder med modstridende model, variant eller åbenlyst tilbehør afvises. Priser i kroner er omtrentlige. Det manuelle DBA-opslag er stadig tilgængeligt. Salgspriser, dansk markedspris og nypriser kræver tilsvarende godkendte kilder.
- Brugeren kan sende ét foto til billedsøgning med eller uden bekræftet model. Efter billedmoderation bruges eBays billed-API og, når konfigureret, Google Cloud Vision Web Detection. Kun præcise billedmatch på godkendte eBay-adresser bruges som kildesignal. For elektronik og værktøj kan kortfattede tekniske data tilføjes udkastet med kildehenvisning, når model og mærke stemmer, og to sælgere angiver samme strukturerede værdi. En ren visuel lighed udfylder hverken produktfakta eller pris. Sandboxdata mærkes og bruges ikke til prisforslag eller berigelse.
- Før sky-AI, lagerupload eller åbning af den indbyggede salgsformular kræves fotoaccept og godkendt billedkontrol. Ukendt resultat, manglende adgang, afvisning og leverandørfejl stopper den berørte billedoverførsel. Fotos til moderation og billedsøgning opbevares ikke af appens API. Leverandørernes behandling følger deres aftaler. Marketplace-formularen og publicering styres fortsat af markedspladsen og brugeren.
- Verificér den valgte broker, Turnstile, eBay, Gemini, billeder med både almindelige og forbudte motiver, fejl og falske positiver på en isoleret testserver. Test også kamera, reel download af begge modeller, skift mellem appkonti og marketplace-login på en fysisk Android-enhed. De automatiske tests bruger testdata og simulerede eksterne providers.

For at rulle testversionen tilbage vælges den forrige APK og testserverens app-opsætning deaktiveres. Eksisterende databaseposter og migrationshistorik bevares. Ovenstående aktiverer ingen produktionsudrulning.
