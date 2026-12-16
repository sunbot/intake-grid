# Phase 7 release gate: Plant variety & omega-3 (draft-2)

**Date:** 2026-12-15 · **Branch:** `feature/nutritional-intelligence-engine` (PR #107) · **Decision needed from:** the owner.

## Recommendation

**Release to the current invite-only group as a labelled draft, or hold for a reviewer: your call.** The owner tabled the
expert nutrition review on 2026-12-15 (no reviewer available); the code review findings of PR #107 were fixed first (see below). It is safe in the sense
that matters most here: every number is USDA's own value or a count, unknowns are shown as unknown, and the screen makes no
health claims and sets no targets. It is **not** reviewed science: the plant mapping is my rule-based draft, and two primary
sources behind the counting rules could not be read from this environment. Opening the app beyond the current group should wait
for a qualified reviewer (`docs/COMMERCIALIZATION.md`).

## What ships

| Piece | Where |
|---|---|
| Value model (unknown ≠ zero, measured / estimated / imputed / assumed zero kept apart) | `Domain/Intelligence/MarkerValue.cs`, `MarkerTotal.cs` |
| Plant-diversity counter (rules 2.1–2.14) | `Domain/Intelligence/PlantDiversity.cs` |
| Reference data (plant mapping, USDA dish ingredient lists, marker values), validated on load | `Infrastructure/Reference/` |
| Week calculation through foods, recipes and survey dishes | `Application/Intelligence/` |
| `GET /api/insights/intelligence?date=&today=` (owner-scoped through the existing repositories) | `Api/Endpoints/Endpoints.cs` |
| Screen "Plant variety & omega-3", linked from More and Nutrients | `mobile/src/app/intelligence.tsx` |

No database migration, no new table, no production data change, no paid service. The reference adds about 3.5 MB to the API
image and is loaded once on first use.

## Evidence it is correct

| Check | Result |
|---|---|
| Value model: hand-computed references, unit conversions, seeded property tests | 21 pass; a deliberate fault (unknown counted as covered) made 3 fail |
| Plant counter: worked examples from COUNTING_RULES §6, thresholds, unknown grams, order independence | 17 pass |
| Week service: recipes (scaled, nested, loop guard), survey dishes (nested, additives, partial), unknown vs zero, not weighed | 10 pass |
| Reference loader: shipped files load and match the manifest; 15 kinds of malformed row refused | 18 pass |
| **Independent check**: `reference_check.py` recomputes a sample week from USDA's **raw** files with its own derivation classification; the C# service must match it exactly | pass (salmon 85 g → EPA 732.7 mg, DHA 938.4 mg, from 0.862 / 1.104 g per 100 g) |
| App wording rules ("at least", copied values never added, no targets) | 5 unit tests pass |
| Screen in a browser (mocked API): draft label, minimum count, details, omega-3 notes, 48 dp rows, 404 message, no target/score words | 2 pass |
| Full shared gate (`scripts/gate.sh`) | see the PR body for the run |

Not verified: on an Android phone; against production data (no access from here); Postgres integration tests were skipped
locally (no `NUTRIPLAN_TEST_DB`), though nothing in this change touches the database.

## Code review fixes (PR #107, 2026-12-15)

All 13 findings of the code review were addressed on `fix/pr107-review`: marker status (nothing logged / unknown / partial /
complete) decided on the server from exact grams; values with no USDA derivation no longer "Estimated"; empty recipes stay
visible; rounding never hides a gap or a value, and minimums round down; the loader checks row counts and checksums; the
independent check was rewritten and widened; recursive work is bounded; unusable amounts are named and the rest of the week
kept; the plant view refreshes after recipe edits; plant categories settled; unclassified counts described as distinct foods;
folder selection in the scripts is deterministic.

**Release boundary (Codex's review of #108).** An app and a server from different sides of these fixes can't interpret each
other's totals (the #107 app showed a value with no stated method as "0 mg"; the #107 server counted such values as estimates).
So the endpoint serves only the current schema: the app sends `schema=2`, and a request without it gets **426 "Update Intake
Grid"** instead of totals. The only builds with the #107 screen are test APKs (`android-test-49449820870-1`); production never had
the endpoint. A current app talking to an older server gets no marker status and shows plants but no omega-3 totals. Merge #108
into #107 and release them together.

## Known limits users will see

1. Foods you entered yourself, branded foods and restaurant items can't be checked for plants: the count then says "at least".
2. Recipes are counted by their **current** ingredients, not as they were when logged (diary nutrition snapshots are unchanged).
3. Survey dishes have no omega-3 values in the reference: shown as unknown.
4. ALA is missing for many SR foods (walnuts included) because USDA reports only total 18:3 for them; ALA totals are often
   "at least" a small number. See MAPPING_REVIEW.md.
5. Entries without a gram weight (drinks by volume, restaurant items) are listed as "not included" in the omega-3 totals.
6. 4,276 USDA values (3,993 omega-3) have no stated or reliably known derivation; they are shown apart and never added, so more totals read
   "Not known" or "at least" than in the first draft.
7. A recipe graph larger than 5,000 steps for one entry, or an amount above 1,000 kg, is listed as not usable rather than
   counted.

## Open decisions (yours or a reviewer's)

1. Release to the current group as a draft now, or wait for a reviewer (expert review tabled by the owner, 2026-12-15).
2. Who reviews the science, and the 9 judgement calls in `MAPPING_REVIEW.md` (juice, refined grains, soy, fried forms,
   culinary vs botanical types, fungi apart, cereals, sauces, no minimum amount).
3. Whether total 18:3 may stand in for ALA in plant foods.
4. COUNTING_RULES.md §8 decisions (food-group servings are not built; no targets are shown until decided).

## Rollback

Revert the merge commit: no migration, no stored data. The app shows "Not on this server yet" if it talks to a server
without the endpoint, so app and server can be rolled back independently. Rolling back only the server to #107 would leave
current apps showing plants without omega-3 totals (never wrong numbers).
