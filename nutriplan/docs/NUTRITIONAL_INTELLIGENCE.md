# Nutritional Intelligence — assessment, proposal and log

**Current status:** the plant variety and omega-3 draft-2 implementation was merged in PRs #107/#108 on 2026-12-16, as recorded in [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) and [PRODUCT_ROADMAP.md](PRODUCT_ROADMAP.md). This is not scientific or commercial release clearance. Check the implementation log (section 8), current source and [release gate](nutritional-intelligence/RELEASE_GATE.md) before relying on older proposals.

Sections 1–7 below preserve the original assessment and proposed architecture for the `feature/nutritional-intelligence-engine` branch; their status statements are historical. The scientific release gate remains an owner checkpoint.

This document separates three kinds of statement. **Verified** means I read the code or called the real API in this session.
**Proposed** is a design choice for the owner to accept or change. **Unknown** means it needs research or an expert.

## 1. What the repository already has (verified by reading code)

| Area | What exists | Consequence for this work |
|---|---|---|
| Nutrient model | `NutrientProfile`: an immutable map of USDA nutrient id → amount per 100 g or total. A missing key means unknown; `Add` sums the known values, so totals are lower bounds (`Domain/Nutrients/NutrientProfile.cs`). | Good foundation for "unknown is not zero", but it carries **no per-value provenance** (source, method, quality) and no "measured zero vs assumed zero vs below detection" state. The marker engine needs its own richer value type. |
| Tracked nutrients | 36 nutrients in `NutrientCatalog` (energy, macros, fats, 13 minerals, 13 vitamins, water, alcohol), with FDA Daily Value defaults. The USDA importer keeps **only** these ids (`UsdaImporter` filters on `NutrientCatalog.TrackedIds`). | None of the candidate markers (EPA, DHA, ALA, lycopene, lutein, beta-glucan, soluble fibre) is stored today. Adding them means changing the importer **and re-importing**, which is a production data change needing owner approval. |
| Diary and plan snapshots | `ItemSnapshot` stores name, quantity, unit, grams and a `NutrientProfile` of the tracked nutrients at log time, plus the `FoodId` (`Domain/Diary/MealItems.cs`). | Marker values cannot be read from old snapshots. They have to be computed from `FoodId` + grams against a **versioned reference dataset**, and each result must record which dataset version it used (see 4.4). |
| Recipes | Nested recipes, finished weight/volume measures, per-serving nutrition (`docs/RECIPES.md`). | The recipe aggregation rules the prompt asks for (yield, consumed fraction, nesting) already exist for nutrients. The marker engine should reuse the recipe graph and the consumed-grams logic, not duplicate it. |
| Food and category data | `Food.Category` holds the USDA category (food_category / WWEIA / branded category) as free text. | Food-group classification and plant diversity need a **curated, reviewed mapping**, not guessing from free text (see 4.3). |
| Data-quality flags | `DataQuality`, `Food.Source`, per-day `missingFrom` counts shown as "≥" minimums in the heatmap. | The "partial estimate" convention is already in the product; the engine should follow it. |
| Fill the Gaps | Deterministic engine (`GapRecommender`, `GapFillPolicy`, `docs/FILL_THE_GAPS.md`) driven by calories, macros and chosen nutrients; hard constraints; real portions only. | Marker and food-group goals can plug in as additional, clearly optional inputs. Do not build a second recommender. |
| Food Quality / Daily Balance | **Not built.** Both exist only as unchecked items in `PRODUCT_ROADMAP.md` Phase 8 ("Nutrition Intelligence"). The roadmap already requires a transparent method, no LLM in scores, versioned algorithms, unknown ≠ zero, and an evaluation of Nutri-Score / NRF9.3 / HSR / HEI before choosing weights. | The prompt says "review Food Quality, Daily Balance" as if they exist. They do not, so there is nothing to extend yet. The decision in Phase 9 (extend vs add a score) is open, and I recommend **no composite score at all** for now (section 6). |
| Insights | `InsightsService`: weekly heatmap of % of target per nutrient, with the lower-bound handling above. | The weekly view is where food-group and diversity indicators would sit. |
| Tests and CI | xUnit (Domain 299, Application 461, Infrastructure, Postgres API tests), app unit tests, browser tests, one shared gate (`scripts/gate.sh`), CI on pull requests. | The engine can be a pure Domain library with its own test project, run by the existing gate. |
| AI | Interpreter and recipe drafting only; no model supplies numbers (invariant 1 in `CLAUDE.md`). | Matches the prompt's Phase 10 rule. Explanations can be generated later from engine output; nothing here needs a model to compute. |

## 2. What the real USDA data contains (verified by calling FoodData Central)

I ran `docs/audit/fdc-marker-availability-probe.py` against ten representative foods (Foundation and SR Legacy records, via the
public API). It is read-only and repeatable. What it returned, for the candidate markers:

| Marker | USDA nutrient id | What I saw |
|---|---|---|
| EPA, DHA, ALA | 1278, 1272, 1404 | Reported in grams. Salmon (SR Legacy): EPA 0.862, DHA 1.104, ALA 0.148 g per 100 g, derivation "Analytical". Ground flaxseed (Foundation): ALA 19.42 g. Plant foods show 0, and the derivation says whether that zero is measured or **assumed**. |
| Lycopene, lutein + zeaxanthin | 1122, 1123 | Present in many foods, in µg. Tomato: lycopene 2573 µg. Kale: lutein + zeaxanthin 6261 µg. |
| Beta-glucan | 2058 | Present for rolled oats (Foundation): 7.52 g per 100 g, "Analytical". Not checked for other foods. |
| Soluble / insoluble fibre | 1082, 1084 | Present for broccoli (Foundation); I did not find them on the SR Legacy records I checked. Foundation coverage is small. |
| **Anthocyanins and other flavonoids** | n/a | **Absent.** Raw blueberries had no anthocyanin or flavonoid values in either the Foundation or the SR Legacy record. USDA publishes these in a separate flavonoid database that is not part of the standard food search. Whether it can be obtained and licensed for this use is **unverified**. |
| Glucosinolates, sulforaphane, ergothioneine, ellagitannins, curcumin | n/a | Not reported in anything I fetched. |
| Fermented foods, plant diversity, cruciferous servings | n/a | Not nutrients. These are classifications of foods, so they need a curated mapping. |

Two things matter for correctness:

1. **A zero is not always a measurement.** The record's own derivation field includes "Assumed zero (Insignificant amount or not naturally occurring…)" and "Based on another form of the food…". The engine has to keep this and must not report an assumed zero as measured.
2. **The sample is ten foods.** It shows what is possible, not what share of the whole database has each marker. The coverage measurement across the imported foods is the first task of Phase 2.

## 3. Where I would challenge the prompt

- **Food Quality and Daily Balance do not exist** (see above). Phase 1 step 2 has no code to review.
- **"Anthocyanin mg" is not obtainable from the data we have.** The prompt's own advice (servings of anthocyanin-rich foods instead of false precision) is the right default. A mg figure needs the separate USDA flavonoid data or Phenol-Explorer, plus a licence check, plus a defensible answer for variety and ripeness variation.
- **"Two servings of anthocyanin-rich fruit" is itself a target I cannot cite.** I do not know of an established recommendation for it. It could still be a *descriptive* food-category counter ("berries today"), labelled as such, without a goal.
- **Per-marker "targets" are mostly not established.** Of the 17 candidates I expect only a few to have any recognised intake guidance (I believe fibre and ALA have national reference values, but I have **not** verified that; I will not state a number or a recommendation until I have read the primary source and recorded it. EPA+DHA guidance varies by body, and I will not quote a figure from memory.
- **A plant-diversity target of 30 per week** is popular, and the prompt calls it optional. I would show a count with no pass/fail line until the counting rules are reviewed.
- **The independent-validation requirement cannot be met by me alone.** An AI reviewing its own output is explicitly not enough. I can build the engine, tests and an independent reference calculation (a separate spreadsheet or script, with values copied by hand from published tables). The **scientific review needs a registered dietitian or nutrition scientist**, and only the owner can arrange that.

## 4. Proposed architecture

### 4.1 Layers

```
Reference data (versioned files in the repo, source-attributed)
   ↓  loader + validator (rejects bad records; runs in CI)
Domain: Nutritional Intelligence engine (pure C#, no I/O, no DI, no AI)
   ↓  results with value state, coverage, provenance, warnings
Application service (loads the user's diary rows, calls the engine)
   ↓
API + app (Phase 8, only after approval)
```

The engine lives in `NutriPlan.Domain` (own folder `Intelligence/`) so it has no dependencies, which makes it independently testable. A new test project is not needed; a dedicated test folder and a "reference calculations" fixture file are.

### 4.2 Value model (the core of "unknown is not zero")

Each composition record is one marker value for one food, and says what kind of value it is:

`Measured` · `MeasuredZero` · `BelowDetection` (with the limit if known) · `Estimated` (with method) · `AssumedZero` · `Imputed` (from a similar food) · `Unknown` (no record).

**Implemented 2026-12-15** in `Domain/Intelligence/MarkerValue.cs` and `MarkerTotal.cs`, with 21 tests in `NutriPlan.Domain.Tests/Intelligence/MarkerValueTests.cs`. Decisions inside it: amounts are exact `decimal`, so numerical tolerance is zero and results must equal the hand-computed values; `MeasuredZero` is the only zero that counts as known; `AssumedZero` and `Imputed` never enter the lower bound or the coverage; an `Estimated` value must state its method; every value needs a source and dataset version; a detection limit gives an upper bound only when the source states it; a total is in one chosen unit and converts g/mg/µg exactly. Not yet built: recipe aggregation and yields, food-group classification, daily and weekly roll-ups, duplicate-entry handling, targets, and any reference-data loader.

Totals are computed as **known subtotal + coverage**, never as a single number:

- `KnownAmount`: the sum of Measured/Estimated contributions.
- `Coverage`: the share of consumed grams (or of ingredient mass, for recipes) whose value is known.
- `Confidence` and `Warnings`: a structured list ("3 of 8 ingredients have no lycopene value", "assumed zero for kale"). The UI shows a total with coverage below 1 as a partial estimate ("at least …").
- `AssumedZero` and `Imputed` count as **lower-confidence known**, never as `MeasuredZero`, and are reported separately.

Contribution formula as in the prompt: `amount = concentration_per_100g × edible_grams / 100`, using decimal arithmetic for money-like exactness where useful, with the unit stored and converted explicitly (g, mg, µg).

### 4.3 Classifications (serving-based tracking)

Food groups, plant-diversity membership and fermented-food membership are **curated data**, not code and not model output: a versioned table mapping a food (by FDC id, or by category plus reviewed rules) to group, plant type (fruit, vegetable, legume, nut, seed, whole grain, herb, spice), and a counted serving definition. Every row has a source note. Counting rules (varieties, mixed recipes, trace ingredients, herbs and spices) are written down in a short spec and approved before implementation.

### 4.4 Versioning and history

Reference data carries a dataset version and review date. Every engine result records the dataset versions it used, so a historical day can be recomputed with its original version or the current one, and the UI can say which. Diary snapshots are not modified.

### 4.5 Storage and cost

Reference data ships as versioned, validated files loaded at startup and cached in memory. No network call and no AI call per food log. Personal data (the diary) stays separate from reference data. No database migration is needed for the first slice; a table is only added if the owner wants the reference data editable in production.

### 4.6 Candidate entities mapping

The prompt's entities map onto: `NutritionalMarker` (definition, unit, tracking method, evidence class), `FoodMarkerComposition` (the record in 4.2), `FoodGroupClassification` (4.3), `EvidenceReference` (citation, URL, publication date, retrieved date), `DietaryTarget` (only where a primary source defines one), `MarkerHealthAssociation` (text plus evidence class, education only), `CalculationResult`, `DataQualityAssessment`. `UserDietaryConstraint` is deferred with the Fill the Gaps work.

## 5. Plan

1. **Phase 2a, data audit (no owner input):** measure how many foods in the app's database have each marker, by value state and derivation, using the existing audit tooling pattern. Output: a coverage table. This decides which markers can be quantitative at all.
2. **Phase 2b, evidence research:** for each candidate, read the primary source (NIH ODS fact sheets, National Academies DRIs, FDA, AHA statements, systematic reviews). Record the definition, units, recommendation if any, evidence class (A to E) and the references actually read, in `docs/nutritional-intelligence/markers/`. Anything I cannot verify is recorded as unverified, and the marker is deferred.
3. **Phase 2c, data sources and licences:** USDA flavonoid database availability and terms, Phenol-Explorer terms, FDC terms for the extra nutrients. Written up; no data downloaded into the repo without the licence being read and accepted by the owner.
4. **Phase 3 to 5:** evidence classification, calculation specification, reference-data file format and loader.
5. **Phase 4 and 6:** the engine and the test pyramid (hand-verified reference calculations, property tests, integration tests on realistic meals, an independent script comparing results), with CI blocking on calculation failures and invalid reference records.
6. **Phase 7 release gate report, then STOP for owner approval.**

The first deliverable I can finish without any owner input is 2a and the value-state model with its tests, because they depend on nothing unverified.

## 6. Scoring (Phase 9), recommendation now

Do not build a composite "bioactive score". There is no defensible weighting for it today, and the prompt says so as well. Offer individual indicators and descriptive summaries (servings counted, markers with known amounts and their coverage, plant types this week). If a Food Quality or Daily Balance score is wanted later, it is a separate, evidence-based exercise starting from the roadmap's list of established profiling methods.

## 7. Decisions and help needed from the owner

1. **Scope of the first release.** My recommendation is the prompt's own "first-release priorities" minus anything that needs data we do not have: plant diversity and food-group servings first, then EPA/DHA, ALA, lycopene, lutein + zeaxanthin and beta-glucan if the coverage audit shows the numbers are usable. Anthocyanins and flavonoids as food-category counters only.
2. **A qualified reviewer.** Who will review the science (registered dietitian or nutrition scientist)? I cannot supply this.
3. **Re-import.** Adding marker nutrients to the production foods means a changed importer and a re-import (a production data change). I will not run it; I would prepare the dry run and the exact commands.
4. **Branch naming.** I used your name, `feature/nutritional-intelligence-engine`. Confirm this is a one-off exception to AGENTS.md.
5. **Coordination.** This is a large, long-lived branch. Codex should be told, and the In-flight table lists it.

## 8. Implementation log

- 2026-12-16: **Codex's review of #108 addressed** (changes requested: 1 blocker, 6 should-fix, 5 nits). Endpoint requires
  `schema=2` (426 otherwise) and the app shows no omega-3 total from a server without marker status; amounts returned exactly
  (a lower bound is never rounded up); positive portions that underflow keep their plants with unknown grams; unusable leaves
  flagged once (no per-leaf prefix search; cancellation in the leaf pass); every reference file must carry a digest; JA counted
  as Estimated; broken derivation links stop the build; rules version draft-2; fixture gained positive estimated/imputed values
  and a complete week; copied/unstated zeros are disclosed; API test for per-owner isolation, schema gate and bad dates.
- 2026-12-15: **PR #107 code review fixed** (13 findings, branch `fix/pr107-review`; expert nutrition review tabled by the owner).
  New value state `Unspecified` (USDA gave no derivation, or codes NR/MC/JO whose method isn't reliably known: kept, never
  counted); explicit derivation table for all 64 codes;
  `MarkerCompleteness` and the API's marker `status`/`reasons`/`unspecified`/`reliableGrams` and plant `grams`; empty recipes,
  fan-out (5,000 steps per entry, cancellable), unusable amounts (NaN, negative, > 1,000 kg, below decimal precision) handled
  and named; loader checks manifest row counts and SHA-256; plant categories settled (MAPPING_REVIEW.md); `reference_check.py`
  rewritten (see its coverage in MAPPING_REVIEW.md); app floors minimums, never shows 0% / 100% / 0 mg for a gap or a value, and
  refreshes after recipe edits. Phone check not done.
- 2026-12-15: **Built out to the Phase 7 gate** (owner's approval to complete the plan). Draft plant mapping
  (`scripts/nutritional-intelligence/build_reference.py`, summary for the reviewer in `nutritional-intelligence/MAPPING_REVIEW.md`),
  plant-diversity counter, week service and `GET /api/insights/intelligence`, embedded reference validated on load, app screen
  "Plant variety & omega-3" (draft label, minimum wording, no targets). An independent script (`reference_check.py`) recomputes a
  sample week from USDA's raw files and a backend test requires the service to match it. While building it, found and fixed that
  the first generator dropped 24% of survey ingredient rows (survey-coded and Foundation-coded ingredients), which would have
  made dishes look fully classified. Found that ALA is absent for 4,977 SR foods (only total 18:3 reported): left as unknown, a
  reviewer decision. Release gate report: `nutritional-intelligence/RELEASE_GATE.md`. **STOP: awaiting the owner's decision.**
  Not done: phone check, reviewer, food-group servings, any targets.
- 2026-12-15: Food-group and plant-diversity counting rules drafted for review (`docs/nutritional-intelligence/COUNTING_RULES.md`). Not approved. The two primary sources it leans on (the American Gut paper's plant-counting method and the Dietary Guidelines food-group appendix) could **not** be read from this environment, so the rules are my design and say so; 8 decisions are listed for the reviewer. Verified from the imported USDA files: 1,840 single-food plant records in clear categories, and 5,431 of 5,432 survey dishes have ingredient lists, 76% of whose rows map to SR Legacy foods the app has.
- 2026-12-15: Unknown-versus-zero value model built and tested (see 4.2). 21 tests: hand-computed references (120 mg/100 g gives 60, 90, 180 mg for 50, 75, 150 g; salmon EPA and DHA from the USDA values read on 2026-12-14), exact unit conversions, and seeded property tests (doubling, splitting, ordering, equivalent units, monotonic lower bound, unknown never becomes zero). One deliberate break (counting unknown mass as covered) made 3 tests fail, so they do catch that fault. Not done: independent reference script, a reviewer's check of the rules above, CI rule that blocks on invalid reference records (no reference data exists yet).
- 2026-12-15: Marker coverage measured across the USDA files the app imports (`docs/audit/marker_coverage_2026-12-15.md`, `scripts/audit/marker_coverage.py`). Headline: Survey dishes (about 40% of foods) carry none of the markers; EPA/DHA/ALA are the only set with real coverage; flavonoids, anthocyanins and EGCG have no values in any imported file. Not measured: production database contents, branded products, what people actually eat.
- 2026-12-14: Repository assessed. Branch created from master `dd713d8`. Probed USDA FoodData Central for ten foods. Wrote this document. Nothing implemented. Not verified: marker coverage across the app's own foods; every evidence statement in section 3 other than the nutrient-id and value findings of section 2.
