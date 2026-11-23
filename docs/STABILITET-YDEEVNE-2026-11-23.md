# Stabilitet og ydeevne · 23. november 2026

## Formål
Ejerens ønske: appen skal køre stabilt og hurtigt. Tre konkrete, målbare forbedringer – alle additive, ingen eksisterende funktioner fjernet.

## S1 – Fejlgrænse ved rendering (ingen hvid skærm)
**Problem:** `render()` byggede visningen uden fejlhåndtering. Kastede en visning (fx en korrupt gemt vare med `listings: { dba: null }`), blev `app.replaceChildren` aldrig kaldt → **hvid skærm**, og brugeren kunne ikke komme videre uden at geninstallere.
**Løsning:** `try/catch` omkring visningsopbygning. Fejlen logges (`logError('render-<skærm>')`) og brugeren får en sikker skærm: "Noget gik galt ved visningen – dine gemte varer er ikke slettet" + knap "Til forsiden".
**Test:** ny browser-test injicerer en ødelagt vare, åbner den, ser fejlskærmen og kommer tilbage til forsiden.

## S2 – Validering af gemte data (korrupt localStorage)
**Problem:** `history` blev læst ukritisk fra localStorage. En korrupt værdi (streng/objekt i stedet for liste) ville få `history.map`/`.filter` til at kaste ved opstart eller i visninger.
**Løsning:** `history` valideres til en liste af objekter med `id`; `settings` accepteres kun som ikke-array objekt (ellers DEFAULTS); `errorReport` tåler ikke-liste fejllog.
**Test:** ny browser-test korrumperer `sr.history`, `sr.settings` og `sr.errors` → appen starter normalt uden JS-fejl.

## S3 – Debounced historik-skrivning (hastighed ved redigering)
**Problem (målt ved kodeinspektion):** hvert tastetryk i en kladde kaldte `applyDraftEdit → persistResult → saveHistory → localStorage.setItem('sr.history', …)` – dvs. **hele historikken (op til 30 varer med base64-billeder) blev serialiseret og skrevet ved hvert eneste tastetryk**. På en telefon giver det mærkbar jank under redigering.
**Løsning:** `saveHistory()` debounce'es (400 ms). `pagehide` **og** `visibilitychange → hidden` flusher øjeblikkeligt (review #51: Android sender ikke altid `pagehide`, når systemet dræber appen i baggrunden), så intet går tabt ved reload, luk eller baggrund. Alle eksisterende reload-tests består uændret.
**Måling (browser-test):** 19 tastetryk i titelfeltet + flush giver **≤2 historik-skriv** (testen måler faktiske `setItem`-kald). Før ændringen: ét skriv pr. tastetryk (kodeinspektion). Ingen opfundne ms-tal.
**Test:** ny browser-test tæller skriv under typing og beviser at redigeringen overlever reload (pagehide-flush).

## Bevaret
- Alle eksisterende flows, visninger og tests er uændrede og grønne.
- `account.js` havde allerede timeouts (connect 6 s, read 22/32 s) – urørt.
- Draft-billeder gemmes allerede i IndexedDB med kø (`draftWrites`) – urørt.

## Testet (faktisk kørt, Node 24, Windows)
- `npm ci`: 101 pakker, 0 sårbarheder.
- `npm test`: se PR-beskrivelsen for samlet resultat (unit + e2e, 3 nye browser-tests).
- `node tools/verify-android-variants.mjs`: se PR-beskrivelsen.
- Fysisk Android-test ikke kørt her (CI bygger aisalg test ved merge).

## Begrænsninger
- Debounce 400 ms er et skøn, ikke en målt optimal værdi; pagehide-flush garanterer at data ikke tabes.
- Fejlgrænsen fanger visningsfejl – ikke asynkrone fejl i pipelines (de har allerede `fail()`/`logError`).
- Hastighedsforbedringen er målt som antal skriv, ikke som ms på fysisk telefon.

## Risiko og rollback
Lav risiko: additiv try/catch + validering + debounce med flush. Rollback: revert via PR.
