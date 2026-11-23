# Swipe-tilbage og navigation · 23. november 2026

## Problem
Androids tilbage-knap og swipe-gesture (gesture-navigation) **lukkede appen**: Capacitor 7's `BridgeActivity` har ingen tilbage-håndtering, og `MainActivity` registrerede ingen callback. Systemets tilbage gik derfor direkte til `activity.finish()`. Appens JS-historik (`pushState` pr. skærm) fandtes, men intet routede Android-tilbage ind i den.

## Løsning
1. **Native (`MainActivity.java`):** `OnBackPressedCallback` registreres i `onCreate`:
   - WebView'en har historik → `web.goBack()` (appens skærme navigeres via eksisterende `popstate`).
   - Ingen historik (forsiden) → `moveTaskToBack(true)`: appen sendes i **baggrunden uden at lukke**. Kladder, historik og AI-model bevares; genåbning fortsætter hvor brugeren slap.
   - Salgsside-vinduets egen tilbage-callback (`LocalAiPlugin`, registreres senere mens vinduet er åbent) vinder fortsat i dispatcher'en – uændret.
2. **In-app swipe (`www/app.js`):**
   - **Højre-swipe = tilbage** (`navigateBack`: historik først, ellers forsiden; fra forsiden sker intet destruktivt – toast).
   - **Venstre-swipe på resultatet = næste platformsfane** (wrap-around).
   - Swipes kaprer ikke interaktive elementer (felter, knapper, links, faner, prisknapper, billedkarussel, sammenligningsliste) og ignoreres ved lodret bevægelse, multi-touch og langsomme bevægelser (>700 ms).
   - Lille hint på resultatet: "Swipe til venstre for næste platform · til højre for tilbage".
3. **Tilbage under kørsel afbryder den:** `popstate` fra 'working' til forsiden incremente `runId` og stopper pipeline'n (før fortsatte den i baggrunden og kunne hoppe til resultatet senere).

## Bevaret
- Eksisterende tilbage-adfærd via browser-historik (claude-flow [12]: resultat→forside, frem→resultat, indstillinger→resultat) er uændret og grøn.
- Alle skærme, knapper og flows er urørt; swipe er additivt.
- Salgsside-vinduets tilbage (web.goBack/closePublisher) er urørt.

## Testet (faktisk kørt, Node 24, Windows)
- `npm ci`: 101 pakker, 0 sårbarheder.
- `npm test`: exit 0. Unit: 21 + 24 + sale-guard + 7 + 6 + 18 bestået, 0 fejlet. E2e: 106 + 21 + 57 + 10 bestået, 0 fejlet.
  - Ny browser-test: højre-swipe går tilbage til forsiden **med kladden bevaret**; lodret swipe og swipe på tekstfelt ignoreres.
  - Nye e2e-asserts: swipe-hint vises; venstre-swipe skifter platformsfane (eBay→DBA).
- `node tools/verify-android-variants.mjs`: alle checks PASS (inkl. Claude's nye "Only the Test app can update itself").
- Android: `:app:testPreviewDebugUnitTest` kørt lokalt med JDK 21 + SDK (se PR for resultat). **Fysisk telefon-test af swipe-gesture og baggrunds-adfærd mangler** – kan kun verificeres på enhed (orkestrator/Lennart).

## Begrænsninger
- Gesture-navigation (swipe fra skærmkant) er systemets og kan ikke testes i browser; den native callback er compile-verificeret, men kræver fysisk test.
- `moveTaskToBack` sender appen i baggrunden; Android kan senere dræbe processen under hukommelsespres (normalt Android-livscyklus). Kladder/historik er gemt i localStorage/IndexedDB og overlever.
- In-app swipe er bevidst konservativ (ingen kapring af felter/lister) for ikke at bryde redigering og scroll.

## Risiko og rollback
Lav risiko: additiv callback + additive touch-lyttere (passive). Rollback: revert af merge-commit via PR (ingen force-push).
