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

## Hvornår er det klar til Test?

Gennemgå det rigtige annonceflow på en fysisk Android-telefon for hver markedsplads, der understøtter autoudfyld. Start med brugerens valg af markedspladser, og kontrollér både et gyldigt login og et udløbet login. Brug en kladde med mindst to billeder, og kontrollér den viste hovedkategori, de krævede felter og at begge billeder er med. Kontrollér også GulogGratis-popup, skiltet efter autoudfyld og hver af handlingerne **Luk** og **Gå til næste markedsplads**. Notér resultatet pr. markedsplads og hvilke trin, der stadig kræver brugerens hjælp.
