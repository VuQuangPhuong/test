#!/usr/bin/env bash
# Cần Docker và `npx supabase start` đang chạy trong thư mục này.
set -euo pipefail
cd "$(dirname "$0")/../.."
eval "$(npx supabase status -o env 2>/dev/null | grep -E '^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)=')"
SB_URL="$API_URL" SB_ANON="$ANON_KEY" SB_SERVICE="$SERVICE_ROLE_KEY" node --test supabase/tests/security.test.mjs
