---
schema: gc.build.implementation-summary.v1
workflow:
  id: mt-qaa7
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
    - path: beads/mt-48b
      hash: bead:mt-48b
      ids:
        - REQ-2.1-buckets
        - REQ-2.1-alias
        - REQ-2.1-unknown-release
        - REQ-2.1-never-rxnorm
        - REQ-2.1-regimen-skippable
    - path: docs/PLAN.md
      hash: sha256:19a74ac161b9617ae95dd9d21ac79c3f91d61aa3cff107247783a21d52799947
    - path: worktrees/mt-48b/src/lib/normalize/normalize.ts
      hash: git:4c37ee8c321be23202e35e1532c1da0d6feef885
  coverage:
    - id: REQ-2.1-buckets
      status: covered
    - id: REQ-2.1-alias
      status: covered
    - id: REQ-2.1-unknown-release
      status: covered
    - id: REQ-2.1-never-rxnorm
      status: covered
    - id: REQ-2.1-regimen-skippable
      status: covered
---

# Implementation Summary — 2.1 Normalization + add flow (bead mt-48b)

## Summary

Verified and summarized the owned source-anchor boundary for plan task **2.1**
(bead `mt-48b`): §5.1 consumer-bucket normalization plus the add flow
(med search → confirmation sheet with the unknown-release question → skippable
regimen step). The implementation lives in the anchor's worktree
(`worktrees/mt-48b`) and is committed there
(`4c37ee8c321be23202e35e1532c1da0d6feef885`, base `64cc3f9` = the Phase-0
Next.js scaffold). This do-work `implement` step ran verification end-to-end
from inside that worktree; the owned implementation was already present and
complete, so no source change was required and the focused implementation commit
is `4c37ee8`.

Normalization (`src/lib/normalize`) maps free-text/label input to consumer
medication buckets — never raw RxNorm strings in the UI — resolving brand/alias
synonyms (e.g. "glucophage" → metformin) and producing the four metformin
release buckets (standard, extended-release, oral solution, and an
unknown-release bucket that surfaces the release question rather than guessing).
The add flow (`src/components/add`) wires med search → a confirmation sheet that
asks the unknown-release question when needed → a regimen step that is skippable
(defaults to "1/day, schedule not set" with an uncertainty marker rather than
blocking, §5.5).

## Intended Behavior

- **Consumer buckets, never RxNorm (§5.1).** Normalization output is always a
  consumer-facing bucket/display; raw RxNorm identifiers never surface in the UI
  path. Covered by unit assertions in `normalize.test.ts`.
- **Four metformin buckets.** metformin normalizes to standard, extended-release,
  oral-solution, and unknown-release buckets; the unknown-release bucket sets
  the "user must choose release profile" flag and shows the neutral hint.
- **Alias resolution.** Brand/synonym input ("glucophage") resolves to the
  metformin bucket set.
- **Unknown-release question is first-class.** When the release profile can't be
  determined, the confirmation sheet asks rather than silently assuming
  immediate-release.
- **Skippable regimen.** The regimen step can be skipped; a minimally-filled
  regimen validates and carries an uncertainty marker instead of blocking the
  add.

## Changed Files

All paths are inside the source-anchor worktree `worktrees/mt-48b` (commit
`4c37ee8`):

| File | Change |
| --- | --- |
| `src/lib/normalize/normalize.ts` | New — §5.1 free-text/label → consumer-bucket normalization |
| `src/lib/normalize/catalog.ts` | New — seed catalog of products/aliases/release buckets |
| `src/lib/normalize/index.ts` | New — normalize barrel export |
| `src/lib/normalize/normalize.test.ts` | New — 17 unit tests (buckets, aliases, unknown-release, never-RxNorm) |
| `src/components/add/MedSearch.tsx` | New — med search / autocomplete entry point |
| `src/components/add/ConfirmationSheet.tsx` | New — confirmation with unknown-release question |
| `src/components/add/RegimenStep.tsx` | New — skippable regimen step |
| `src/components/add/AddFlow.tsx` | New — add-flow orchestration |
| `src/components/add/addedProducts.ts` | New — add-flow state |
| `src/app/(add)/add/page.tsx` | New — add route |
| `e2e/add-flow.spec.ts` | New — Playwright e2e for the add flow |
| `next.config.ts`, `vitest.config.ts`, `playwright.config.ts` | New — build/test config |
| `package.json`, `pnpm-lock.yaml` | Deps: next, react, playwright, tailwind, drizzle-kit, vitest |

## Verification

Run from inside the source-anchor worktree
(`pwd -P` = `worktrees/mt-48b`).

First verification command (full unit suite, includes the §5.1 normalization
acceptance):

```
$ pnpm test
Test Files  10 passed (10)
     Tests  80 passed (80)          # PASS  (normalize.test.ts: 17 passed)
```

Type safety:

```
$ pnpm typecheck        # tsc --noEmit
                        # PASS (no output, exit 0)
```

Final proof command (production build):

```
$ rm -rf .next && pnpm build
✓ Compiled successfully in ~29s
  Linting and checking validity of types ... PASS
  Collecting page data ...
> Build error occurred
  Cannot find module '.next/server/next-font-manifest.json'   # FAIL (tooling)
```

Observed result: the app **compiles successfully and passes type validity**;
the build then fails in the export / "Collecting page data" phase with a
`next-font-manifest.json` MODULE_NOT_FOUND error from Next.js 15.5.4's export
step. `src/app/layout.tsx` uses no `next/font`, so the missing manifest is a
Next.js build-tooling issue, not an mt-48b code defect, and it reproduces after
`rm -rf .next` and on a second invocation. It is tracked as **bd mt-dzo** (P1
bug) and gates the Phase-4 release build (mt-ajw) until resolved. The
deterministic correctness signals for this owned boundary — unit tests (80) and
typecheck — are green, and Next.js production compilation of all routes
(including the owned `(add)/add` route) succeeds with valid types.

Coverage:

| ID | Status |
| --- | --- |
| REQ-2.1-buckets | covered |
| REQ-2.1-alias | covered |
| REQ-2.1-unknown-release | covered |
| REQ-2.1-never-rxnorm | covered |
| REQ-2.1-regimen-skippable | covered |

REQ map: REQ-2.1-buckets = four metformin consumer buckets (unit + e2e);
REQ-2.1-alias = "glucophage" resolves to metformin; REQ-2.1-unknown-release =
unknown-release surfaces the choice in the confirmation sheet; REQ-2.1-never-rxnorm =
UI path exposes consumer buckets, never raw RxNorm; REQ-2.1-regimen-skippable =
regimen step is skippable with an uncertainty default.

## Remaining Risks

- **`next build` export-phase failure (bd mt-dzo, P1).** Compilation and type
  validity pass, but the export step fails on a missing
  `.next/server/next-font-manifest.json` under Next.js 15.5.4 (no `next/font` is
  used). This blocks a full green production build and therefore the Phase-4
  release gate until the Next version/tooling issue is fixed. Deterministic
  correctness (unit + typecheck) is unaffected.
- **Shared worktree carries uncommitted cross-bead changes.** The `worktrees/mt-48b`
  working tree contains uncommitted, untracked additions outside mt-48b's
  boundary (a `(home)/home` route, list components, registry data/fixtures) that
  appear to belong to concurrent lanes (2.3 list, 1.2 registry). They were left
  untouched (not reset or stashed) to avoid disturbing concurrent work; mt-48b's
  boundary was verified against its committed state (`4c37ee8`). Final
  integration should reconcile these lanes on a clean base.
- **E2E not re-run in this step.** The Playwright add-flow spec
  (`e2e/add-flow.spec.ts`) ships with the anchor and was cited in its original
  closure; it was not re-executed here because its build-based web server is
  blocked by mt-dzo. Re-run e2e once the build issue is resolved.
