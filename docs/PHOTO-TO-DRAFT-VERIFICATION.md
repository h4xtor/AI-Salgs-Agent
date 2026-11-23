# Foto til dansk salgskladde · 19. november 2026

## Flow og flaskehalse

Kamera og galleri accepterer op til fire billeder. Browseren læser EXIF-retningen og tegner en variant på højst 1024 px til vision samt en variant på højst 2560 px til offline tekstlæsning med bundlet ML Kit. Standardmodellen lokalt er Gemma 4 E4B gennem LiteRT-LM. Indstillingerne tilbyder også E2B, Anthropic eller en OpenAI-kompatibel tjeneste. Den lokale model får oversigtsfoto og højst ét foto mere. Cloud-flowet kan få et særskilt udsnit af mærkaten. Identifikationen leverer produkt, mærke, model, observationer og spørgsmål. Priser beregnes fra sammenligningsdata og vises særskilt. Udkastet kan redigeres og kopieres.

Gennemgangen startede ved 57881bb. Et genåbnet udkast mistede 2560 px-varianten, fordi appen kun gemte 1024 px-varianten i localStorage. Ekstrabilledet med flest OCR-tegn fortrængte ofte typeskiltet. Aflæste specifikationer konkurrerede med modellens fritekst, og den danske annonce kunne overtage svar om stand, funktionalitet, tilbehør og pris uden belæg. Regenerering erstattede felter, som sælgeren havde redigeret.

Den fulde fotokladde lagres nu versioneret i IndexedDB med en kompatibel mindre kopi som reserve. OCR prioriterer typefelter og læsbare specifikationer og holder konflikter åbne til review. Serienumre kan ikke tjene som modelevidens. Den danske kladde samles deterministisk fra identitet, aflæste felter, konkrete visuelle forslag og sælgerens oplysninger. Valgt pris, prisforslag og kopieret tekst holdes adskilt. Manuelt redigerede felter gemmes pr. platform og overlever regenerering og en genåbning via historikken.

## Før og efter via appens normale flow

Billeder og markedssvar er testdata. Browserens vision- og OCR-adaptere giver kontrollerede svar, så samme input kan sammenlignes. OCR-målingen nedenfor bruger derimod rigtig ML Kit.

| Case | Før på 57881bb | Efter | Sælgerens ekstra rettelser i efter-test |
| --- | --- | --- | --- |
| Skarp laptopmærkat | Titel "Flot vare". Testmodellens ubegrundede fungerende stand, oplader og 999 kr. blev kopieret videre. Titel og beskrivelse krævede rettelse. | "Bærbar computer Northstar N14-82" med 512 GB, 16 GB RAM, synlig ridse, sælgerens strømkabel og valgte stand. | Ingen i de kontrollerede tekstfelter. Salgspris vælges bevidst, hvis den skal bruges. |
| EXIF-roterede løbesko, genåbnet kladde | OCR fik 663×1024 px. Modellen tilbød EU 41, og størrelsen skulle tilføjes i opslaget. | OCR fik 1656×2560 px. "Løbesko" med mærkatens EU 42 og gemt sælgernote. | Ingen. |
| Tre laptopfotos, 256 GB og 512 GB på forskellige mærkater | Det teksttunge emballagefoto blev valgt som ekstrabillede, og appen fortsatte uden tjek. | Relevante mærkatfoto blev valgt. Lagerfeltet startede tomt, og sælgerens 256 GB blev bevaret. | Én bekræftet værdi. |
| Sløret foto uden læsbar tekst | Uunderbygget model/mærke skulle fjernes, og testmodellens sælgende fritekst var stadig i annoncen. | Efter at have fjernet AI'ens bud i review stod der "Kontorstol" og fragt. | Mærke og model blev ryddet i testens review, hvor de var AI-forslag. |

Supplerende kontrolforløb dækker at fjerne en næsten ens modelkode og et serienummer, at gemme flere fotos, når localStorage er fuld, og at lade en sen sælgerrettelse erstatte en værdi fra sælgerens første note. Et mærke foreslået alene af modellen kræver også gennemgang. Cloud-fixturen gennemførte identifikation og prisopslag med eksisterende API-formater. Sælgerens 256 GB havde forrang over OCR's 512 GB. Browserprøven gennemførte også prisvalg, redigering, regenerering, samlet kopi, eksport af kladdetekst via en lokal mock og genåbning i historikken.

De fire lokale danske cases brugte **ét modelkald mod to**. Identifikationen bruger stadig den nuværende Gemma, og antallet af visionbilleder er fortsat højst to lokalt. Der er ingen afregning pr. modelkald ved lokal kørsel. Cloud-fixturen brugte ét visionskald og ét eksisterende markedsopslag. Den anvendte ingen betalte API'er.

## Faktisk Android OCR

På API 34-emulatoren med flytilstand læste den oprindelige APK tre af tre kendte modelnumre korrekt fra 2560×1920 px. Ved appens 1024×768-variant var ét af tre korrekt. Forskellen omfatter både opløsning og JPEG-profil. EXIF-rotation blev anvendt i begge varianter. Fotoet uden tekst gav nul tekstlinjer.

| Syntetisk mærkat | OCR ved 1024 px | OCR ved 2560 px |
| --- | --- | --- |
| Canon EOS 250D | EOS 250D · 0,61 s | EOS 250D · 3,83 s ved kold OCR |
| Lille Omron S8VK-G12024 | SBVK G12024 · 0,57 s | S8VK-G12024 · 1,93 s |
| Sløret og EXIF-roteret Makita DHP482Z | DHP4822 · 0,51 s | DHP482Z · 1,87 s |

Baseline efter genåbning brugte 1024 px og gentog fejlene på Omron og Makita. Efter opdatering på emulatoren beholdt en ældre kladde sine fire små billeder. Den tidligere accepterede kode DHP4822 blev markeret til bekræftelse. Efter ny import, tvungen lukning og genåbning beholdt appen alle fire 2560×1920-versioner og alle fire 1024×768-versioner. I den endelige signerede APK læste ML Kit tre af tre modelnumre korrekt og gav nul linjer for fotoet uden tekst. Selve OCR'en på fire fotos efter genstart tog 9,06 s i den endelige APK, mod 2,03 s målt for den ældre kladdes 1024 px-billeder efter genåbning.

I en kontrol med samme JPEG-kvalitet fejlede den lille Omron-kode ved 1024 px for både 0,85 og 0,92. Ved 2560 px læste ML Kit den korrekt ved begge kvaliteter. Makita-koden kunne i kontrolkørslen også læses ved 1024 px, mens 2560 px gav flere korrekte tekstlinjer. Tallene beskriver de syntetiske mærkater og den anvendte emulator.

## Faktisk visionkald

Gemma 4 E4B gennemførte én før- og én efterkørsel på Windows CPU, med samme 1024×768-foto fra appen, samme native OCR-evidens og samme indstillinger for generering. Begge identificerede Makita DHP482Z og 18V. Den nye instruktion gav `Boremaskine` som dansk produkttype og undlod den generelle vurdering af stand. Den angav sort, selv om mørkegrå fra den første kørsel lå tættere på testbilledet. I opslaget markeres farve som en observation fra billedet. Begge svar spurgte til batteri og oplader.

Appen med den første forbedrede kode tabte stadig spænding og omdrejningstal fra ML Kits linje `18V 0-1900 min-1`, fordi mærkaten manglede særskilte feltnavne. Den endelige signerede APK kørte ML Kit offline, viste de to værdier i review og skrev dem ind i DBA-kladden `Boremaskine Makita DHP482Z` som `Spænding: 18V` og `Omdrejningstal: 0-1900 min-1`. Dette kladdeforløb afspillede Gemmas faktiske Windows-svar og simulerede markedssøgningen lokalt. Der var ingen rigtige markeds- eller publiceringskald. De samme værdier er dækket af en parserprøve og en reproducerbar browsertest.

Før tog selve genereringen 54,27 s og hele kaldet 69,47 s. Efter var tallene 47,22 s og 49,14 s. Den gamle instruktion kørte først, så opstart og cache var forskellige. Ét billede på Windows CPU siger ikke noget sikkert om hastighed på Android eller om en ny model ville være mere præcis. Model og antal visionskald er de samme.

## Filer og testkommandoer

- App og kladder i www/app.js, www/draft-pictures.js og www/index.html.
- Mærkatevidens og modelprompt i www/ocr.js og www/local-prompts.js. Eval-kilden er ajourført i docs/schemas/identification.schema.json og tests/eval/from-app.js.
- Portable tests i package.json, package-lock.json, tests/browser.js samt eksisterende lokale og cloud-suiter. Nye regressioner ligger i tests/photo-to-draft.test.js og tests/ocr-label-evidence.test.js. Git ignorerer browsertestbilleder.
- Fra repoets rod med Node 24. Kør `npm ci`, `npx playwright install chromium` og `npm test`. Den uændrede baseline bestod 193 eksisterende kontroller med den portable testopsætning. Efter ændringerne bestod 230 kontroller for marked, OCR, evaldata og browserflow.
- Med JDK 21 og SDK 35. Kør `npx cap sync android`, derefter `android/gradlew.bat -p android -PsalgsPreview=true :app:testDebugUnitTest :app:assembleDebug`. Androids eksisterende enhedstest bestod, og APK'ens signatur blev kontrolleret. APK'en er et lokalt testbyg.

Markedsdata, fysisk telefon, fysisk kamera og rigtige cloudkald kræver særskilt verifikation. Testene afprøver kladder med testdata.
