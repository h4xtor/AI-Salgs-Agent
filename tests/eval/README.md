# Vision- og OCR-evaluering

PR1 indfører en lokal, provideruafhængig scorer. Kontrakten beskriver, hvordan en kommende OCR/vision-runner eksporterer ét resultat pr. vare med samme format for lokal Gemma, ML Kit og cloud. Scoreren kører offline, behøver ingen modelnøgler og skriver kun målinger og opaque run-metadata til stdout. Identifikationsschema og runner-adapterne koordineres med Claude i issue #1.

## Kør

~~~sh
node --test tests/eval/score.test.js
node tests/eval/score.js --synthetic
node tests/eval/score.js --fingerprint path/to/manifest.json
node tests/eval/score.js path/to/manifest.json path/to/run.json
~~~

[synthetic.json](./synthetic.json) er reference for formatet og et regneeksempel med fiktive resultater. Dets hashes er pladsholdere. Den syntetiske kørsel har 4 holdout-rækker, 1 timeout, model exact match 1/3, top-3 2/3 og CER 4/10. Tallene kontrollerer scoring og er ingen måling af et produktionssystem.

## Manifest og runner

- Manifest har formatversion 1, dataset-ID, kind (synthetic eller measured) og cases. Hver vare har stabilt, tilfældigt ID, opaque group_id for samme fysiske vare eller billedfamilie, kategori, split (dev eller holdout), referencefelter og én eller flere billeder med ID og SHA-256. Et foto-ID er lokalt for varen. Ukendte observationer er null. Udelad et referencefelt eller en OCR-transskription, hvis det endnu ikke er mærket.
- Dispatch kun billeder og opaque IDs til runneren. Bekræft billedehash før dispatch. Gem labels og holdout-manifest hos evaluatoren. Fingerprint er SHA-256 af UTF-8 JSON.stringify på det parsede, uændrede manifest. Scoreren kræver samme fingerprint og præcis ét resultat pr. vare i det valgte split.
- Run har samme version og kind samt split, manifest_sha256, provider, model_version og config_id. Sidstnævnte identificerer prompt, adapterversion, OCR/preprocess, timeout og retry-policy. Gem hardware/runtime og run-timestamp i det private forsøgsnotat. Frys opsætningen før holdout. Samme datasæt, split og formatversion er betingelsen for sammenligning.
- Rækker har case_id, status (ok, timeout, crash, error), end-to-end latency_ms og cost_usd, som kan være null ved manglende måling, og attempts inklusive første forsøg. Tidsmålingen dækker preprocessing, provider og retries. Skel mellem cold start og varm kørsel i config_id.
- Succesrækker med identification bruger brand, model_code, size og confidence pr. påstået felt. Null er abstention. Andre felter fra identifikationsschemaet kan følge med uden at indgå i PR1-scoringen. ocr_by_image knytter læst tekst til det enkelte billede. Gem originale boxes, OCR-kilde og begrundelse i runnerens separate evidens. model_candidates har højst tre forskellige modelkoder, med primær påstand først. Ved abstention holdes listen tom. Fejlede rækker indeholder alene status og driftsmålinger.
- Mærk dataset-kind redeligt. measured betyder, at data-teamet har verificeret oprindelse, labels, billedhashes og reelle modelkald. Programmet verificerer format og tilhørsforhold.

## Holdout og målinger

Start med mindst 30 varer fra ejerens godkendte fotos, og opbyg 150–300 fotos over tøj, sko, elektronik, møbler og værktøj. Medtag refleks, krøl, lavt lys, logo uden model, falsk/efterlignet logo, umærkede varer og tomme billeder. Mærk med to personer ved uenighed. Læg alle fotos og varianter af samme vare, også crops, i ét split. Match af bytehash fanger dubletter, og group_id håndhæver ét split pr. familie. Næsten ens billeder kontrolleres under kuratering. Mål på originale fotoafledninger med bevaret læsbarhed. Fjern PII, adresser, EXIF og unødvendige serienumre før eksport. Private billeder, labels, nøgler og rå resultater lagres uden for repoet.

- Exact match for brand/model/størrelse bruger NFC, trim og fold af whitespace. Case og tegnsætning skal stadig matche. Fejlede forsøg tæller i nævneren på kendte cases. Ukendt og umærket er særskilt.
- Claim error rate viser forkerte påstande og påstande mod ukendt sandhed divideret med alle påstande på mærkede cases. Dækning, korrekt abstention, Brier og ECE rapporteres med separate nævnere. Ekspertreview bør bekræfte hallucination og understøttende evidens, når en forkert påstand alene ikke afgør årsagen.
- Top-3 måler kendte modelkoder. CER summerer Unicode-redigeringsafstand pr. mærket billede divideret med summen af referencekarakterer. En manglende OCR-prediction tæller som tom tekst, og dækningshuller vises. Null markerer målinger uden nævner.
- Latency bruger nearest-rank p50/p95 over observerede tider. Hele eksemplets cost-gennemsnit kræver cost på alle rækker. Deltotal og sample count gør mangler synlige. Registrér status og retry for hver vare, også ved timeout og crash.

Evalresultater skal følge provider + præcis modelrevision + konfig + datasplit. Sammenlign dæknings- og fejlmål sammen med exact match. Afgør krav til abstention og accept med ejeren efter første blindkørsel. PR1 berører kun test/eval. Rollback er revert af PR'en.
