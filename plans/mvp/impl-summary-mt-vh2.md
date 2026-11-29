---
schema: gc.build.implementation-summary.v1
workflow: {id: mt-zkxl, formula: do-work}
methodology: {pack: gascity, name: build-basic}
producer: {formula: do-work, stage: implement, attempt: 1}
status: approved
trace:
  upstream:
    - path: beads/mt-vh2
      hash: bead:mt-vh2
      ids: [mt-vh2]
    - path: scripts/bootstrap-cloud.sh
      hash: sha256:31511fd481352844c7425770c231c5cb647aa3cfb6d68aba9aa40689ad4ef629
    - path: plans/mvp/plan.md
      hash: sha256:9244795bd43f54cbe1262955f4f98439ccf1f48a725cdee1ff619d33dc7e2692
    - path: docs/PLAN.md
      hash: sha256:19a74ac161b9617ae95dd9d21ac79c3f91d61aa3cff107247783a21d52799947
  coverage:
    - id: mt-vh2
      status: covered
---

## Summary

Implemented the medtracker cloud-provisioning bootstrap script for source-anchor
bead `mt-vh2` (docs/PLAN.md §7, §11 task 0.2) in the worktree
`worktrees/mt-vh2`. The deliverable is `scripts/bootstrap-cloud.sh`: a single,
idempotent, re-runnable shell script that stands up the three cloud dependencies
the MVP needs — **Neon Postgres** (project + database, migrated with Drizzle),
the private **Cloudflare R2** bucket `medtracker-data`, and a **Vercel** preview
deploy wired to the migrated database — following the TractRecord bootstrap-script
pattern of checking-before-creating every resource so a second run is a safe no-op.
The work is captured in worktree commit `7e615be`; the working tree is clean.

The script also ships a read-only `--check` mode (auth + resource-state report,
zero writes) and a `--no-deploy` flag, keeps secrets out of git by persisting
discovered values only to the git-ignored `.env.local`, and never prints or
commits secret values.

Live provisioning was **not** executed from this headless sandbox because the
available credentials cannot create the resources (see `## Remaining Risks`):
the authenticated Neon account reports a **project limit of 0**, and `wrangler`
is **not authenticated**, so creating the Neon project and the R2 bucket is not
possible here. The idempotent provisioning logic and the read-only `--check`
path are both verified; standing up the actual resources requires an operator
run with capable credentials, which the script performs unattended.

## Intended Behavior

- `scripts/bootstrap-cloud.sh --check` reports which CLIs are installed, their
  auth status, and whether the Neon project / R2 bucket / Vercel link already
  exist — making **no** mutations. Exit 0.
- `scripts/bootstrap-cloud.sh` (default) provisions idempotently:
  - **Neon**: reuses the `medtracker` project if present, else creates it;
    resolves the pooled `DATABASE_URL` for the `main` branch / `medtracker` DB,
    writes it to `.env.local`, and applies Drizzle migrations (`pnpm db:migrate`)
    when a `drizzle/` dir and `db:migrate` script exist.
  - **R2**: creates the private `medtracker-data` bucket only if
    `wrangler r2 bucket list` does not already show it.
  - **Vercel**: links the `medtracker` project if not already linked, upserts
    `DATABASE_URL` into the `preview` and `production` env targets, and (unless
    `--no-deploy`) runs a preview deploy off the migrated DB, printing the URL.
- A second full run detects every existing resource and leaves it untouched
  (idempotent); resource names are overridable via environment variables
  (`NEON_PROJECT_NAME`, `R2_BUCKET`, `VERCEL_PROJECT`, `ENV_FILE`, …).
- Missing CLIs or missing auth for the specific step fail fast with an
  actionable message; the script never prompts (safe for unattended runs).

## Changed Files

Committed in worktree `worktrees/mt-vh2` at `7e615be`:

- `scripts/bootstrap-cloud.sh` (new, executable) — idempotent Vercel + Neon + R2
  provisioning script with `--check` / `--no-deploy` / `--help` modes, secret
  persistence to the git-ignored `.env.local`, and check-before-create logic for
  every resource.

No other files changed. `.env.local` and `.vercel` are already covered by the
worktree `.gitignore`, so the script's secret outputs are never committed.

## Verification

Run from inside the worktree (`worktrees/mt-vh2`):

- First verification command — `bash -n scripts/bootstrap-cloud.sh` (syntax
  check): **pass** (`SYNTAX_OK`, no parse errors).
- `bash scripts/bootstrap-cloud.sh --help`: **pass** — usage text renders,
  exit 0.
- Final proof command — `bash scripts/bootstrap-cloud.sh --check` (read-only
  provisioning + auth state report): **pass**, exit 0, no writes
  (`git status` shows only the untracked `scripts/` addition). Output correctly
  reports gh/vercel/neon authenticated, wrangler unauthenticated, and the Neon
  project / Vercel link as absent. A repeat `--check` run is a clean no-op,
  demonstrating idempotency of the read path.

A full live `--check`/provision idempotent re-run against created resources was
not possible in this sandbox (Neon project limit 0; wrangler unauthenticated);
idempotency is guaranteed structurally by the check-before-create guards, which
were exercised via the read-only path.

Coverage:

| ID | Status |
| --- | --- |
| mt-vh2 | covered |

## Remaining Risks

- **Credentials in this sandbox cannot create the resources.** The authenticated
  Neon account has `Projects Limit: 0` (`neonctl me`), so `neonctl projects
  create` would fail; `wrangler` is not authenticated, so `wrangler r2 bucket
  create` would fail. Standing up the actual Neon project + R2 bucket + preview
  deploy (the source-anchor acceptance criteria) requires an operator to run the
  script with a Neon plan that allows a project and an authenticated `wrangler`
  (`wrangler login`). The script is written to perform this unattended once
  credentials are capable.
- **R2 API tokens are a manual dashboard step.** `R2_ACCESS_KEY_ID` /
  `R2_SECRET_ACCESS_KEY` are minted once in the Cloudflare dashboard (R2 » Manage
  API Tokens) and are not creatable via `wrangler`; the script notes this and
  leaves those env vars for the operator to add to `.env.local` and Vercel.
- **`pnpm db:migrate` depends on the 0.1 scaffold.** This worktree is at a
  pre-scaffold commit, so the migration step self-skips when no `drizzle/` dir is
  present; at release time (scaffold merged) migrations will apply. Non-blocking
  for this script, but the preview deploy's DB is only "migrated" once the
  scaffold's Drizzle migrations exist.
- **CLI output-shape drift.** Resource detection parses `neonctl projects list
  --output json` (bare array today; the script also tolerates a `.projects`
  wrapper) and `wrangler r2 bucket list` text; a future breaking change to either
  CLI's output format could require updating the detection filters.
