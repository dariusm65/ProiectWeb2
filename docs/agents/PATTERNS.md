# Patterns — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> How we build things here. Copy only `approved` entries. `candidate` = seen once or
> not yet confirmed; agents add these freely. Promotion needs the user's OK.
<!-- graffino-agentic:end -->

## Index
- PATTERN-001 · Advisory-locked sequential SQL migrations with SHA-256 checksums · approved
- PATTERN-002 · HMAC-signed opaque session cookies, SHA-256 DB session hashes, and cookie-nonce CSRF · approved
- PATTERN-003 · Deterministic RFC 4180 public-dataset CSV normalization with explicit anomaly flagging · candidate

---

## PATTERN-001 · Advisory-locked sequential SQL migrations with SHA-256 checksums
- **Status:** approved
- **Confirmed:** 2026-12-11
- **How:** On startup (and test suite bootstrap), acquire a dedicated `pg` client and `pg_advisory_lock`, ensure `schema_migrations (version, checksum, applied_at)` exists, sort `backend/migrations/*.sql` lexicographically, verify SHA-256 checksums of already-applied migrations to catch accidental edits, and apply new files inside `BEGIN ... COMMIT` transactions (`D-001`).
- **Example:** [migrate.ts](../../backend/src/db/migrate.ts) and [001_initial_schema.sql](../../backend/migrations/001_initial_schema.sql).

## PATTERN-002 · HMAC-signed opaque session cookies, SHA-256 DB session hashes, and cookie-nonce CSRF
- **Status:** approved
- **Confirmed:** 2026-12-11
- **How:** Issue 256-bit random session tokens signed with `SESSION_SECRET` HMAC in an `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookie (`p39_session`), storing only `SHA-256(rawToken)` in PostgreSQL `sessions` and resolving `users.role` via a live `sessions INNER JOIN users` query on every protected request (`D-002`). Pair mutating `/api/*` requests with `GET /api/auth/csrf` issuing a `p39_csrf` cookie nonce and an `X-CSRF-Token` `CSRF_SECRET` HMAC token.
- **Example:** [cookies.ts](../../backend/src/auth/cookies.ts), [csrf.ts](../../backend/src/middleware/csrf.ts), and [auth.ts](../../backend/src/middleware/auth.ts).

## PATTERN-003 · Deterministic RFC 4180 public-dataset CSV normalization with explicit anomaly flagging
- **Status:** candidate
- **How:** Parse dirty municipal CSV exports with a full RFC 4180 state machine (handling UTF-8 BOM, quoted multiline cells, and escaped quotes), sanitize legacy CP1252 C1 punctuation (`0x84`–`0x97`), assign deterministic row-indexed external keys (`amccrs-2026-XXXX`) alongside raw registration numbers, and emit byte-for-byte deterministic JSON (omitting runtime timestamps) that flags malformed/blank rows (`isMalformed: true`, `anomalyType`) instead of guessing values from free-text notes (`D-009`, `C-006`).
- **Example:** [amccrs.ts](../../backend/src/ingest/amccrs.ts), [parse-amccrs.ts](../../scripts/parse-amccrs.ts), and [parse-amccrs.test.ts](../../backend/tests/parse-amccrs.test.ts).
