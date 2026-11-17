# Salgsassistent backend · PR2

Et Fastify/Node 24 API med Postgres og et privat S3-kompatibelt lager. Android-klienten har endnu ingen produktionsintegration med API'et. Lokale indstillinger, annoncer og fotos overføres derfor først ved den særskilte klientintegration.

## Lokal opsætning og test

Kør npm ci og npm test under backend/. Standardtesten omfatter lokal JWT-validering, API-requests, billedvalidering og en signeret S3-request til en lokal wire-fixture. Sæt SALGS_TEST_DATABASE_URL til en dedikeret testdatabase med ret til at oprette testroller og -skemaer, hvis Postgres-integrationen også skal køres. CI bruger en isoleret Postgres-service.

Kør sql/000-roles.sql som DB-administrator og sql/001-baseline.sql som migrationsrollen i et betroet skema. Begge filer køres før første startup. Giv de tre grupper salgs_api, salgs_worker og salgs_cleanup USAGE på skemaet, og giv hver sin loginrolle ét medlemskab. Knyt aldrig worker- eller cleanup-medlemskab til API-loginrollen. Brug roller uden SUPERUSER og BYPASSRLS. Startup verificerer RLS og API-medlemskab. API-job og billedrelationer har fælles brugeridé og sammensatte fremmednøgler.

Nødvendig konfiguration for npm start:

| Miljøvariabel | Betydning |
| --- | --- |
| DATABASE_URL | Beskyttet Postgres-URL til migrations-oprettet API-login. Fjernforbindelser kræver verificeret TLS. Lokal loopback er til udvikling. |
| OIDC_ISSUER, OIDC_JWKS_URI, OIDC_AUDIENCE | Betroet HTTPS-issuer/JWKS og særskilt API-audience. JWT access token med typ at+jwt, RS256, stabilt sub og salgs:app scope. |
| S3_BUCKET, S3_REGION, S3_ENDPOINT | Privat bucket med public-access blokering og AES256 SSE. S3_ENDPOINT er valgfrit, betroet HTTPS-endpoint for kompatibelt lager. |
| TRUSTED_PROXY | Sæt kun den betroede ingress-IP/CIDR, hvis den sanerer forwarding-headers. Default stoler ikke på forwarding-headers. |
| PORT, HOST | Default 3000 og 127.0.0.1. Terminer HTTPS i egen ingress, begræns ingress-body/timeout, og hold runtime-porten privat. |

S3-identiteten kommer fra serverens credential chain. Giv kun PutObject på upload-præfikset til API'et. Workerens identitet skal senere få læseadgang til tildelte fotos. Deployment skal verificere krypterings- og bucketpolicyen hos den valgte tjeneste. Der findes ingen offentlig objekt-URL, signed URL eller fotolæser i denne PR.

Lokalt på Windows bestod seks tests med Postgres 18.6, herunder rollegrænser, replay, lease og genforsøg for uploadoprydning. S3 blev afprøvet mod en lokal HTTP-fixture, som kontrollerede den signerede request.

## API og semantik

- POST /v1/uploads accepterer JPEG, PNG eller WebP som rå bytes med op til 8 MiB og 20 megapixel. Serveren verificerer containerformat, afviser animation, dekoder, autoorienterer, genkoder JPEG og fjerner EXIF. Opløsningen bevares. Svaret returnerer kun upload-ID. Afvisning sker før storage-write ved ubrugelige billeder.
- POST /v1/jobs tager 1–4 upload_ids og kræver Idempotency-Key. Nøglen scopes til brugeridentitet og den ordnede billedliste. Samme payload returnerer samme job-ID, selv ved samtidige requests. Anden payload med samme nøgle giver 409, når uploadlisten tilhører brugeren. Ufærdige eller fremmede uploads giver 404.
- GET /v1/jobs/:id returnerer kun brugerens jobmetadata. Jobs har separat correlation_id. RLS og sammensatte fremmednøgler bærer ejerskabet helt til jobs og deres uploadreferencer.
- Queue-API i store.mjs bruger SKIP LOCKED, 120 sekunders leases, tre forsøg og backoff. Workerens lease-token afviser forældede state updates. Permanent fejl eller sidste udløb ligger som failed. Backend venter på en rigtig provider-worker. Ingen automatisk inference køres, og API'et returnerer kun jobstatus.
- Upload reserverer metadata. En separat transaktion låser reservationen under det private write og gør den klar efter bekræftet lagring. Ved afbrudt upload kan reservationen og et privat objekt blive liggende. Kør node cleanup.mjs planlagt med CLEANUP_DATABASE_URL til en salgs_cleanup-loginrolle og en særskilt S3-identitet med DeleteObject. Den sletter kun ufuldstændige reservationer og tilhørende objekter ældre end 24 timer, maks. 100 pr. kørsel. S3-fejl bevarer reservationen til retry. Verificér bucketversionering og retention for slettede objektversioner ved opsætning.
- In-process rate limit er en lokal grænse på sockets/IP og maks. fire samtidige uploadrequests fra før body parsing til afsluttet request. Skaleret produktion kræver ingress-grænser, fælles per-bruger kvoter, monitorering, malware-scanning og test af lager. Jobflowet og upload kan afprøves i backend; live provider, fuld slette-/eksportflow og native klientintegration er senere milepæle.

Brugeroplevelsen i nuværende mobilapp ændres først ved klientintegration. Rollback før deployment er at stoppe tjenesten og revert PR'en. Efter datatagning bruges migration eller restore med bevarelse af metadata og objektlager.
