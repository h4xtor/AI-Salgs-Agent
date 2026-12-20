# Tradera via Traderas eget API

## Forløb i appen

1. Sælgeren trykker Udgiv med Tradera valgt.
2. Første gang åbner Traderas login (`api.tradera.com/token-login`) i browseren. Sælgeren logger selv ind med den metode, Tradera tilbyder (Google, e-mail m.fl.), og godkender, at appen må oprette annoncer. Siden viser "Tradera er forbundet". X fører tilbage til appen.
3. Appen foreslår kategori og skick. Sælgeren kan rette begge.
4. Serveren opretter annoncen med `autoCommit: false`: fast pris i SEK i 30 dage, svensk titel og beskrivelse og billederne. Annoncen er ikke udgivet.
5. Kun sælgerens tryk på **Udgiv på Tradera** udgiver (`commit`). **Ikke nu** udgiver aldrig. Appen og testene trykker aldrig selv.

Kører serveren ikke, bruger appen den tidligere vej med browseren og udklipsholderen.

## Server

`backend/tradera-test/worker.mjs` er en separat Cloudflare Worker, `aisalg-tradera-test`, på samme workers.dev-underdomæne som Vision-relayet. Appen finder adressen ud fra `salgsVisionRelay`. Den bruger Vision-relayets D1-database og læser kun tabellen `devices` (godkendte telefoner med signatur). Den rører ikke Vision-nøglen eller grænsen på 900.

- Offentlige værdier: `TRADERA_APP_ID = 1008513` og `TRADERA_PUBLIC_KEY`.
- Hemmelighed: `TRADERA_APP_KEY`. Ejeren indtaster den selv med `npx wrangler secret put TRADERA_APP_KEY`. Den må aldrig stå i Git, chat eller log.
- Sælgerens token gemmes krypteret i D1 og forlader aldrig serveren.
- Ingen betalte tilvalg (`expoItemIds`) sendes.

Opsætning, når Vision-relayets konto og D1-navn kendes:

1. `npx wrangler login` (ejeren, samme Cloudflare-konto som Vision).
2. `npx wrangler d1 execute aisalg-vision-test --remote --file backend/tradera-test/schema.sql` (opretter kun nye `tradera_`-tabeller).
3. `npx wrangler deploy` i `backend/tradera-test` (bruger `wrangler.jsonc`).
4. `npx wrangler secret put TRADERA_APP_KEY --name aisalg-tradera-test` (ejeren skriver nøglen).
5. Hos Tradera (udviklerens app-indstillinger):
   - Accept Return URL: `https://aisalg-tradera-test.ingolfstar-ba5.workers.dev/tradera/accept`
   - Reject Return URL: `https://aisalg-tradera-test.ingolfstar-ba5.workers.dev/tradera/reject`
   - Display token on return URL: **fra**

## Begrænsninger

- Traderas API kan ikke lave en kladde, der kan ses på tradera.com. Den klargjorte annonce kan kun udgives fra appens dialog.
- Fragt sendes ikke endnu. Tradera kan afvise annoncer uden fragtvalg i nogle kategorier; fejlen vises i appen.
- Lukker Android appen, mens browseren er åben, skal sælgeren trykke Udgiv igen. Loginet bevares på serveren.
- shortcut: signerede kald kan gentages inden for 2 minutter; tilføj en nonce-tabel, hvis serveren bruges uden for privat test.

## Test

`node --test backend/tradera-test/worker.test.mjs` og `npm test` (testen "Tradera API prepares …"). Begge bruger en efterligning af Tradera og udgiver intet.
