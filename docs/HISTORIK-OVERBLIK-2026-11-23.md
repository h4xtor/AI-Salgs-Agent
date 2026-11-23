# Historik: sletning og "Mine opslag"-overblik · 23. november 2026

## Ejerens ønske
1. Kunne fjerne den sidste vare i historikken (og enkelte varer generelt).
2. Kunne gennemse alle sine opslag og få et overblik over, hvor man har annonceret via robotten.

## Ærlighedskrav (regel 4)
Appen publicerer aldrig selv – brugeren trykker Udgiv på salgssiden. Appen kan derfor **ikke** vide, om en annonce er udgivet. Overblikket viser kun det, appen faktisk ved:
- **"Kladde"**: kladden findes til platformen, men salgssiden er ikke åbnet via appen.
- **"Åbnet [dato]"**: salgssiden blev åbnet med kladden (registreres i `publish()` efter `openPublisher` lykkes, gemmes som `listingOpened[platform]` på varen).
- Aldrig "Udgivet"/"Solgt" – det ville være opdigtet status.

## Ændringer
- **`removeHistory(id)`**: bekræftelsesdialog, fjerner varen fra historikken (persistent), nulstiller `state.result` hvis den var åben.
- **Forsiden:** knappen **"Fjern seneste vare"** under "Seneste varer" (bekræftelse) + knappen **"Mine opslag – overblik"**.
- **Ny skærm `overview` ("Mine opslag"):** alle varer med billede, navn, dato, pris, platform-chips (kladde/åbnet) og "Fjern"-knap pr. vare. Tryk på varen åbner den (eksisterende `openHistory`). Tom-tilstand med guidance. Tilbage-knap + indstillinger-tilbage understøtter overblikket.
- **`publish()`:** registrerer `listingOpened[pf] = Date.now()` efter salgssiden er åbnet; gemmes via `persistResult`.
- **CSS:** `.overview`, `.overview-row`, `.chip`, `.chip-open`, `.overview-del` (additivt, bruger eksisterende tema-variabler).

## Bevaret
- Eksisterende historik-visning på forsiden (`.hist-item` markup uændret – tests klikker den stadig).
- "Ryd historik" i Indstillinger (slet alt) er urørt.
- Alle flows, modeller og integrationer urørt; overblikket er en additiv skærm.

## Testet (faktisk kørt, Node 24, Windows)
- `npm ci`: 101 pakker, 0 sårbarheder.
- `npm test`: se PR-beskrivelsen for samlet resultat (unit + e2e).
  - Ny browser-test: overblik viser "DBA: åbnet" efter publish, ærlig hint-tekst, åbning af vare fra overblik, sletning → tom-tilstand, historikken tom på forsiden.
  - Ny browser-test: "Fjern seneste vare" med bekræftelse.
- `node tools/verify-android-variants.mjs`: se PR-beskrivelsen.
- Fysisk Android-test er ikke kørt her.

## Begrænsninger
- "Åbnet" registreres kun når salgssiden åbnes via appens knap. Åbner brugeren platformen manuelt (fx via "Søg selv"-links), ved appen det ikke.
- Køretøjs-flowet (tekst-kopiering) registrerer ikke åbnings-status (ingen salgsside åbnes).
- Sletning er permanent (bekræftelse gives); ingen fortryd-funktion endnu.

## Risiko og rollback
Lav risiko: additiv skærm + to knapper + ét felt (`listingOpened`). Rollback: revert via PR. Ældre gemte varer uden `listingOpened` vises korrekt som "kladde".
