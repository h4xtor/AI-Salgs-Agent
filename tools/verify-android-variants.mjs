#!/usr/bin/env node
// Lightweight repository contract checks. Does not replace a Gradle build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
const manifest = readFileSync(join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
const workflow = readFileSync(join(root, '.github/workflows/android-delivery.yml'), 'utf8');
const baseline = readFileSync(join(root, '.github/workflows/p0-baseline.yml'), 'utf8');

function check(name, fn) {
  try {
    fn();
    console.log('PASS ' + name);
  } catch (error) {
    console.error('FAIL ' + name + ': ' + error.message);
    process.exitCode = 1;
  }
}

check('Two mutually exclusive Android flavors', () => {
  assert.match(gradle, /flavorDimensions\s+"audience"/);
  assert.match(gradle, /productFlavors\s*\{/);
  assert.match(gradle, /prod\s*\{\s*dimension\s+"audience"\s*applicationId\s+"dk\.lense\.salgsrobot"/);
  assert.match(gradle, /preview\s*\{\s*dimension\s+"audience"\s*applicationId\s+"dk\.lense\.salgsrobot\.preview"/);
  assert.match(gradle, /preview\s*\{[\s\S]*?manifestPlaceholders = \[appLabel: "TestSalgsrobot"/);
});

check('Independent backend endpoints', () => {
  assert.match(gradle, /def prodApiOrigin\s*=\s*providers\.gradleProperty\('salgsProdApiOrigin'\)/);
  assert.match(gradle, /def testApiOrigin\s*=\s*providers\.gradleProperty\('salgsTestApiOrigin'\)/);
  assert.match(gradle, /SALGS_API_ORIGIN.*prodApiOrigin/);
  assert.match(gradle, /SALGS_API_ORIGIN.*testApiOrigin/);
});

check('Manifest placeholders and per-app file provider authorities', () => {
  assert.ok(manifest.includes('android:label="${appLabel}"'));
  assert.ok(manifest.includes('android:authorities="${applicationId}.fileprovider"'));
});

check('CI compiles both Android flavors', () => {
  for (const task of [
    ':app:assembleProdDebug',
    ':app:assemblePreviewDebug',
    ':app:assembleProdRelease',
    ':app:assemblePreviewRelease',
    ':app:testPreviewDebugUnitTest'
  ]) assert.ok(workflow.includes(task), 'Missing: ' + task);
  assert.ok(baseline.includes(':app:assemblePreviewDebug'));
});

check('CI signs only on trusted pushes to main (Prod) and develop (Test)', () => {
  const signJob = workflow.slice(workflow.indexOf('\n  sign:'));
  assert.ok(signJob.length > 20, 'sign job missing');
  assert.ok(signJob.includes("github.event_name != 'pull_request'"), 'sign job must exclude pull requests');
  assert.ok(signJob.includes("github.ref == 'refs/heads/main'"));
  assert.ok(signJob.includes("github.ref == 'refs/heads/develop'"));
  // Secrets only inside the sign job, never in the build job that runs untrusted PR code.
  const buildJob = workflow.slice(0, workflow.indexOf('\n  sign:'));
  assert.ok(!/secrets\.AISALG_/.test(buildJob), 'signing secrets must not be referenced by the build job');
  // The permanent key must reach only the signing step, not every step of the sign job.
  const signJobEnv = signJob.slice(signJob.indexOf('\n    env:'), signJob.indexOf('\n    steps:'));
  assert.ok(signJobEnv.length > 20, 'sign job env block missing');
  assert.ok(!/secrets\./.test(signJobEnv), 'signing secrets must not be set on the sign job itself');
  assert.ok(/npm install --global firebase-tools@\d/.test(signJob), 'firebase-tools must be pinned to a version');
  assert.ok(/\[\[ "\$VARIANT" == "prod" \]\]/.test(signJob), 'Prod must fail when AISALG_CERT_SHA256 is unset');
  assert.ok(workflow.includes('AISALG_KEYSTORE_FILE: ${{ secrets.AISALG_KEYSTORE_FILE }}'));
  for (const name of ['AISALG_KEYSTORE_PASSWORD', 'AISALG_KEY_ALIAS', 'AISALG_KEY_PASSWORD']) {
    assert.ok(workflow.includes('secrets.' + name), 'Missing secret: ' + name);
  }
  assert.ok(workflow.includes("VARIANT: ${{ github.ref == 'refs/heads/main' && 'prod' || 'preview' }}"),
    'main must sign prod, everything else (develop) preview');
  assert.ok(workflow.includes("'dk.lense.salgsrobot' || 'dk.lense.salgsrobot.preview'"), 'package ID check per variant');
  assert.ok(workflow.includes('"$TOOLS/apksigner" verify --verbose "$output"'));
  assert.ok(workflow.includes('AISALG_CERT_SHA256'), 'certificate fingerprint comparison');
  assert.ok(!workflow.includes('pull_request_target:'));
});

check('Test distribution never publishes Prod to Firebase', () => {
  assert.ok(workflow.includes('FIREBASE_TEST_ANDROID_APP_ID'));
  assert.ok(workflow.includes("if: env.VARIANT == 'preview'"), 'Firebase check must be limited to the Test variant');
  assert.ok(workflow.includes('"dist/testsalgsrobot-${GITHUB_RUN_NUMBER}.apk"'));
  assert.ok(!/appdistribution:distribute[^\n]*dist\/salgsrobot-/.test(workflow));
});

check('GitHub artifact storage is optional after Firebase delivery', () => {
  const signJob = workflow.slice(workflow.indexOf('\n  sign:'));
  assert.match(signJob, /Download unsigned release builds\r?\n\s+if: env\.VARIANT == 'prod'/);
  assert.match(signJob, /Build unsigned Test release\r?\n\s+if: env\.VARIANT == 'preview'/);
  assert.match(signJob, /cp android\/app\/build\/outputs\/apk\/preview\/release\/app-preview-release-unsigned\.apk artifacts\//);
  assert.ok(signJob.indexOf('firebase appdistribution:distribute') < signJob.indexOf('Upload the signed'));
  assert.ok(signJob.includes("continue-on-error: ${{ steps.distribute.outcome == 'success' }}"));
  for (const step of baseline.split('\n      - ').filter(step => step.includes('actions/upload-artifact@'))) {
    assert.ok(step.includes('continue-on-error: true'), 'diagnostic uploads must not fail the tests');
  }
});

check('Only the Test app can update itself', () => {
  // Prod must never pull builds from the Test distribution channel.
  assert.ok(gradle.includes('previewImplementation "com.google.firebase:firebase-appdistribution:'), 'full SDK must be preview-only');
  assert.ok(!/^\s*(implementation|prodImplementation|releaseImplementation)\s+"com\.google\.firebase:firebase-appdistribution:/m.test(gradle), 'full SDK leaks into Prod');
  const preview = gradle.slice(gradle.indexOf('preview {'), gradle.indexOf('buildTypes'));
  assert.ok(preview.includes("resValue 'string', name, value"), 'Firebase values must be set in the preview flavor');
  const prod = gradle.slice(gradle.indexOf('prod {'), gradle.indexOf('preview {'));
  assert.ok(!prod.includes('resValue'), 'Prod must not get Firebase values');
});

check('Agent rules exist and describe the branch flow', () => {
  const agents = readFileSync(join(root, 'AGENTS.md'), 'utf8');
  for (const needle of ['develop', 'claude/', 'codex/', 'main']) {
    assert.ok(agents.includes(needle), 'AGENTS.md must mention ' + needle);
  }
});

if (!process.exitCode) console.log('Android flavor/release contracts verified.');
