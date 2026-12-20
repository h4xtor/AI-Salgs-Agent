# Test-appen opdaterer sig selv (Firebase)

Kun preview kan hente opdateringer via Firebase. **aisalg test** (`dk.lense.salgsrobot.preview`) og den lokale [Vision-test](VISION-A36.md) bruger hver sin kanal. Prod (`Salgsrobot`) er adskilt fra begge.

## Sådan virker det
1. Efter merge til `develop` bestilles et Android-build → CI bygger og signerer Test-APK'en → CI sender den til Firebase App Distribution.
2. Log ind første gang via **Indstillinger → Søg efter opdatering**. Derefter spørger appen automatisk Firebase ved opstart.
3. Er der det, viser appen en boks. Vælg **Senere** for at udsætte opdateringen. Tryk **Opdater nu** → APK'en hentes → Android viser **Installer** → appen lukker og åbner i den nye version.
4. Du kan også trykke **Indstillinger → Søg efter opdatering**.

Android tillader ikke, at en app installerer sig selv helt usynligt. Du skal derfor altid trykke **Installer**, og første gang skal du tillade "Installer ukendte apps" for aisalg test.

## Opsætning (én gang, ca. 15 min)
**1. Firebase**
- Gå til console.firebase.google.com → **Opret projekt** (gratis, Analytics kan slås fra).
- **Tilføj app → Android**, pakkenavn: `dk.lense.salgsrobot.preview`. Spring download af `google-services.json` over.
- Åbn **App Distribution** i menuen og tryk **Kom i gang**. Tilføj din egen Google-mail som tester.
- I Google Cloud Console for samme projekt: slå **Firebase App Testers API** til.

**2. Fire værdier fra Firebase** (Projektindstillinger → Generelt). Læg dem i GitHub → Settings → Secrets and variables → Actions → **Variables**:

| GitHub-variabel | Hvor i Firebase |
| --- | --- |
| `SALGS_TEST_FIREBASE_APP_ID` | App-ID, ser ud som `1:123…:android:abc…` |
| `SALGS_TEST_FIREBASE_API_KEY` | Web-API-nøgle |
| `SALGS_TEST_FIREBASE_PROJECT_ID` | Projekt-ID |
| `SALGS_TEST_FIREBASE_SENDER_ID` | Projektnummer |

Det er identifikatorer, som alle Firebase-apps har indbygget, ikke hemmeligheder. De ligger alligevel kun i GitHub, ikke i Git.

**3. Tre secrets til upload** (Settings → Environments → `android-beta` → **Secrets**):
- `FIREBASE_TEST_ANDROID_APP_ID` – samme App-ID som ovenfor.
- `FIREBASE_TESTER_EMAILS` – din tester-mail.
- `FIREBASE_SERVICE_ACCOUNT_JSON` – JSON-nøgle fra en servicekonto med rollen *Firebase App Distribution Admin* (Projektindstillinger → Servicekonti).

**4. Telefonen**
- Installér den næste Test-APK én gang manuelt (som i dag).
- Åbn **Indstillinger → Søg efter opdatering** og log ind med din tester-mail. Derefter tjekker appen selv ved hver opstart.

Den separate Vision-test med pakkenavnet `dk.lense.salgsrobot.preview.vision` har ingen adgang til den almindelige Test-kanal. Opdateringer kræver samme pakkenavn, samme signatur og højere versionCode.

Mangler værdierne, bygger alt som før; knappen vises bare ikke.

## Teknik (til AI'er)
- `android/app/src/main/java/dk/lense/salgsrobot/AppUpdatePlugin.java` – Capacitor-plugin `AppUpdate` (`status`, `checkRelease`, `installRelease`).
- `android/app/build.gradle` – `firebase-appdistribution-api` overalt, fuld SDK kun som `previewImplementation`; Firebase-værdier kun som `resValue` i `preview`.
- `www/app.js` – knap i Indstillinger og tavst tjek ved opstart, når testeren er logget ind.
