#!/usr/bin/env bash
set -euo pipefail

[[ ${GITHUB_RUN_NUMBER:-} =~ ^[1-9][0-9]*$ ]]
gradle_file=android/app/build.gradle
base_version="$(sed -nE 's/^[[:space:]]*versionName "([^"]+)".*/\1/p' "$gradle_file")"
test -n "$base_version"

# Both builds in the workflow use the same monotonically increasing version.
version_code=$((100000 + GITHUB_RUN_NUMBER))
version_name="${base_version}+ci.${GITHUB_RUN_NUMBER}"
sed -i -E "s/^[[:space:]]*versionCode [0-9]+$/        versionCode $version_code/" "$gradle_file"
sed -i -E "s/^[[:space:]]*versionName \"[^\"]+\"$/        versionName \"$version_name\"/" "$gradle_file"
grep -F "versionCode $version_code" "$gradle_file"
grep -F "versionName \"$version_name\"" "$gradle_file"
