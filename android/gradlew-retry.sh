#!/usr/bin/env bash
# Runs ./gradlew with the given tasks (GitHub builds only: .github/workflows/android.yml).
# Maven Central sometimes refuses downloads for a while ("429 Too Many Requests"), which is not a
# fault in the game, so a build that failed on a download is tried again, up to 3 times in all.
# Any other failure stops at once.
set -uo pipefail
cd "$(dirname "$0")"
log=$(mktemp)
trap 'rm -f "$log"' EXIT
for try in 1 2 3; do
  ./gradlew "$@" 2>&1 | tee "$log"
  code=${PIPESTATUS[0]}
  [ "$code" -eq 0 ] && exit 0
  grep -qE 'Could not (GET|HEAD|download)|Received status code (429|5[0-9][0-9])' "$log" || exit "$code"
  [ "$try" -eq 3 ] && exit "$code"
  echo "::warning::A download failed (try $try of 3). Trying again in $((try * 60)) seconds."
  sleep $((try * 60))
done
