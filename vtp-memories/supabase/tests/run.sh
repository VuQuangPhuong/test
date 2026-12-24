#!/usr/bin/env bash
# Kiểm thử trên Supabase chạy thật. Trước đó chạy: npx supabase start (cần Docker) trong thư mục vtp-memories.
#   bash supabase/tests/run.sh         → kiểm thử phân quyền
#   bash supabase/tests/run.sh --e2e   → đồng bộ nhiều thiết bị, chia sẻ, Sync Agent
set -euo pipefail
cd "$(dirname "$0")/../.."
STATUS=$(npx --yes supabase@3.8.0 status -o json 2>/dev/null)
get() { node -e 'const t=process.argv[1];const j=JSON.parse(t.slice(t.indexOf("{"),t.lastIndexOf("}")+1));process.stdout.write(String(j[process.argv[2]]??""))' "$STATUS" "$1"; }
export SB_URL=$(get API_URL) SB_ANON=$(get ANON_KEY) SB_SERVICE=$(get SERVICE_ROLE_KEY)
if [ "${1:-}" = "--e2e" ]; then npx playwright test --trace off e2e/cloud.spec.ts e2e/agent.spec.ts --workers 1
else node --test supabase/tests/security.test.mjs; fi
