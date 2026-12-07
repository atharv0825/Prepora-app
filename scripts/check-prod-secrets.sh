#!/usr/bin/env bash
# Lists which Edge Function secrets are set on a Supabase project (M12-B2).
# Prints NAMES ONLY, never values: it reads `supabase secrets list`, which returns names and
# digests, and keeps only the names.
#
#   scripts/check-prod-secrets.sh <project-ref>
#
# Exit 0 when every required name is set and no forbidden name is; 1 otherwise.
set -euo pipefail

ref="${1:?usage: scripts/check-prod-secrets.sh <project-ref>}"

required=(
  APP_ENV ALLOWED_ORIGINS AI_PROVIDER
  DEEPSEEK_API_KEY GEMINI_API_KEY GOOGLE_TTS_API_KEY
  RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET RAZORPAY_WEBHOOK_SECRET
  R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET R2_PUBLIC_URL
  SENTRY_DSN SPEAKING_AUDIO_CLEANUP_SECRET
)
# Fine either way: defaults exist in code, or the feature is off when unset.
optional=(
  GEMINI_LIVE_MODEL GEMINI_LIVE_VOICE PINNED_REGION
  DEEPSEEK_API_URL GEMINI_API_URL GOOGLE_TTS_API_URL
  LISTENING_TTS_SSML LISTENING_TTS_TEST_CHAR_LIMIT
  REVIEW_LOGIN_EMAIL REVIEW_LOGIN_PASSWORD
)
# Must not be set in production.
forbidden=(
  AI_STUB LISTENING_AUDIO_DEV_PUBLIC_URL LISTENING_AUDIO_STORE
  PADDLE_API_KEY PADDLE_CLIENT_TOKEN PADDLE_ENV PADDLE_WEBHOOK_SECRET
)

# The CLI's output is kept in a variable and only names are extracted from it. On failure its
# message is shown (the list call returns names and digests, never secret values).
if ! raw=$(supabase secrets list --project-ref "$ref" -o json 2>&1); then
  echo "supabase secrets list failed for $ref:" >&2
  printf '%s\n' "$raw" | tail -n 8 >&2
  exit 1
fi
names=$(printf '%s\n' "$raw" \
  | grep -oE '"name"[[:space:]]*:[[:space:]]*"[A-Z0-9_]+"' \
  | sed -E 's/.*"([A-Z0-9_]+)"$/\1/' | sort -u || true)

if [ -z "$names" ]; then
  echo "Could not read secret names for $ref (logged in? right ref?). CLI said:" >&2
  printf '%s\n' "$raw" | tail -n 8 >&2
  exit 1
fi

has() { grep -qx "$1" <<<"$names"; }
fail=0

echo "Required:"
for n in "${required[@]}"; do
  if has "$n"; then echo "  set      $n"; else echo "  MISSING  $n"; fail=1; fi
done

echo "Optional:"
for n in "${optional[@]}"; do
  if has "$n"; then echo "  set      $n"; else echo "  -        $n"; fi
done
if has REVIEW_LOGIN_EMAIL || has REVIEW_LOGIN_PASSWORD; then
  echo "  note: the review login is ON for this project"
fi

echo "Must not be set:"
for n in "${forbidden[@]}"; do
  if has "$n"; then echo "  SET!     $n"; fail=1; else echo "  ok       $n"; fi
done

known=" ${required[*]} ${optional[*]} ${forbidden[*]} "
other=$(grep -v '^SUPABASE_' <<<"$names" | while read -r n; do
  [[ "$known" == *" $n "* ]] || echo "$n"
done)
if [ -n "$other" ]; then
  echo "Other names (not checked):"
  sed 's/^/  /' <<<"$other"
fi

[ "$fail" -eq 0 ] && echo "OK" || echo "NOT READY"
exit "$fail"
