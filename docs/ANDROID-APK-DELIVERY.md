# Auto Salg AI - Android APK delivery to S24 Ultra

## Purpose
Build APKs from the existing Capacitor/Kotlin project without transferring files through a computer or a file-sharing service. Preserve independent Claude and Codex work through separate branches and reviewed pull requests.

Repository: h4xtor/AI-Salgs-Agent (private)
Android application ID: dk.lense.salgsrobot
Workflow: .github/workflows/android-delivery.yml

## Delivery modes

### Recommended: Firebase App Distribution
1. Claude/Codex push to their own branches and open pull requests targeting main.
2. GitHub Actions compiles a debug APK and an unsigned release APK for each PR. PR workflows do not receive signing secrets.
3. After a reviewed merge to main, GitHub Actions builds again, uses a **stable private signing key**, and uploads the installable beta to Firebase App Distribution.
4. Firebase sends the authorized tester a new build notification or tester email on the S24 Ultra. Open the tester experience and install/update.
5. The user does not need to use a PC or Hackster Share to transfer the APK.

Firebase delivery does not provide guaranteed silent installation. Android can require explicit confirmation before installing APKs from outside an app store. The Firebase beta is **not** a Play Store release.

### Optional: ADB over Wi-Fi (developer convenience)
An authorized computer with ADB already paired to the S24 Ultra can install an APK using ADB and can avoid the installation prompt. ADB requires the phone to be reachable and debugging to be enabled. Android 11+ wireless pairing normally starts with the phone and host on the same Wi-Fi network; the port may change. Do not expose ADB ports to the public internet or store permanent ADB authorizations on shared computers.

Use `tools/deploy/android-adb-latest.ps1` on a **trusted Windows development PC** to fetch the latest signed build from the private GitHub repository and perform `adb install -r`. The script **never removes app data**, never uninstalls the app, and never changes device debugging settings. It requires GitHub CLI (`gh`), Android platform tools (`adb`), an authorized GitHub login, and an existing authorized ADB connection. If the package's signing certificate differs from the current app, the update correctly fails; fix the key mismatch instead of uninstalling automatically.

## One-time GitHub + Firebase setup

### Step 1: App registration
- Create or open a Firebase project at https://console.firebase.google.com/.
- Add an Android app with package name **dk.lense.salgsrobot**.
- Open App Distribution and register the tester's Google account (also any additional beta testers).
- Copy the Firebase Android App ID from Project settings (a value shaped like `1:...:android:...`; **not** the package name).
- Create a dedicated Google Cloud service account with the **Firebase App Distribution Admin** role scoped to the project. Generate its JSON credential and keep it in a secure location. Do not commit credentials to Git.

### Step 2: Stable APK signing
- Generate **one** Android signing keystore on a trusted computer with `keytool`; save a secure offline backup, including alias and passwords.
- Keep the exact same signing key for future test builds. A different key cannot update an app with the same package ID.
- Base64-encode the full keystore file for use as a GitHub Actions secret. On PowerShell, this can be done via `[Convert]::ToBase64String([System.IO.File]::ReadAllBytes(<path-to-your-keystore>))`. Do not paste the result in a public issue or chat.
- If the installed app was built with a different debug key, the new signed beta cannot upgrade it in place. Preserve/export user data before considering a one-time migration; do not perform an automatic uninstall.

### Step 3: GitHub secrets
Add these **repository secrets** in GitHub > Settings > Secrets and variables > Actions, or configure the `android-beta` environment to expose them to the delivery job.

| Secret | Value |
|---|---|
| `ANDROID_SIGNING_KEYSTORE_BASE64` | Base64 of the keystore binary |
| `ANDROID_SIGNING_KEY_ALIAS` | Signing alias in the keystore |
| `ANDROID_SIGNING_STORE_PASSWORD` | Keystore password |
| `ANDROID_SIGNING_KEY_PASSWORD` | Key password |
| `FIREBASE_ANDROID_APP_ID` | Firebase's Android App ID |
| `FIREBASE_TESTER_EMAILS` | Comma-separated authorized tester email addresses |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Complete JSON for dedicated Firebase service account |

Do not commit any keystore or service account JSON. The repository's existing `.gitignore` excludes `*.jks` and `*.keystore`. For greater control, set GitHub environment protection on `android-beta` and restrict deployments to `main`.

The workflow uploads build artifacts even if secrets are absent, but **cannot deliver to the phone** without signing and Firebase configuration. Missing secrets produce explicit warnings in the Actions run.

### Step 4: Phone
- Accept Firebase's App Distribution tester invitation with the S24 Ultra's chosen Google account.
- Set up the App Distribution tester experience on the S24 Ultra and allow installs from that source when prompted by Android.
- On subsequent deliveries, open the new build notification/entry and approve the update.
- Firebase App Distribution is a no-cost testing product; distribution and installation are separate from Google Play's production publishing.

## Branch policy for Claude, Codex and human contributors

- `main`: only tested, reviewed merged changes. Automatic signed beta delivery happens from this branch.
- `codex/<feature>`: ChatGPT/Codex's independent changes.
- `claude/<feature>`: Claude's independent changes.
- Feature branches and Git worktrees must be independent; never let both agents use the same mutable working directory.
- Pull request required before merge. Require the Android build job to pass where GitHub branch rules allow it. Do not allow force-pushes to main.
- Merging a PR causes a new build with a unique versionCode. CI versionCode is generated in a temporary working copy; the committed Android Gradle version stays intact.
- No app binaries, credentials, signing keys, model weights, or local build artifacts are committed to Git.

## Native Android versus iPhone/PWA

Keep Android (Capacitor + Kotlin, ML Kit OCR, local model support) as the initial native release. A future iPhone option can host the same `www/` UI as a responsive PWA with Add to Home Screen, avoiding an immediate Apple Developer Program subscription. However, PWA access to native capabilities, background processing, installation behavior and locally accelerated inference differs from Android; test each critical feature instead of assuming parity.

## Troubleshooting

- **APK build fails:** Inspect the `Compile Android APK` GitHub Actions job; this workflow does not silently rewrite dependencies.
- **No notification on phone:** Verify all seven secrets, correct Firebase App ID and accepted tester invitation, then inspect the `Sign and deliver Android beta` job.
- **Android UPDATE_INCOMPATIBLE:** The existing install and the new APK have different signing certificates. Do not wipe app data as an automatic recovery.
- **Version downgrade:** Only deploy builds newer than the installed version. The CI versionCode uses `100000 + github.run_number` and changes on each workflow run.
- **ADB offline:** Reconnect/re-pair with the phone in Developer options > Wireless debugging, on a trusted local network. Wireless-debugging ports can change.
- **Private GitHub repo:** GitHub Action artifacts require an authenticated GitHub session or CLI, unlike Firebase tester links.
- **Signing key lost:** Reinstalling with a different key may be unavoidable. Protect the signing key backup.
