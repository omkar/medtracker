---
schema: gc.build.implementation-summary.v1
workflow:
  id: mt-i1wc
  formula: do-work
methodology:
  pack: gascity
  name: build-basic
producer:
  formula: do-work
  stage: implement
  attempt: 1
status: approved
trace:
  upstream:
    - path: beads/mt-71t
      hash: bead:mt-71t
      ids:
        - REQ-1.4-migrations
        - REQ-1.4-roundtrip
        - REQ-1.4-auth
        - REQ-1.4-person
    - path: docs/PLAN.md
      hash: sha256:19a74ac161b9617ae95dd9d21ac79c3f91d61aa3cff107247783a21d52799947
    - path: worktrees/mt-71t/src/db/schema.ts
      hash: git:aa902d0030be8570adfa557dd96a0fae5c99db95
  coverage:
    - id: REQ-1.4-migrations
      status: covered
    - id: REQ-1.4-roundtrip
      status: covered
    - id: REQ-1.4-auth
      status: covered
    - id: REQ-1.4-person
      status: covered
---

# Implementation Summary — 1.4 DB schema + hybrid persistence + Better Auth (bead mt-71t)

## Summary

Implemented plan task **1.4** for the source anchor bead `mt-71t`: the Drizzle
database schema for every `docs/PLAN.md` §6 entity, the localStorage↔server
hybrid persistence layer, and Better Auth (Google OAuth + Resend magic links).
The work lives in the owned worktree for the source anchor
(`worktrees/mt-71t`) and is committed there
(`aa902d0030be8570adfa557dd96a0fae5c99db95`, base `7d324e1` = the 1.1 schemas
lane). This do-work `implement` step verified that owned boundary end-to-end
from inside the worktree; the implementation was already present and complete,
so no source change was required and the focused implementation commit is
`aa902d0`.

Drizzle tables model all §6 entities (`person`, `product`, `regimen`,
`substance_registry`, `sheet_snapshot`, `label_extraction`) plus the Better Auth
tables (`user`, `session`, `account`, `verification`). Nested, Zod-owned value
objects (ingredient trees, consumer buckets, blend structures) are stored as
typed `jsonb` so the shared schema's proprietary-blend invariants stay enforced
end to end. The hybrid persistence layer exposes a `Workspace`
(`{ person, products, regimens }`) behind a store interface with a localStorage
store (signed-out) and a Drizzle server store (signed-in, full-replace in a
transaction), plus `selectStore` and a `migrateLocalToServer` handoff. Better
Auth is assembled by a pure, testable `buildAuthOptions` with a lazy `getAuth`;
Google OAuth is credential-gated and magic links use Resend with an offline
fixture mailer, so everything runs with no API keys.

## Intended Behavior

- **Schema.** `pnpm db:generate` produces a single committed migration
  (`drizzle/0000_watery_the_leader.sql`) covering all §6 domain tables and the
  four Better Auth tables. The `person` entity ships from day one with an
  optional `user_id` FK (anonymous-localStorage-first; multi-profile UI is out
  of MVP scope but the entity exists).
- **Blend invariants survive persistence.** Ingredient trees are persisted as
  Zod-validated `jsonb`, so a proprietary-blend child that violates the
  no-inferred-amount rule cannot round-trip — the shared schema rejects it on
  read/write just as in memory.
- **Hybrid persistence.** Signed-out users persist to localStorage; signed-in
  users persist to the server store (full-replace within a transaction).
  `selectStore` picks the backing store from auth state and
  `migrateLocalToServer` hands a local workspace off to the server on sign-in.
- **Auth.** `buildAuthOptions` is a pure function of its config; Google OAuth is
  only enabled when credentials are present, and magic-link email uses Resend in
  production and a fixture mailer offline. `getAuth` lazily constructs the
  instance so importing the module never requires live credentials.

## Changed Files

All paths are inside the source-anchor worktree `worktrees/mt-71t` (commit
`aa902d0`):

| File | Change |
| --- | --- |
| `src/db/schema.ts` | New — Drizzle tables for all §6 entities; Zod-owned value objects as typed `jsonb` |
| `src/db/auth-schema.ts` | New — Better Auth `user`/`session`/`account`/`verification` tables |
| `src/db/client.ts` | New — Neon serverless Drizzle client factory |
| `src/db/index.ts` | New — db barrel export |
| `src/db/schema.test.ts` | New — schema/table shape + blend-invariant persistence tests |
| `src/lib/persistence/workspace.ts` | New — `Workspace` model + store interface |
| `src/lib/persistence/local-store.ts` | New — localStorage-backed store (signed-out) |
| `src/lib/persistence/server-store.ts` | New — Drizzle server store (full-replace in txn) |
| `src/lib/persistence/index.ts` | New — `selectStore` + `migrateLocalToServer` handoff |
| `src/lib/persistence/fixtures.ts` | New — synthetic (no-PHI) workspace fixtures |
| `src/lib/persistence/local-store.test.ts` | New — localStorage round-trip tests |
| `src/lib/persistence/server-store.test.ts` | New — server round-trip tests (PGlite) |
| `src/lib/auth/options.ts` | New — pure `buildAuthOptions` (Google + Resend magic links) |
| `src/lib/auth/mailer.ts` | New — Resend mailer + offline fixture mailer |
| `src/lib/auth/index.ts` | New — lazy `getAuth` |
| `src/lib/auth/options.test.ts` | New — auth option-assembly tests (creds-gated) |
| `drizzle/0000_watery_the_leader.sql` | New — committed migration for all tables |
| `drizzle/meta/*` | New — drizzle-kit snapshot + journal |
| `drizzle.config.ts` | New — drizzle-kit config |
| `.env.example` | New — documented env vars (DB, Google, Resend) |
| `package.json`, `pnpm-lock.yaml` | Deps: drizzle-orm/-kit, better-auth, resend, @neondatabase/serverless, PGlite |

## Verification

Run from inside the source-anchor worktree
(`pwd -P` = `worktrees/mt-71t`).

First verification command (full offline suite, PGlite — no API keys):

```
$ pnpm test
Test Files  10 passed (10)
     Tests  48 passed (48)          # PASS
```

Scoped DB suite:

```
$ pnpm test src/db
Test Files  1 passed (1)
     Tests  6 passed (6)            # PASS
```

Type safety:

```
$ pnpm typecheck        # tsc --noEmit
                        # PASS (no output, exit 0)
```

Final proof command (migration is committed and idempotent):

```
$ pnpm db:generate
No schema changes, nothing to migrate 😴   # PASS — git status clean, no diff
```

All four commands observed PASS. The persistence round-trip is proven by
`src/lib/persistence/local-store.test.ts` (localStorage) and
`src/lib/persistence/server-store.test.ts` (server, PGlite), and blend
invariants are shown to survive persistence in `src/db/schema.test.ts`.

Coverage:

| ID | Status |
| --- | --- |
| REQ-1.4-migrations | covered |
| REQ-1.4-roundtrip | covered |
| REQ-1.4-auth | covered |
| REQ-1.4-person | covered |

REQ map: REQ-1.4-migrations = migration committed + idempotent
(`drizzle/0000_watery_the_leader.sql`, `db:generate` clean); REQ-1.4-roundtrip =
localStorage and server round-trip persistence tests pass; REQ-1.4-auth = Better
Auth configured with Google OAuth + Resend magic links (`buildAuthOptions`);
REQ-1.4-person = `person` entity present in the schema from day one.

## Remaining Risks

- **No live-Postgres / live-OAuth verification.** All tests run offline against
  PGlite with a fixture mailer and credential-gated OAuth; the schema and auth
  wiring have not been exercised against a real Neon database, Google OAuth
  consent flow, or Resend delivery. Confirm during Phase-0/Phase-4 integration
  (`mt-vh2` infra + release gate) that migrations apply to Neon and that the
  Google/Resend credentials wire through `buildAuthOptions` as expected.
- **Full-replace server writes.** The server store persists a workspace by
  replacing rows within a transaction; this is correct for single-profile MVP
  use but is not optimized for concurrent multi-writer editing. Revisit if
  multi-profile/multi-device editing lands post-MVP.
- **Separate-drain base.** The worktree is based on the 1.1 schemas commit
  (`7d324e1`), not the Phase-0 Next.js scaffold; final `pnpm build` of the
  integrated app is deferred to integration when scaffold task `0.1` lands in
  the same tree.
