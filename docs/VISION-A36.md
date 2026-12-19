# Salgsassistent på Galaxy A36

## Brug

Vælg automatisk kladde i introduktionen. Indstillinger kan åbne introduktionen igen. Tag 1–4 billeder eller vælg dem fra galleriet. Første billede er hovedfoto. Tryk på et andet billede for at gøre det til hovedfoto. Tryk Færdig, når alle billeder er med.

Telefonen læser mærkater, mens Google sammenligner hovedfotoet med billeder på nettet. Et nyt hovedfoto eller udsnit koster en ny reservation. Supplerende billeder genbruger resultatet i den åbne kladde. Indramning ændrer kun analysen. De oprindelige annoncefotos bevares. Ved tvivl kan sælgeren vælge varen, tage et nyt hovedfoto eller trække en ramme. Ved en forkert genkendelse kan sælgeren rette fra resultatet.

Et klart match kan fortsætte til prissøgning og annonce. Automatisk åbning af en salgsside kræver tilvalg i introduktionen, en valgt og tidligere bekræftet salgsside, mindst tre prissammenligninger, pris og en gyldig kladde. Sælgeren skal selv logge ind, oplyse manglende fakta og godkende vilkår og udgivelse. Kun sælgeren vælger at gå til næste salgsside.

## Drift

- Preview bruger den eksisterende pakke `dk.lense.salgsrobot.preview.vision`, samme underskrift og et højere versionsnummer ved opdatering. Den lokale Gradle-opsætning vælger pakken og angiver `salgsVisionRelay` samt Firebase-konfigurationen for præcis den pakke. Prod har tom serveradresse. Brug aldrig Vision-nøglen som Firebase-konfiguration.
- Cloudflare Worker i `backend/vision-test/worker.mjs` bruger Node-kompatibilitet, D1-bindingen `DB` med `schema.sql` og hemmeligheden `VISION_KEY`. Ingen billedlogning. Google får et komprimeret JPEG-billede. D1 gemmer offentlige enhedsnøgler og pr. forsøg kun måned og et fingeraftryk af signaturen til afvisning af gentagelser.
- Kun enheder, som ejeren godkender, må registreres. Sammenhold telefonens installerede pakke og signatur før registrering. `VisionTest.status()` giver den offentlige nøgle og dens id til tabellen `devices`. Android Keystore bevarer den private nøgle ved opdatering. Afmelding sker ved at fjerne enhedens række.
- Serveren reserverer atomisk inden hvert Google-kald. Den tillader højst 900 forsøg pr. måned i Los Angeles-tid, også hvis et kald fejler. Google-nøglen er begrænset til Vision-metoden BatchAnnotateImages. Kun serveren vælger funktionen WEB_DETECTION, ét billede pr. forespørgsel. Ingen andre tjenester må bruge samme nøgle. Den separate PostgreSQL-tæller i den almindelige backend må ikke tilsluttes samme Google-kvote. Loftet gælder denne server og beskytter ikke mod anden brug af faktureringskontoen.

## Verifikation og tilbageførsel

Kør `npm test`, `npm test --prefix backend`, `node tools/verify-android-variants.mjs` og Gradle-opgaverne `:app:assemblePreviewDebug :app:testPreviewDebugUnitTest`. Kvotetesten kræver Node 24. Brug et godkendt testfoto med baggrund og sammenlign tælleren før og efter flere fotos. Genkendelse er vejledende. Offentligt testfoto af en [knivblok ved en kogeplade](https://commons.wikimedia.org/wiki/File:Knife_block_on_a_kitchen_counter_top.jpg) af [Stone Synergy](https://stone-synergy.co.uk/). Et andet [knivblokfoto](https://commons.wikimedia.org/wiki/File:Knifeblock.png) er af Ɱ.

Ved problemer vælges lokal genkendelse i introduktionen. Stop serveradgang ved at fjerne den registrerede enhed eller trække servernøglen tilbage. Bevar tælleren. Tilbagefør kode med en ny preview-opdatering med højere versionsnummer og samme signatur. Undgå afinstallation af hensyn til gemte kladder.
