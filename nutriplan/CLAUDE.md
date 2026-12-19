# Intake Grid — Claude Code Project Instructions

Applies to `nutriplan/` in `sunbot/intake-grid` (renamed from `sunbot/sandbox` in December 2026; old URLs redirect). Follow the shared rules in the repository root `AGENTS.md`. Before changes, inspect the relevant sections of `README.md` and `docs/ARCHITECTURE.md`, the affected source and tests, and `mobile/AGENTS.md` for mobile work.

Use `docs/AGENT_REFERENCE.md` on demand. Check known gaps for the affected feature, architecture for cross-layer changes, food database extensions for food sources or measures, validation commands for testing and deployment facts for operational work. Keep these instructions consistent with the actual code.

## Before opening the app up or charging for it

Read `docs/COMMERCIALIZATION.md` first (data licences, running costs, privacy, distribution, open owner decisions, and the
ready-to-open checklist), whenever the owner mentions launching, pricing, publishing, or inviting people beyond the current
group. Keep it current as items are resolved. Status today: **not cleared**.

## Product principles

Build a trustworthy, fast, intuitive nutrition and recipe-planning experience. Prioritize nutrition correctness, user data integrity, privacy, accessibility, and responsive Android UX. Preserve the current dark visual design unless asked to change it. Prefer small, coherent improvements over broad rewrites.

## Mobile UI conventions

- The app is dark-only ("Hearth" palette): see `docs/DESIGN_SYSTEM.md` for component and interaction standards. Tokens live in `mobile/src/theme/tokens.ts`, read via `useTheme()`. Don't change palette values without being asked.
- New or redesigned screens use `mobile/src/components/ds`. `src/lib/theme.ts` and `src/components/ui.tsx` are legacy (mirroring the same palette) and go away as screens migrate.
- Icons: Lucide, imported only from `src/components/ds/icons.ts` (per-icon paths; importing the package root is lint-blocked, ~2.3 MB). 20–22 dp, muted by default; accent only for meaningful emphasis. No emoji as UI icons (user-entered content keeps its emoji).
- Status is never shown by color alone (icon/word/number too); touch targets ≥ 48 dp; support large font scales.
- The web build must keep working (the owner uses it daily). `Alert.alert` does nothing on web: never rely on it for essential actions or feedback; use sheets, inline messages or the snackbar.

## Nutrition invariants — non-negotiable

1. Language models may parse requests and propose recipes but MUST NOT supply invented nutrition data. Numbers must come from traceable database entries, user-entered labels or deterministic calculations.
2. Preserve source and quality metadata; unknown nutrient values must remain unknown, not be treated as zero.
3. Distinguish per-100-g from per-serving, kcal from kJ, mg from mcg, raw from cooked, and mass from volume. Never invent a density or gram weight to make a restaurant item fit the model.
4. Keep diary and plan nutrition snapshots stable when foods or recipes are changed.
5. Show unmatched or ambiguous ingredients and amounts for user confirmation. Do not silently rewrite historical logs.
6. Preserve provenance and comply with commercial provider terms, storage, caching, and attribution conditions.

## Workflow for nontrivial work

1. Inspect relevant implementation and tests, including API contracts and database migrations.
2. Propose a brief implementation plan with user outcome, acceptance criteria, impacted areas, risks, edge cases, and verification steps. Request approval for destructive operations or breaking changes.
3. Implement one bounded vertical slice. Avoid unrelated refactors and style churn.
4. Add unit or integration tests for changed behavior; for bug fixes, reproduce with a regression test when feasible.
5. Run relevant builds, tests, type checks, lint and exports. Verify actual Android behavior for UI/native changes when possible.
6. Perform a fresh-context or independent review focused on correctness, security, nutrition semantics, regressions and scope.
7. Report files changed, tests actually run and their results, caveats, and remaining risks. Never claim verification you did not perform.

For a tiny UI-only change, keep the plan and review lightweight, not the PR or required checks. For all changes follow the root AGENTS.md merge policy.

## Security and operational safety

- Never check in credentials, actual user diaries, API keys, secrets, or personal data. Never put backend secrets in `EXPO_PUBLIC_*` variables.
- Accounts: Google sign-in via Firebase, invite-only (`docs/AUTH.md`). The API fails closed (fallback policy requires an active app user; production won't start without `Auth:FirebaseProjectId`). Every user-owned read/write is scoped by `owner_id` in repositories **and** EF query filters; raw SQL must name the owner. Never take a user id from request data. Native session tokens live in SecureStore, never AsyncStorage.
- Hosted API access should use HTTPS, bounded inputs, sensible rate limits and safe errors. Preserve anti-SSRF controls in `HttpWebPageFetcher`.
- Preserve/verify backups and use controlled, reversible database migrations. Avoid destructive operations and do not alter production data without explicit approval.
- Copilot PRs (owner's rule, 2026-11-23): at the end of each major phase, review open Copilot PRs targeting `master` for
  correctness, security, user-data safety, architectural fit, tests and conflicts with recent master. Ask the owner to merge reviewed ones one at a time after
  running the relevant tests (they get no CI on GitHub until approved, so run the suites locally, including Postgres); add
  missing safety tests on the working branch. Leave unsafe, incomplete (WIP) or conflicting ones open and report why. Never interrupt an
  active implementation phase for one. Record merges in `docs/PRODUCT_ROADMAP.md` and `docs/DEVELOPMENT_STATUS.md`.
- Follow root `AGENTS.md` for every change: its own branch, PR, review, green CI and owner-authorized merge. Stop and ask before destructive migrations, irreversible changes or paid services. Do not publish a release APK until required CI checks pass; use versioned immutable artifacts and protected signing keys.
- The repo's default branch is `master`: verify actual deployment and CI branch names rather than assuming `main`.

## Definition of done

Relevant acceptance criteria met; nutrition/data invariants preserved; error paths covered; appropriate tests and build checks passed or explicitly noted as unrun; migration and backward-compatibility risks identified; concise change summary supplied; docs updated when behavior changes.
