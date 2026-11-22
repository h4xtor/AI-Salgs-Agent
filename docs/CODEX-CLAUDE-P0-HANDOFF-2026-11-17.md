# SALGSASSISTENT AI — CODEX / CLAUDE ENGINEERING HANDOFF
Dato: 2026-11-17 · Ejer: Lennart · Projekt: h4xtor/AI-Salgs-Agent
Arbejdstitel: Salgsassistent. INGEN domænekøb eller branding på nuværende tidspunkt.

## MÅL OG UFRAVIGELIGE KRAV
Byg en premium, privatlivsrespekterende mobilapp: brugeren tager produktfotos -> AI genkender varen og læser etiketter/modelnumre -> kildebelagt research på **tilsvarende** brugte varer -> tre præcist forklarlige prisforslag -> korrekt annonce og fragtforslag -> én tydelig godkendelses-/udgivelseshandling, hvor integrationen lovligt tillader det.
Fejl i genkendelsen ødelægger tilliden. Intet blindt produktgæt, falske priser eller påstande om publicering uden bekræftet platform-ID. Det er legitimt at svare "ukendt; tag billede af etiketten". Kvalitetsmål skal måles, IKKE påstås 100%.
Administrationsbackend (owner-only) er et førsteprioritets produkt; ingen marketing-landing page som substitut.
Genbrug eksisterende app, funktioner og kode. Ingen destruktive refaktoreringer, ingen overskrivning af fungerende logik uden begrundelse og tests. Brug Git worktrees og små reviewbare PR'er.

## VERIFICEREDE REPOFUNDS (main 17/11; ikke fuld kodeaudit)
- README: "version 2.3 (Android). Ikke testet på en rigtig telefon endnu".
- android/app/build.gradle: versionName **2.4**, versionCode 6 (README mismatch).
- package.json: Capacitor 7; HTML/CSS/JS app med Android wrapper. IKKE antag React Native.
- www/index.html loader local-prompts.js, market.js, publishers.js, app.js.
- www/app.js: settings/history og op til 30 fejl i localStorage, Anthropic og OpenAI-kompatible API-nøgler i klientindstillinger; default provider='local', localModel='e4b'; billeder nedskaleres til max 1024 px; AI-identification/research/listings; 120s timeout.
- www/local-prompts.js: lokal Gemma 4-prompt med synlige mærker/numre, size, condition guess, missing questions. Fungerer som tekstspec, men modelkvalitet ikke fysisk benchmarktestet.
- www/market.js: HTML-parsing/scraping via telefonbrowser fra eBay/DBA, kun udbudspriser; selectors og adfærden er skrøbelige og kan være i strid med platformvilkår. Ingen omgåelse af CAPTCHA/robots/login.
- www/publishers.js: injicerer formularfyldere i tredjepartssider; bruger selv trykker Udgiv. eBay "ikke afprøvet hele vejen". Risici: app store regler, terms, cookies, cross-origin, DOM-drift.
- Ingen verificeret produktionsbackend eller fysisk mobiltest. Ingen brugerdata eller credentials må kopieres til issues/PR'er.

## PRIORITET P0 — TESTBAR VISION/OCR-PIPELINE
En udskiftelig provider-adapter, ikke hardcode en model. Kandidater til egen sammenligning:
Gemini 4 Carbon og Argon, Claude Fable 5.2, GPT-6.1 Terra; specialiseret Google Cloud Vision/Azure Document Intelligence eller ML Kit/OCR på device; nuværende lokal Gemma 4 som offline-baseline. Tjek aktuelle API model IDs, vilkår, priser og faktisk tilgængelighed før integration.
Offentlig orientering: Roboflow Vision Evals 2026-11-16 har Gemini 4 Carbon øverst på en OCR-deltest (87,2%, foreløbigt kun én kørsel); dette beviser IKKE bedst til vores danske varefotos. Kilde: https://playground.roboflow.com/evals/ocr og https://playground.roboflow.com/evals
Design:
- Originalfotos krypteret/privat i objektlager; højopløst crop/tilt/lysoptimering for etiketter, vaske-/størrelsesmærker, serienumre og emballage; ingen obligatorisk 1024px-beskæring før OCR.
- Multi-image fusion, OCR evidence med bounding boxes/tekst + explicit unknown/low confidence, modelnumre valideres mod offentligt tilgængelige katalogdata når muligt.
- JSON-schema: product_type, brand, model_code, variant, size, color, material, visible_condition, missing_facts, evidence_by_image, ambiguity_flags, confidence per field, provider/version/cost/latency.
- Ikonisk logo alene må ikke behandles som bekræftet modelnummer; stand og ægthed kan ikke garanteres fra foto.
- Normal model -> sekundær stærk model når usikker/OCR mismatch; specialist OCR til tekst; menneskelige opklaringsspørgsmål kun for nødvendige usikkerheder.
- Dataset: min. 150–300 fotos med ekspertlabels på tværs af tøj, sko, elektronik, møbler, værktøj, negativcases, falske logoer, refleks/krøl, etiketter i lav belysning; særskilt blindt holdout og GDPR-sikkert ejerskab.
- Mål: exact-match brand/model/size, OCR character error, hallucination rate (critical), calibration/abstention quality, top-3 match, p50/p95 latency, cost/item, retries, timeout, crash/failure rate. Sammenlign alle providers på PRÆCIS samme dataset. Ingen model får "bedst" uden vores evidens.

## PRIORITET P0 — REEL PRISINTELLIGENS
Separat katalog/search/comp pipeline med **tilladte** API'er og dokumenterede kilder. Foretræk faktiske solgte priser når tilgængelige; adskil tydeligt solgte og annoncerede priser, land/valuta, fragt, stand, størrelse/modelvariant, dato, counterfeit/lot/multi-item. Dedupe, robust outlierhandling, currency FX med timestamp, lavt sample count -> tydelig usikkerhed, aldrig fabrikeret link.
Tre strategier: hurtigt, anbefalet, højere pris; vis forklaring/kilder og netto efter fragt/gebyrer, hvis kendt. Tradera/eBay officielle API'er undersøges; DBA/Vinted/GulogGratis kun autoriseret samarbejde eller deep link/manuel handoff, ikke skjult scraping/anti-bot bypass. Gennemgå publishers.js og market.js mht. compliance.

## PRIORITET P0 — ADMIN BACKEND (OWNER ONLY)
Design en brugbar, moderne admin-webapp, IKKE blot landing/dashboard mockup. Ejerlogin: separat rolle/superadmin explicit allowlist med MFA/WebAuthn, server-side authorization, RLS, sikker sessionsstyring, audit log, ingen tilgængelige admin-ruter for almindelige brugere.
KPI top: registreringer pr. time/dag/uge, DAU/WAU/MAU, aktiverede/forbundne platforme, uploads, AI jobs success/fail, uploads pr. bruger, kladder, annoncer pr. platform, pending/published/failed/sold/expired, verified sold vs selvrapporteret, konverteringsfunnel, model fejltyper/hallucinations-feedback, p50/p95 latency, toks/API/hosting cost, provider rate limits, storage/queues, publish errors og SLA. Filtrer efter tidsrum, platform, varekategori, provider/model/version og appversion; eksport aggregeret data.
Brugeradministration: Google / Sign in with Apple / Microsoft Entra Personal Microsoft accounts OAuth/OIDC, verified email when available, stable provider subject ID, duplicate account/linking policy, anti-bot (rate limit/device risk/email challenges), admin søgning og brugerstatus, ban/suspend/unban med grund, varighed og audit trail. Email alene er IKKE en fuldstændig identitet eller anti-omgåelsesgaranti; brug verified identity + linked auth IDs. Persondata ses kun af autoriseret administrator efter nødvendighed.
Moderering: uploadvalidering/content scanning, misbrug/ulovligt indhold flow, flagging, princip om minimal adgang til private billeder; billeder må kun fremvises efter legitim modereringsårsag, dokumenteret adgang og retention. Transparency/privacy, GDPR rettigheder, retention, dataminimering, DPA med leverandører, adgangskontrol. Mål hændelser på workflow; IKKE invasiv sessionovervågning.
Design: oversigt, live operations, jobs/errors, annonceside med status/jobhistorik, brugere, rapporter, providers/model benchmark, moderation queue, audit trail, security, config/feature flags. KPI-definitioner og dobbelttællingskontrol.

## PRIORITET P0 — BACKEND OG PLATFORM
Behold Capacitor app til v1 medmindre målinger taler for omskrivning; ny Python FastAPI eller TypeScript Nest/Fastify backend vurderes ud fra genbrug. Postgres, opgavekø (Redis/RQ/Celery eller tilsvarende), privat S3-compatible object storage, server-side AI gateway, OAuth/OIDC, typed JSON schema og migrations. Job-id, korrelations-id, idempotency key, retry/backoff/DLQ og stage-status for image -> OCR -> ID -> price -> listing -> publish.
Sikkerhed: aldrig put provider API secrets i mobil; HTTPS, encrypted server-side tokens/refresh tokens, CSRF relevant, input constraints, image upload AV/mime checks, file size limits, EXIF stripping eller kontrolleret retention, SSRF på billed-/URL-fetch, prompt-injection fra annoncer/kildetekst, RBAC, account deletion/export, audits.
Observability: OpenTelemetry traces, strukturerede redigerede logs, Sentry/privacy-safe crash reports, metrics og alarmer, mobil offline/retry, app-crash rate og cold start, synthetic checks.
100 brugere: dimensionér ud fra jobs/dag, fotos/job og model inference. Domæne er DNS/hostingadgang, IKKE GPU. Egen x280/HPADMIN kan bruges til udvikling/benchmark; ikke troværdig 24/7 production hosting eller til tung frontier model inference uden målt hardware/resiliens. Cloud API og hosting som v1 anbefales, undersøg økonomi.

## BEHOV/PRIORITERET IMPLEMENTERINGSPLAN
PR0: Reproducerbar audit + baseline (CI, tests, dependency audit, emulator/real-Android test, inventar af alle flows, feature flags), ret README versionkonflikt kun efter verifikation.
PR1: Eval harness + redacted curated testset manifest + per-provider interfaces + structured field confidence + golden tests (før modelvalg).
PR2: Server-side API skeleton, DB schema, migrations, secure uploads, private storage, jobs queue og idempotency.
PR3: OAuth Google/Apple/Microsoft + server authorization/secure session og owner admin RBAC, anti-bot + rate-limits.
PR4: Admin analytics/events/errors, bruger- og annonceoversigter med rigtig data og revisionslog.
PR5: Market data adapters med compliant public API/licensing, komp-match, 3 priser og evidens; fallback/uncertainty.
PR6: Publisher adapters, verificerede platform IDs, UX tag foto -> kvalitetstjek -> pris -> korrekt udgivelsesstatus.
PR7: Security/privacy/abuse/fault injection/load tests + fysisk Android og release gates.
Hver PR: ændringer, tests kørt, fixtures, kendte risici, rollback, screenshots og kvantitative kvalitetsmålinger. Ingen feature må påstås færdig uden integrationstest.

## FØRSTE ARBEJDSOPGAVE TIL CODEX
1) CHECK OUT repo og lav isoleret worktree/branch. Kortlæg alt (inkl. native Kotlin, test harness, scripts) før ændringer.
2) Kør eksisterende tests/builds hvis muligt, rapportér faktisk output. Ingen falsk grøn status.
3) Producer P0 risk register + endpoint/schema/diagram + eval protocol + første små, testbare ændringer med PR. Start med eval harness og infrastruktur for backend/admin (ikke branding).
4) Samarbejd med Claude: lås API/JSON-schema og del reviewkommentarer i GitHub issues/PR; uenighed noteres med evidens.
5) Angiv nøjagtigt, hvad der kører hvor, og hvad der endnu IKKE er deployet. Ingen remote PC/Claude service-tilgængelighed må antages.
6) Aldrig lægge produktionssecrets i GitHub eller chat. Ingen live brugerdata i benchmark uden samtykke.

## ACCEPTANCE CRITERIA FOR MVP
- 20+ rigtige mobiltests på varierede Android-enheder samt realistisk Android-testmatrix; ingen ukendt platform sign-in/publish påstås fuldautomatisk.
- Blind, reproducerbar modelbenchmark med fuld rapport, field confidence og abstention.
- Alle viste komps har ægte dokumenterbar URL, timestamp, valutasats og match-confidence; fejl i kilde => ingen opdigtet pris.
- 3 prisforslag med skelnen mellem sold og ask; konservativ hvis lav evidens.
- Ejer kan i admin spore: registrering -> upload -> job -> annonce -> eventuelt bekræftet salg, inklusive årsag til fejl, uden at lagre unødvendig PII.
- OAuth fungerer for Google, Apple, Microsoft med server-only adgangskontrol og testet suspension/ban, GDPR workflows.
- API keys/tokens væk fra mobil og fra logs; CI + end-to-end test med failure injection.
- Cloud deployment målrettet 100 initiale brugere designet efter dokumenteret kapacitets- og cost-model, ingen løfter om at lokal mobilmodel kan levere alt.

## REFERENCER
Repo: https://github.com/h4xtor/AI-Salgs-Agent
Bridge: https://github.com/h4xtor/h4xtor-bridge
Status for bridge: main README beskriver MANUEL Github postkasse; branchen feature/zero-extra-cost-auto-bridge har worker i AUTOMATION.md, men installation på X280/HPADMIN er ikke bekræftet fra denne ChatGPT-kontekst. Worker konfigureret til read-only agentværktøjer, altså IKKE kodeændringer.

GitHub issue: https://github.com/h4xtor/AI-Salgs-Agent/issues/1
