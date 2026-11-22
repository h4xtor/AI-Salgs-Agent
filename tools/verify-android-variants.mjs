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
  assert.match(gradle, /preview\s*\{[\s\S]*?manifestPlaceholders = \[appLabel: "aisalg test"/);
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

check('CI signs only on trusted main and verifies both app IDs', () => {
  assert.ok(workflow.includes("github.ref == 'refs/heads/main'"));
  assert.ok(workflow.includes('AISALG_KEYSTORE_FILE: ${{ secrets.AISALG_KEYSTORE_FILE }}'));
  for (const name of ['AISALG_KEYSTORE_PASSWORD', 'AISALG_KEY_ALIAS', 'AISALG_KEY_PASSWORD']) {
    assert.ok(workflow.includes('secrets.' + name), 'Missing secret: ' + name);
  }
  for (const packageId of ['dk.lense.salgsrobot', 'dk.lense.salgsrobot.preview']) {
    assert.ok(workflow.includes(' ' + packageId + ' '), 'Missing signature package check: ' + packageId);
  }
  assert.ok(workflow.includes('"$TOOLS/apksigner" verify --verbose "$output"'));
  assert.ok(!workflow.includes('pull_request_target:'));
});

check('Test distribution never publishes Prod to Firebase', () => {
  assert.ok(workflow.includes('FIREBASE_TEST_ANDROID_APP_ID'));
  assert.ok(workflow.includes('"dist/aisalg-test-${GITHUB_RUN_NUMBER}.apk"'));
  assert.ok(!workflow.includes('firebase appdistribution:distribute "dist/aisalg-prod'));
});

if (!process.exitCode) console.log('Android flavor/release contracts verified.');
