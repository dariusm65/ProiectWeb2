# Deployment & Operations Runbook — ProiectWeb2 (P39)

This runbook documents local full-stack execution via Docker Compose and production deployment on the Ubuntu Azure VM (`p39-bucuresti.duckdns.org`, `74.148.50.16`) behind the VM's host-level `caddy.service` (`D-011`).

---

## 1. Local Full-Stack Environment (Docker Compose)

1. Copy `.env.example` to `.env` and generate strong local secrets (never commit `.env`):
   ```bash
   cp .env.example .env
   openssl rand -hex 32   # paste into SESSION_SECRET
   openssl rand -hex 32   # paste into CSRF_SECRET
   ```
2. Set `POSTGRES_PASSWORD`, update `DATABASE_URL` to match it, and (optionally) set `SEED_ON_STARTUP=true` plus strong passwords for `SEED_VISITOR_PASSWORD`, `SEED_SUBSCRIBER_PASSWORD`, `SEED_CURATOR_PASSWORD`, and `SEED_ADMIN_PASSWORD`.
3. Build and start PostgreSQL 16, Mailpit, and the non-root Node 22 app container:
   ```bash
   docker compose up -d --build
   ```
   - Application & React SPA: `http://localhost:3000`
   - Health check: `http://localhost:3000/api/health`
   - OpenAPI / Swagger UI: `http://localhost:3000/api/docs`
   - Mailpit Web UI (captured emails): `http://localhost:8025`
4. Run the smoke script against the local stack (exporting your `.env` `SEED_*` variables in the current shell):
   ```bash
   set -a && source .env && set +a
   ./scripts/smoke.sh http://localhost:3000
   ```

---

## 2. Production Architecture on Ubuntu Azure VM (`p39-bucuresti.duckdns.org`)

- **Domain & TLS:** `p39-bucuresti.duckdns.org` points to the Azure VM's public IPv4 address (`74.148.50.16`).
- **Host Reverse Proxy (`caddy.service`):** Systemd `caddy.service` is already installed on the host and bound to ports `80` and `443`, terminating Let's Encrypt HTTPS and reverse-proxying traffic to `127.0.0.1:3000`. The repository's [Caddyfile](../Caddyfile) mirrors `/etc/caddy/Caddyfile` for parity.
- **Containers ([docker-compose.prod.yml](../docker-compose.prod.yml)):**
  - `app`: Multi-stage non-root (`USER node`) container bound strictly to `127.0.0.1:3000:3000` (not exposed directly to the public internet), running sequential SQL migrations on startup and mounting persistent `uploads` at `/app/uploads`.
  - `postgres`: `postgres:16-alpine` attached only to the internal Docker bridge network (port `5432` is **not** published to the host), backed by the persistent `pgdata` volume.

### Azure NSG & UFW Firewall Rules
Allow inbound `22/tcp` (SSH), `80/tcp` (HTTP ACME redirect), and `443/tcp` + `443/udp` (HTTPS/HTTP3). Keep ports `3000` and `5432` closed externally.

---

## 3. One-Time VM Setup

1. Verify `/etc/caddy/Caddyfile` matches [Caddyfile](../Caddyfile) and reload Caddy if modified:
   ```bash
   sudo caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl reload caddy
   ```
2. Clone the repository onto the VM (for example `/opt/p39`):
   ```bash
   sudo mkdir -p /opt/p39 && sudo chown "$USER:$USER" /opt/p39
   git clone <repo-git-url> /opt/p39
   cd /opt/p39
   ```
3. Create `/opt/p39/.env.prod` (`chmod 600 .env.prod`) with real production values (never committed):
   ```ini
   NODE_ENV=production
   PORT=3000

   POSTGRES_USER=p39_prod
   POSTGRES_PASSWORD=<strong-random-db-password>
   POSTGRES_DB=p39
   DATABASE_URL=postgresql://p39_prod:<strong-random-db-password>@postgres:5432/p39

   SESSION_SECRET=<64-hex-chars-from-openssl-rand-hex-32>
   CSRF_SECRET=<different-64-hex-chars-from-openssl-rand-hex-32>

   AUTH_RATE_LIMIT_MAX=10
   AUTH_RATE_LIMIT_WINDOW_MS=900000

   # Brevo SMTP (C-005)
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_USER=<brevo-smtp-login>
   SMTP_PASS=<brevo-smtp-key>
   SMTP_FROM=alerts@p39-bucuresti.duckdns.org

   REFERENCE_CITY_NAME=Bucharest
   REFERENCE_CITY_LAT=44.4268
   REFERENCE_CITY_LNG=26.1025

   UPLOADS_DIR=/app/uploads

   # Idempotent test accounts (one per role; never hardcoded)
   SEED_ON_STARTUP=false
   SEED_VISITOR_EMAIL=visitor@p39-bucuresti.duckdns.org
   SEED_VISITOR_PASSWORD=<strong-unique-password>
   SEED_SUBSCRIBER_EMAIL=subscriber@p39-bucuresti.duckdns.org
   SEED_SUBSCRIBER_PASSWORD=<strong-unique-password>
   SEED_CURATOR_EMAIL=curator@p39-bucuresti.duckdns.org
   SEED_CURATOR_PASSWORD=<strong-unique-password>
   SEED_ADMIN_EMAIL=admin@p39-bucuresti.duckdns.org
   SEED_ADMIN_PASSWORD=<strong-unique-password>
   ```
4. Launch the production stack and seed the 4 test role accounts:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   docker compose -f docker-compose.prod.yml exec -T app node backend/dist/seed-cli.js
   ```

---

## 4. GitHub Actions CI & Auto-Deploy Secrets

Configure these repository secrets under **Settings → Secrets and variables → Actions**:

| Secret | Purpose |
|---|---|
| `AZURE_VM_HOST` | `p39-bucuresti.duckdns.org` (or static VM IP `74.148.50.16`) |
| `AZURE_VM_USER` | Ubuntu deploy SSH user (member of `docker` group) |
| `AZURE_VM_PORT` | SSH port (optional; defaults to `22`) |
| `AZURE_VM_SSH_KEY` | Dedicated Ed25519 private key authorized in `~/.ssh/authorized_keys` on the VM |
| `DEPLOY_APP_DIR` | Absolute repo path on the VM (e.g. `/opt/p39`) |
| `LIVE_URL` | `https://p39-bucuresti.duckdns.org` (runs post-deploy `scripts/smoke.sh`) |
| `SEED_VISITOR_EMAIL` / `SEED_VISITOR_PASSWORD` | Smoke check credentials for `visitor` |
| `SEED_SUBSCRIBER_EMAIL` / `SEED_SUBSCRIBER_PASSWORD` | Smoke check credentials for `subscriber` |
| `SEED_CURATOR_EMAIL` / `SEED_CURATOR_PASSWORD` | Smoke check credentials for `curator` |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Smoke check credentials for `admin` |

On every push to `main`, `.github/workflows/ci.yml` runs the `verify` job (`ledger-lint.py`, ESLint, `tsc --noEmit`, Vitest + Supertest on real PostgreSQL 16, `npm audit --omit=dev`, and Playwright E2E) and, only if green, executes the `deploy` job via SSH followed by `./scripts/smoke.sh "$LIVE_URL"`.

---

## 5. Smoke Verification, Backups & Rollback

### Live Smoke Verification
```bash
set -a && source .env.prod && set +a
./scripts/smoke.sh https://p39-bucuresti.duckdns.org
```
Expected output: `PASS` lines for `GET /api/health` (`200`), `GET /login` (`200`), unauthenticated `GET /api/auth/me` (`401`), and authenticated RBAC verification for `visitor`, `subscriber`, `curator`, and `admin`.

### PostgreSQL & Uploads Backup
```bash
docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" > "p39-db-$(date +%F).dump"
```

### Rollback
If a deployment fails smoke verification and migrations were additive:
```bash
cd /opt/p39
git checkout <previous-known-good-commit-sha>
docker compose -f docker-compose.prod.yml up -d --build
```
