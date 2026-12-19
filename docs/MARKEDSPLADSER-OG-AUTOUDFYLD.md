# Markedspladser og autoudfyld

Lennarts krav efter test af **aisalg test** den 9. december 2026.

Hele idéen med appen er, at brugeren tager billeder, retter vareoplysningerne om nødvendigt og får en korrekt udfyldt annonce på den valgte markedsplads. Brugeren skal gøre så lidt manuelt som muligt. Vision og OCR leverer oplysningerne til kladden og skal kunne udskiftes. Autoudfyld skal fortsat fungere, når kladden har de nødvendige oplysninger og billeder.

## 1. Sæt login til markedspladser op i starten

- Vis de understøttede markedspladser tidligt i appen. Brugeren vælger, hvilke der skal forbindes, og logger selv ind på markedspladsens egen loginside. Vis, hvor opsætningen er færdig, og hvor der stadig mangler login.
- Genbrug brugerens session til annonceflowet. Når den er aktiv, skal appen kunne åbne formularen og udfylde den direkte. Når den er udløbet, viser appen den relevante loginhandling og giver brugeren mulighed for at fortsætte med samme kladde.
- Lad markedspladsen håndtere adgangskoder og ekstra logintrin. Hvis markedspladsen kræver CAPTCHA, ekstra bekræftelse eller blokerer adgangen, stopper appen og viser, hvad brugeren skal gøre.

## 2. Udfyld hele annoncen, og gør næste handling tydelig

Ved testen kunne de fleste af de afprøvede markedspladser efterlade hovedkategorien tom. Hovedkategori skal have samme prioritet som billeder og de øvrige nødvendige felter i annonceformularen.

- Vælg den korrekte **hovedkategori** og de påkrævede underkategorier for varen på den pågældende markedsplads. Kontrollér, at valget faktisk er registreret. Bed brugeren vælge, hvis appen mangler et sikkert match.
- Overfør kladdens billeder, titel, beskrivelse, pris, stand og relevante varespecifikke felter, som markedspladsen understøtter. Kontrollér, at billederne er optaget i formularen, og at de krævede felter indeholder de ønskede værdier. Brugeren skal kunne gennemse og godkende annoncen på markedspladsen.
- Håndtér det almindelige popup-vindue på **GulogGratis** med sidens egen luk-knap, når det dækker annonceformularen. Fortsæt derefter med kategori, detaljer og billeder. Følg login- og adgangshåndteringen ovenfor, hvis en dialog kræver brugerens handling.
- Behold skiltet efter autoudfyld. Vis pr. markedsplads, hvad der faktisk er udfyldt, hvor mange billeder der er kommet med, og hvad brugeren mangler at gøre. Bekræft først status for en udgivelse, når markedspladsen har bekræftet den.
- **Luk** øverst i markedspladsvisningen skal føre tilbage til annoncekladden i appen, også når brugeren har trykket **Udgiv**. I et flow med flere markedspladser er **Gå til næste markedsplads** en særskilt handling øverst til højre. Kun den handling åbner næste markedsplads.

## Hvad Test-grenen er afprøvet med den 13. december 2026

Lokale Chromium-formularer for DBA, GulogGratis, eBay og Tradera kan køres med `node --test tests/photo-to-draft.test.js`. De efterligner en annonce med to billedfiler, lokal billedvisning, hoved- og underkategori, stand, størrelse, mærke, model, titel, beskrivelse og valuta. Et manglende postnummer skal blokere forhåndsvisning. Kun brugeren må udgive. En ny udfyldning skal bevare brugerens rettelse og undgå en ekstra billedoverførsel. Testen måler hverken netværksupload eller markedspladsens accept.

### Live på Galaxy A36 den 14. december 2026

Prøvet med to rigtige varefotos, Gemma E2B på telefonens grafikchip og Lennarts egne login. Siderne ændrer sig, så kontrollér markup igen, hvis noget holder op med at virke.

**DBA**
- Startsiden er en formular i en indkapslet komponent. Den findes på `input[name=adType][value=recommerce]`.
- Hovedkategori, underkategori og produktkategori kommer frem én ad gangen. `www/dba-categories.js` giver stien for varerne i navnelisten; navnene er kontrolleret mod DBA's eget kategoritræ.
- Når alle felter og fotos er bekræftet, trykker appen selv det første **Fortsæt**. Det sker én gang pr. kladde og aldrig, hvis siden beder om samtykke.
- Fragttrinnet (`/recommerce/delivery/`) får en pakkestørrelse ud fra AI'ens skøn over mål og vægt. **Fortsæt** dér accepterer vilkårene for Fiks færdig og deler sælgerens adresse, så det trykker sælgeren selv. Bagefter vælger sælgeren den gratis annonce. Appen kører ikke på DBA's betalingssider.

**GulogGratis**
- Sidens egen AI foreslår kategorier, når fotoene er uploadet. Appen tager et præcist match eller første forslag i varens hovedgruppe.
- Stand og forsendelse er `dialog`-lister. Find listen på overskriften, for reklamen GG+ ligger også som åben dialog. Reklamen lukkes på krydset.
- Pris-feltet findes først, når forsendelse er valgt.
- Mangler cookien `firstid`, sender siden browseren til `gate.first-id.fr`. Annonceblokerende DNS stopper den adresse, og derfor sætter appen `firstid=0`.

**eBay** er ikke færdig. Trinnet "Confirm details" vælger standen og trykker **Continue to listing**. Derefter krævede eBay login, og resten er ikke prøvet.

### Valg af lokal vision

Fire syntetiske JPEG-filer på 1024 × 768 blev læst på en Windows-pc med LiteRT-LM 0.19.1, fire CPU-tråde, temperatur 0,1, seed 1 og en ny samtale pr. billede. Opgaven var kun at aflæse mærke, model og størrelse og lade manglende felter være tomme. Ét point kræver alle tre værdier korrekte. Tallene er enkeltmålinger uden indlæsningstid med en kort testprompt og kan ikke bruges til at forudsige hastigheden på en telefon.

| Model | Fil i GB | Korrekte mærkater | Sekunder pr. mærkat i rækkefølge |
| --- | ---: | ---: | --- |
| Gemma 4 E4B | 3,66 | 4/4 | 19,75 / 9,66 / 10,09 / 9,05 |
| Gemma 4 E2B | 2,59 | 3/4 | 8,77 / 7,50 / 6,95 / 6,69 |
| InternVL3-2B | 1,43 | 3/4 | 11,11 / 7,92 / 7,83 / 7,73 |
| LFM2.5-VL-3B INT4 fixB | 2,35 | 4/4 | 49,67 / 43,39 / 12,39 / 12,03 |

1. NORTHSTAR, N14-82 og 512 GB, 55 px, vandret.
2. ALBA, EU 42 og Cotton 100%, 42 px, −5°.
3. KYST, A0B128 og 120 W, 25 px, 8°. E2B udelod mærket.
4. Kun Made in Denmark og 100% Cotton, 46 px, vandret. InternVL udfyldte fejlagtigt mærke og model.

E4B forbliver standard, og E2B er det kompakte valg. De to filer fylder samlet 6,25 GB. Grænsen på 7 GB gælder modelfiler, inklusive delvise downloads. Arbejdshukommelse, cache, fotos og selve appen er separate. Der mangler blind test på rigtige brugtvarer med appens fulde prompt og flere fysiske telefoner.

### Tekstgenkendelse

ML Kit Latin 16.0.1 på Android 14 i haxi34 læste først KYST-koden som AOB128. Appens ekstra gennemløb ved dobbelt størrelse læste A0B128. Begge muligheder blev bevaret, og modelnummeret krævede bekræftelse. Genlæsning er begrænset til ét usikkert modelnummer pr. kørsel. Det er en konkret fejltest og kan ikke afgøre, hvilken tekstlæser der generelt er mest præcis.

### Cookievalg (19. december 2026)

Når en markedsplads viser et cookievalg, trykker udfylderen selv på ja/accepter (fx «Accepter alle», «Accept all cookies», «Acceptera alla», «OK») og fortsætter udfyldningen automatisk. Det gælder både et valg, der ligger klar ved sideindlæsningen, og et der dukker op undervejs. Den vælger aldrig «Afvis» eller «Indstillinger», og login, betaling, vilkår og CAPTCHA overlades fortsat til brugeren. Et cookievalg, der ligger i en indlejret boks fra en anden side (iframe), kan appen ikke trykke på; der venter den som før på brugeren.

## Accepttest på telefonen

Gennemgå det rigtige annonceflow på en fysisk Android-telefon for hver markedsplads, der understøtter autoudfyld. Start med brugerens valg af markedspladser, og kontrollér både et gyldigt login og et udløbet login. Brug en kladde med mindst to billeder, og kontrollér den viste hovedkategori, de krævede felter og at begge billeder er med. Kontrollér også GulogGratis-popup, skiltet efter autoudfyld og hver af handlingerne **Luk** og **Gå til næste markedsplads**. Notér resultatet pr. markedsplads og hvilke trin, der stadig kræver brugerens hjælp.
