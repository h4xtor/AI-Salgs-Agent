# AI Salgs Agent — Android Prod/Test signing and release

This repository uses **one shared app source** (`www/` + `android/`) and two Gradle product flavors, not two divergent source copies. `AI-Salgs-Agent Prod/` and `AI-Salgs-Agent Test/` contain environment documentation and build metadata. The actual source of truth is `android/app/build.gradle`.

## Android identity

| Variant | Installed app label | Android application ID | Build tasks |
| --- | --- | --- | --- |
| Prod | Salgsrobot | `dk.lense.salgsrobot` | `:app:assembleProdDebug`, `:app:assembleProdRelease` |
| Test | TestSalgsrobot | `dk.lense.salgsrobot.preview` | `:app:assemblePreviewDebug`, `:app:assemblePreviewRelease` |

Both apps can be installed side by side, because their `applicationId` differs. Installing one will not update the other. Both flavors share the same repository source and may be signed by the **same fixed release keystore**. They do not share app-private Android data.

Important: old debug builds and old preview APKs signed by *other keys* will not accept an in-place update from the permanent release key. Verify the previous app ID and signer before replacing an installed app; avoid uninstalling if it holds data you need to retain.

## Backend isolation

- Prod backend: optional Gradle property `-PsalgsProdApiOrigin=https://prod.example.invalid` (leave empty unless real production backend exists).
- Test backend: optional `-PsalgsTestApiOrigin=https://test.example.invalid`. The legacy `-PsalgsApiOrigin` is a **TEST-only** fallback and is not inherited by Prod.
- GitHub Actions variables `SALGS_PROD_API_ORIGIN` and `SALGS_TEST_API_ORIGIN` control these properties in CI; unset means local-only application behavior. Do not treat the local mode as enforcing server-side login.

The real authentication and OAuth provider must register **each** package ID and its SHA-256 release certificate fingerprint separately. Firebase App Distribution TEST must refer specifically to `dk.lense.salgsrobot.preview`.

## Permanent Android signing

Run **once from a trusted Windows PC** using PowerShell, `gh` (authenticated with access to this repository), and JDK `keytool`:

```powershell
.\tools\setup-android-signing.ps1
```

The interactive setup creates a password-protected keystore in `%USERPROFILE%\.aisalg\signing\aisalg-release.p12` **outside Git**, validates its alias, creates a local backup, and asks for explicit backup confirmation before uploading GitHub secrets.

Required **repository** Actions secrets:

| Secret | Value |
| --- | --- |
| `AISALG_KEYSTORE_FILE` | Base64-encoded binary contents of the permanent PKCS12/JKS keystore (not a local path) |
| `AISALG_KEYSTORE_PASSWORD` | Store password |
| `AISALG_KEY_ALIAS` | Alias of the private signing key |
| `AISALG_KEY_PASSWORD` | Key password (equal to the store password for newly created PKCS12 key) |

CI decodes `AISALG_KEYSTORE_FILE` into a temporary runner-only file and signs the Test APK (on `develop`) and the Prod APK (on `main`) with the **same** certificate. No keystore or passwords appear in source or artifacts. Existing secrets are never replaced without the explicit `-ResumeExistingSecrets` flag and the original key. **Never rotate a published Android signing key by generating a new one.**

Keep an independently encrypted or offline backup of the keystore **and** its password in your password manager. A backup located on the same PC alone is not disaster recovery. The key cannot be downloaded from the encrypted GitHub secret after setup.

## CI and distribution

`.github/workflows/android-delivery.yml`:
1. On pull requests (and every push), builds Prod/Test debug APKs and unsigned releases, runs the Android unit tests of both flavors (JavaScript tests run in the separate `P0 baseline` workflow). Pull-request artifacts are **never signed** and the job never sees signing secrets.
2. On a push (or `workflow_dispatch`) to **`develop`**, only the **Test** app is signed: `testsalgsrobot-<run>.apk` (package `dk.lense.salgsrobot.preview`). The trusted signing job builds its Test APK locally, sends it to Firebase when configured, then attempts the seven-day GitHub artifact upload. If Firebase succeeds, reaching the GitHub artifact quota does not fail Test delivery. On a push to **`main`**, only the **Prod** app is signed: `salgsrobot-<run>.apk` (package `dk.lense.salgsrobot`), artifact `salgsrobot-signed-<run>` (30 days). Other branches are never signed.
3. The signing job runs `apksigner verify`, checks the package ID, records versionCode and certificate SHA-256 in a `.json` file next to the APK and, when the repository variable `AISALG_CERT_SHA256` is set, fails if the signer is not the permanent certificate.
4. **Prod is never published automatically** to Google Play or testers.
5. Only the **Test** APK (from `develop`) can be sent to Firebase App Distribution testers, and only when all three TEST secrets below exist. Without them the signed APK is still a workflow artifact, installable with `tools/deploy/android-adb-latest.ps1` or `tools/android/Install-Apk.ps1`.

Folder, branch and rollback rules: `docs/WORKFLOW-AND-ROLLBACK.md`.

Optional TEST-only repo secrets:
- `FIREBASE_TEST_ANDROID_APP_ID` — Firebase App Distribution app configured for `dk.lense.salgsrobot.preview`.
- `FIREBASE_TESTER_EMAILS` — comma-separated test recipient email addresses.
- `FIREBASE_SERVICE_ACCOUNT_JSON` — service account with required Firebase App Distribution permissions.

Important: Automatic distribution via Firebase is **not the same as wireless ADB installation** to a private S24 Ultra. Hosted GitHub Actions runners cannot reach an arbitrary phone via local ADB Wi-Fi. Local ADB installation needs an authenticated connected Windows machine or a securely configured self-hosted runner. Do not expose the ADB port to the public internet.

## Local builds

```powershell
npm ci
npx cap sync android
cd android
.\gradlew.bat :app:assemblePreviewDebug
.\gradlew.bat :app:assembleProdDebug
```

Debug builds have the Android debug key and are **not interchangeable** with the long-lived signed CI release artifacts. To install an APK to a trusted ADB-connected phone, use `adb install -r <path-to-signed-apk>`, after confirming the old installed signer matches. No production distribution automation has been enabled.

## Agent collaboration and merge sequencing

- Keep `main` stable; use one branch per agent/task and create reviewable PRs. Do not edit another agent's in-progress branch.
- PR #21 (`feature/samlet-app`) is the integrated source baseline as of this change. This signing work is deliberately based on it, and its PR targets that integration branch to avoid reimplementing old changes.
- Merge the signing PR into the integration branch **only after the Gradle and CI checks pass**; then review and merge the integration PR into `main`. Do not blindly merge older overlapping PRs (#16, #17, #19, #20).
- Physical phone verification remains required before describing release APKs as production-ready.
- Rollback: revert the signing/flavor commits (without deleting the original keystore), or restore a previous signed APK version. Do not alter app IDs/signing keys casually.
