#!/usr/bin/env bash
# scripts/smoke.sh <live-url>
# End-to-end HTTP smoke check for P39 (local Docker or live https://p39-bucuresti.duckdns.org).
# Reads test role credentials strictly from environment variables (never hardcoded):
#   SEED_VISITOR_EMAIL / SEED_VISITOR_PASSWORD
#   SEED_SUBSCRIBER_EMAIL / SEED_SUBSCRIBER_PASSWORD
#   SEED_CURATOR_EMAIL / SEED_CURATOR_PASSWORD
#   SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD

set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <base-url> (e.g. https://p39-bucuresti.duckdns.org or http://127.0.0.1:3000)" >&2
  exit 2
fi

BASE_URL="${1%/}"
FAILURES=0
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

report_line() {
  local status="$1"
  local label="$2"
  local detail="$3"
  printf '%s | %s | %s\n' "$status" "$label" "$detail"
  if [[ "$status" == "FAIL" ]]; then
    FAILURES=$((FAILURES + 1))
  fi
}

check_status() {
  local label="$1"
  local url="$2"
  local expected="$3"
  local actual
  actual="$(curl -sS -o "$TMP_DIR/body.txt" -w '%{http_code}' "$url" || echo "000")"
  if [[ "$actual" == "$expected" ]]; then
    report_line "PASS" "$label" "HTTP $actual (expected $expected)"
  else
    report_line "FAIL" "$label" "HTTP $actual (expected $expected)"
  fi
}

# 1. Health endpoint -> 200
check_status "GET /api/health" "${BASE_URL}/api/health" "200"

# 2. Login page -> 200
check_status "GET /login" "${BASE_URL}/login" "200"

# 3. Protected route without session cookie -> 401
check_status "GET /api/auth/me (unauthenticated)" "${BASE_URL}/api/auth/me" "401"

# 4. Login + live role verification for each of the 4 test roles
check_role_login() {
  local role="$1"
  local email_var="SEED_${role^^}_EMAIL"
  local pass_var="SEED_${role^^}_PASSWORD"
  local email="${!email_var:-}"
  local password="${!pass_var:-}"

  if [[ -z "$email" || -z "$password" ]]; then
    report_line "FAIL" "login role=${role}" "missing ${email_var} or ${pass_var} in environment"
    return
  fi

  local jar="$TMP_DIR/cookies_${role}.txt"
  local csrf_json
  csrf_json="$(curl -sS -c "$jar" "${BASE_URL}/api/auth/csrf" || true)"
  local csrf_token
  csrf_token="$(python3 -c 'import json,sys; print(json.loads(sys.stdin.read()).get("csrfToken",""))' <<<"$csrf_json" 2>/dev/null || true)"

  if [[ -z "$csrf_token" ]]; then
    report_line "FAIL" "login role=${role}" "could not obtain CSRF token from /api/auth/csrf"
    return
  fi

  local payload
  payload="$(python3 -c 'import json,sys; print(json.dumps({"email": sys.argv[1], "password": sys.argv[2]}))' "$email" "$password")"

  local login_code
  login_code="$(
    curl -sS -b "$jar" -c "$jar" \
      -H "Content-Type: application/json" \
      -H "X-CSRF-Token: ${csrf_token}" \
      -X POST \
      -d "$payload" \
      -o "$TMP_DIR/login_${role}.json" \
      -w '%{http_code}' \
      "${BASE_URL}/api/auth/login" || echo "000"
  )"

  if [[ "$login_code" != "200" ]]; then
    report_line "FAIL" "login role=${role}" "POST /api/auth/login returned HTTP ${login_code}"
    return
  fi

  local rbac_code
  rbac_code="$(
    curl -sS -b "$jar" \
      -o "$TMP_DIR/rbac_${role}.json" \
      -w '%{http_code}' \
      "${BASE_URL}/api/rbac/${role}" || echo "000"
  )"

  local actual_role
  actual_role="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("role",""))' "$TMP_DIR/rbac_${role}.json" 2>/dev/null || true)"

  if [[ "$rbac_code" == "200" && "$actual_role" == "$role" ]]; then
    report_line "PASS" "login role=${role}" "authenticated (${email}) and authorized on /api/rbac/${role}"
  else
    report_line "FAIL" "login role=${role}" "/api/rbac/${role} returned HTTP ${rbac_code} (role='${actual_role}')"
  fi
}

for role in visitor subscriber curator admin; do
  check_role_login "$role"
done

if [[ "$FAILURES" -gt 0 ]]; then
  printf '\nSmoke check FAILED (%d failure(s)).\n' "$FAILURES" >&2
  exit 1
fi

printf '\nSmoke check PASSED (all checks green).\n'
