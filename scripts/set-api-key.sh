#!/bin/sh
# Writes the Firebase web API key into .env without showing it on screen.
# Usage: sh scripts/set-api-key.sh
set -e
cd "$(dirname "$0")/.."
[ -f .env ] || cp .env.example .env

printf 'Paste the Firebase API key (from Project settings > Your apps), then press Enter: '
stty -echo 2>/dev/null || true
IFS= read -r key
stty echo 2>/dev/null || true
echo

key=$(printf '%s' "$key" | tr -d '[:space:]')
case "$key" in
  AIza*) ;;
  "") echo "Nothing pasted. .env not changed."; exit 1 ;;
  *) echo "That does not look like a Firebase API key (it should start with AIza). .env not changed."; exit 1 ;;
esac

if grep -q '^VITE_FIREBASE_API_KEY=' .env; then
  tmp=$(mktemp)
  awk -v k="$key" '/^VITE_FIREBASE_API_KEY=/{print "VITE_FIREBASE_API_KEY=" k; next} {print}' .env > "$tmp"
  cat "$tmp" > .env
  rm -f "$tmp"
else
  printf 'VITE_FIREBASE_API_KEY=%s\n' "$key" >> .env
fi
unset key
echo "Saved to $(pwd)/.env"
