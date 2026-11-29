#!/usr/bin/env bash
#
# bootstrap-cloud.sh — idempotent cloud provisioning for medtracker.
#
# Provisions the three cloud dependencies the MVP needs (docs/PLAN.md §7, §11 task 0.2),
# following the TractRecord bootstrap-script pattern: a single, re-runnable script that
# checks-before-creates every resource so a second run is a safe no-op.
#
#   1. Neon Postgres  — project + database, migrated with Drizzle (`pnpm db:migrate`).
#   2. Cloudflare R2  — private bucket `medtracker-data` for large data files (§7 storage).
#   3. Vercel         — linked project, env vars wired, a preview deploy off the migrated DB.
#
# The `gh`, `vercel`, `neon`/`neonctl`, and `wrangler` CLIs must be installed and
# authenticated (docs/PLAN.md §10.0). Run `./scripts/bootstrap-cloud.sh --check` first to
# see current provisioning state and authentication readiness without mutating anything.
#
# Usage:
#   scripts/bootstrap-cloud.sh [--check] [--no-deploy] [--help]
#
#   --check       Read-only: report auth status and which resources already exist. No writes.
#   --no-deploy   Provision Neon + R2 + Vercel env, but skip the final preview deploy.
#   --help        Show this help.
#
# Configuration (environment overrides; sensible defaults for the MVP):
#   NEON_PROJECT_NAME   Neon project name          (default: medtracker)
#   NEON_DB_NAME        Neon database name         (default: medtracker)
#   NEON_BRANCH         Neon branch for the URL    (default: main)
#   R2_BUCKET           R2 bucket name             (default: medtracker-data)
#   VERCEL_PROJECT      Vercel project name        (default: medtracker)
#   ENV_FILE            Where to persist secrets   (default: .env.local)
#
# The script writes discovered secrets (DATABASE_URL, R2_*) into $ENV_FILE, which is
# git-ignored. It never prints secret values to stdout and never commits them.
#
set -euo pipefail

# --- Locate repo root so the script works from any CWD -----------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd -P)"
cd "$REPO_ROOT"

# --- Configuration -----------------------------------------------------------------------
NEON_PROJECT_NAME="${NEON_PROJECT_NAME:-medtracker}"
NEON_DB_NAME="${NEON_DB_NAME:-medtracker}"
NEON_BRANCH="${NEON_BRANCH:-main}"
R2_BUCKET="${R2_BUCKET:-medtracker-data}"
VERCEL_PROJECT="${VERCEL_PROJECT:-medtracker}"
ENV_FILE="${ENV_FILE:-.env.local}"

CHECK_ONLY=0
DO_DEPLOY=1

# --- Output helpers ----------------------------------------------------------------------
c_reset=$'\033[0m'; c_dim=$'\033[2m'; c_red=$'\033[31m'; c_grn=$'\033[32m'; c_ylw=$'\033[33m'; c_blu=$'\033[34m'
if [ ! -t 1 ]; then c_reset=""; c_dim=""; c_red=""; c_grn=""; c_ylw=""; c_blu=""; fi

log()  { printf '%s==>%s %s\n' "$c_blu" "$c_reset" "$*"; }
ok()   { printf '%s  ✓%s %s\n' "$c_grn" "$c_reset" "$*"; }
warn() { printf '%s  !%s %s\n' "$c_ylw" "$c_reset" "$*" >&2; }
skip() { printf '%s  ·%s %s\n' "$c_dim" "$c_reset" "$*"; }
die()  { printf '%s  ✗%s %s\n' "$c_red" "$c_reset" "$*" >&2; exit 1; }

usage() { sed -n '2,/^set -euo/p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//; /^set -euo/d'; }

# --- Arg parsing -------------------------------------------------------------------------
while [ $# -gt 0 ]; do
  case "$1" in
    --check)     CHECK_ONLY=1 ;;
    --no-deploy) DO_DEPLOY=0 ;;
    -h|--help)   usage; exit 0 ;;
    *) die "unknown argument: $1 (try --help)" ;;
  esac
  shift
done

# Prefer `neonctl`; fall back to the `neon` alias.
NEON_CLI="neonctl"; command -v neonctl >/dev/null 2>&1 || NEON_CLI="neon"

# --- Precondition: required CLIs present --------------------------------------------------
require_clis() {
  local missing=0 cli
  for cli in gh vercel "$NEON_CLI" wrangler pnpm jq; do
    if command -v "$cli" >/dev/null 2>&1; then
      ok "$cli installed"
    else
      warn "$cli NOT installed"
      missing=1
    fi
  done
  [ "$missing" -eq 0 ] || die "install the missing CLIs before provisioning (docs/PLAN.md §10.0)"
}

# --- Auth checks (read-only) --------------------------------------------------------------
# Each sets a global <name>_OK=1 on success so --check can report a full picture, and
# provisioning can fail fast on the specific CLI it needs.
GH_OK=0; VERCEL_OK=0; NEON_OK=0; WRANGLER_OK=0

check_auth() {
  if gh auth status >/dev/null 2>&1; then GH_OK=1; ok "gh authenticated"; else warn "gh not authenticated (run: gh auth login)"; fi
  if vercel whoami >/dev/null 2>&1; then VERCEL_OK=1; ok "vercel authenticated as $(vercel whoami 2>/dev/null)"; else warn "vercel not authenticated (run: vercel login)"; fi
  if "$NEON_CLI" me >/dev/null 2>&1; then NEON_OK=1; ok "neon authenticated"; else warn "neon not authenticated (run: $NEON_CLI auth)"; fi
  if wrangler whoami 2>/dev/null | grep -q "You are logged in"; then WRANGLER_OK=1; ok "wrangler authenticated"; else warn "wrangler not authenticated (run: wrangler login)"; fi
}

# --- Env file persistence (idempotent upsert of KEY=VALUE) --------------------------------
ensure_env_file() { [ -f "$ENV_FILE" ] || { : > "$ENV_FILE"; skip "created $ENV_FILE"; }; }

# upsert_env KEY VALUE — replace an existing KEY= line or append. Never echoes VALUE.
upsert_env() {
  local key="$1" value="$2" tmp
  ensure_env_file
  tmp="$(mktemp)"
  grep -v -E "^${key}=" "$ENV_FILE" > "$tmp" 2>/dev/null || true
  printf '%s=%s\n' "$key" "$value" >> "$tmp"
  mv "$tmp" "$ENV_FILE"
  ok "wrote ${key} to ${ENV_FILE}"
}

# ============================================================================================
# Neon Postgres
# ============================================================================================
neon_project_id() {
  # Emit the project id whose name matches NEON_PROJECT_NAME, or empty if none.
  # neonctl may return a bare array or an object wrapping `.projects`; handle both.
  "$NEON_CLI" projects list --output json 2>/dev/null \
    | jq -r --arg n "$NEON_PROJECT_NAME" \
        '(if type == "object" then .projects else . end)[] | select(.name == $n) | .id' \
    | head -n1
}

provision_neon() {
  log "Neon Postgres"
  [ "$NEON_OK" -eq 1 ] || die "neon not authenticated"

  local pid; pid="$(neon_project_id || true)"
  if [ -n "$pid" ]; then
    skip "Neon project '$NEON_PROJECT_NAME' already exists ($pid)"
  else
    log "creating Neon project '$NEON_PROJECT_NAME'"
    pid="$("$NEON_CLI" projects create --name "$NEON_PROJECT_NAME" --output json \
      | jq -r '.project.id')"
    [ -n "$pid" ] && [ "$pid" != "null" ] || die "failed to create Neon project"
    ok "created Neon project ($pid)"
  fi

  # Pooled connection string for the target branch/db (idempotent read).
  local db_url
  db_url="$("$NEON_CLI" connection-string "$NEON_BRANCH" \
    --project-id "$pid" --database-name "$NEON_DB_NAME" --pooled 2>/dev/null || true)"
  [ -n "$db_url" ] || die "could not resolve Neon connection string for $NEON_BRANCH/$NEON_DB_NAME"
  upsert_env DATABASE_URL "$db_url"

  # Apply Drizzle migrations against the provisioned DB (idempotent: migrations are tracked).
  if [ -d drizzle ] && pnpm run 2>/dev/null | grep -q "db:migrate"; then
    log "applying Drizzle migrations (pnpm db:migrate)"
    DATABASE_URL="$db_url" pnpm db:migrate && ok "migrations applied" \
      || warn "pnpm db:migrate failed — inspect migration output"
  else
    skip "no drizzle migrations found yet (pnpm db:migrate) — skipping"
  fi
}

# ============================================================================================
# Cloudflare R2
# ============================================================================================
r2_bucket_exists() {
  wrangler r2 bucket list 2>/dev/null | grep -qE "(^|[[:space:]])${R2_BUCKET}([[:space:]]|\$)"
}

provision_r2() {
  log "Cloudflare R2"
  [ "$WRANGLER_OK" -eq 1 ] || die "wrangler not authenticated"

  if r2_bucket_exists; then
    skip "R2 bucket '$R2_BUCKET' already exists"
  else
    log "creating R2 bucket '$R2_BUCKET'"
    wrangler r2 bucket create "$R2_BUCKET" && ok "created R2 bucket '$R2_BUCKET'" \
      || die "failed to create R2 bucket '$R2_BUCKET'"
  fi
  skip "R2 API tokens (R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY) are created once in the"
  skip "Cloudflare dashboard (R2 » Manage API Tokens); add them to $ENV_FILE and Vercel envs."
}

# ============================================================================================
# Vercel
# ============================================================================================
vercel_linked() { [ -f ".vercel/project.json" ]; }

# vercel_set_env KEY VALUE TARGET... — idempotent: remove existing then add for each target.
vercel_set_env() {
  local key="$1" value="$2"; shift 2
  local target
  for target in "$@"; do
    vercel env rm "$key" "$target" --yes >/dev/null 2>&1 || true
    printf '%s' "$value" | vercel env add "$key" "$target" >/dev/null 2>&1 \
      && ok "vercel env $key ($target) set" \
      || warn "could not set vercel env $key ($target)"
  done
}

provision_vercel() {
  log "Vercel"
  [ "$VERCEL_OK" -eq 1 ] || die "vercel not authenticated"

  if vercel_linked; then
    skip "Vercel project already linked (.vercel/project.json)"
  else
    log "linking Vercel project '$VERCEL_PROJECT'"
    vercel link --yes --project "$VERCEL_PROJECT" >/dev/null 2>&1 \
      && ok "linked Vercel project '$VERCEL_PROJECT'" \
      || die "failed to link Vercel project '$VERCEL_PROJECT'"
  fi

  # Wire the DB URL from $ENV_FILE into Vercel (preview + production).
  local db_url; db_url="$(grep -E '^DATABASE_URL=' "$ENV_FILE" 2>/dev/null | head -n1 | cut -d= -f2-)"
  if [ -n "$db_url" ]; then
    vercel_set_env DATABASE_URL "$db_url" preview production
  else
    warn "DATABASE_URL not in $ENV_FILE — run Neon provisioning first"
  fi

  if [ "$DO_DEPLOY" -eq 1 ]; then
    log "deploying preview build"
    local url
    if url="$(vercel deploy --yes 2>/dev/null | tail -n1)"; then
      ok "preview deploy: $url"
    else
      warn "preview deploy failed — check 'vercel deploy' output"
    fi
  else
    skip "--no-deploy set; skipping preview deploy"
  fi
}

# ============================================================================================
# Main
# ============================================================================================
main() {
  log "medtracker cloud bootstrap  (repo: $REPO_ROOT)"
  require_clis
  check_auth

  if [ "$CHECK_ONLY" -eq 1 ]; then
    log "check-only mode — reporting current state (no writes)"
    if [ "$NEON_OK" -eq 1 ]; then
      local pid; pid="$(neon_project_id || true)"
      [ -n "$pid" ] && ok "Neon project '$NEON_PROJECT_NAME' present ($pid)" || skip "Neon project '$NEON_PROJECT_NAME' absent"
    fi
    if [ "$WRANGLER_OK" -eq 1 ]; then
      r2_bucket_exists && ok "R2 bucket '$R2_BUCKET' present" || skip "R2 bucket '$R2_BUCKET' absent"
    fi
    vercel_linked && ok "Vercel project linked" || skip "Vercel project not linked"
    log "check complete"
    return 0
  fi

  provision_neon
  provision_r2
  provision_vercel

  log "bootstrap complete — secrets in $ENV_FILE (git-ignored)"
  log "re-run any time; existing resources are detected and left untouched (idempotent)."
}

main "$@"
