# Marker coverage across the USDA foods the app imports (2026-12-15)

**What this measures.** For each candidate marker, how many foods in the three USDA files the app imports have a value.
Counted straight from the same files production downloads (`Dockerfile`, stage `usda`): Foundation 2026-04-30,
SR Legacy 2018-04, Survey (FNDDS) 2024-10-31. No database was read; the production database is not reachable from here.
Reproduce with `scripts/audit/marker_coverage.py` (read-only, no network).

**How to read it.** "No value" means USDA has no row for that marker on that food: **unknown, not zero**. "Zero labelled
assumed or copied" means the zero is not a measurement (USDA's derivation says "assumed zero" or "based on another form of the
food"). SR Legacy ships derivation codes; the Foundation download I used does not, so its zeros cannot be classified.

**Limits of this measurement.**
- It counts foods, not what people eat. A marker present on 25% of foods may still cover most of someone's diary, or very little.
- The app imported 378 Foundation foods in production while the file has 469 `foundation_food` rows (the importer skips some); counts here are for all 469.
- Branded (label) products come from USDA's live search and carry label nutrients only, so they have none of these markers; they are not in the tables.
- Amount semantics (per 100 g, units g/mg/µg) were not re-verified per record in this pass.


### Foundation: 469 foods

| Marker | Value > 0 | of which copied from a similar food | Zero (measured or unlabelled) | Zero labelled assumed or copied | **No value (unknown)** | Share with a usable value > 0 |
|---|---:|---:|---:|---:|---:|---:|
| EPA (20:5 n-3) | 60 | 0 | 30 | 0 | 379 | 12.8% |
| DHA (22:6 n-3) | 43 | 0 | 47 | 0 | 379 | 9.2% |
| ALA (18:3 n-3) | 87 | 0 | 3 | 0 | 379 | 18.6% |
| Lycopene | 13 | 0 | 42 | 0 | 414 | 2.8% |
| Lutein + zeaxanthin | 43 | 0 | 0 | 0 | 426 | 9.2% |
| Beta-carotene | 55 | 0 | 4 | 0 | 410 | 11.7% |
| Beta-glucan | 17 | 0 | 6 | 0 | 446 | 3.6% |
| Soluble fiber (any) | 17 | 0 | 2 | 0 | 450 | 3.6% |
| Insoluble fiber (any) | 19 | 0 | 0 | 0 | 450 | 4.1% |
| Total flavonoids / any flavonoid class | 0 | 0 | 0 | 0 | 469 | 0.0% |
| Anthocyanidins (any) | 0 | 0 | 0 | 0 | 469 | 0.0% |
| Catechins (total or EGCG) | 0 | 0 | 0 | 0 | 469 | 0.0% |
| Quercetin | 0 | 0 | 0 | 0 | 469 | 0.0% |
| Isoflavones | 7 | 0 | 0 | 0 | 462 | 1.5% |
| Ellagic acid | 0 | 0 | 0 | 0 | 469 | 0.0% |
| Total polyphenols | 0 | 0 | 0 | 0 | 469 | 0.0% |
| Ergothioneine | 11 | 0 | 0 | 0 | 458 | 2.3% |

### SR Legacy: 7793 foods

| Marker | Value > 0 | of which copied from a similar food | Zero (measured or unlabelled) | Zero labelled assumed or copied | **No value (unknown)** | Share with a usable value > 0 |
|---|---:|---:|---:|---:|---:|---:|
| EPA (20:5 n-3) | 1699 | 62 | 3250 | 851 | 1993 | 21.8% |
| DHA (22:6 n-3) | 1638 | 82 | 3293 | 841 | 2021 | 21.0% |
| ALA (18:3 n-3) | 1922 | 65 | 42 | 3 | 5826 | 24.7% |
| Lycopene | 373 | 53 | 1579 | 3362 | 2479 | 4.8% |
| Lutein + zeaxanthin | 2067 | 563 | 404 | 2823 | 2499 | 26.5% |
| Beta-carotene | 2313 | 761 | 594 | 2533 | 2353 | 29.7% |
| Beta-glucan | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Soluble fiber (any) | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Insoluble fiber (any) | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Total flavonoids / any flavonoid class | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Anthocyanidins (any) | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Catechins (total or EGCG) | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Quercetin | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Isoflavones | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Ellagic acid | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Total polyphenols | 0 | 0 | 0 | 0 | 7793 | 0.0% |
| Ergothioneine | 0 | 0 | 0 | 0 | 7793 | 0.0% |

### Survey (FNDDS): 5432 foods

| Marker | Value > 0 | of which copied from a similar food | Zero (measured or unlabelled) | Zero labelled assumed or copied | **No value (unknown)** | Share with a usable value > 0 |
|---|---:|---:|---:|---:|---:|---:|
| EPA (20:5 n-3) | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| DHA (22:6 n-3) | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| ALA (18:3 n-3) | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Lycopene | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Lutein + zeaxanthin | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Beta-carotene | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Beta-glucan | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Soluble fiber (any) | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Insoluble fiber (any) | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Total flavonoids / any flavonoid class | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Anthocyanidins (any) | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Catechins (total or EGCG) | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Quercetin | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Isoflavones | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Ellagic acid | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Total polyphenols | 0 | 0 | 0 | 0 | 5432 | 0.0% |
| Ergothioneine | 0 | 0 | 0 | 0 | 5432 | 0.0% |

## What the numbers say

1. **Survey (FNDDS) foods carry none of these markers.** 5,432 of the 13,694 foods (about 40%) are the everyday and mixed dishes people most often log ("chicken salad", "oatmeal with milk"), and every marker is unknown for all of them. Any marker total for a normal diary will therefore be a partial estimate, often a very partial one. Coverage must be shown beside every figure. The same goes for restaurant items and branded products.
2. **EPA, DHA and ALA are usable where they exist.** In SR Legacy, EPA and DHA have a value for about 74% of foods (5,800 of 7,793), and about 22% of foods have more than zero. In Foundation about 19% have a value. ALA has a value for about 25% of SR foods. These are the strongest candidates for gram or milligram tracking, with the caveat in point 1. About 850 SR zeros are "assumed" or copied and must not be shown as measured zeros.
3. **Lycopene, lutein + zeaxanthin and beta-carotene** are present on roughly 5%, 27% and 30% of SR foods, and 3%, 9% and 12% of Foundation foods. Most SR zeros for lycopene (3,362 of about 5,300) are assumed or copied. Usable for the foods that have them; not for totals.
4. **Beta-glucan and soluble fibre exist only in Foundation (23 and 19 foods).** Beta-glucan has a value for 23 foods: rolled and steel-cut oats, barley, rye and a few other flours and grains, and the mushrooms. Soluble fibre is on 19. Neither is in SR Legacy or Survey, so a "beta-glucan total" would be blind to almost every food in the app. Oat- and barley-based serving counts are the realistic form; mg or g totals are not.
5. **Flavonoids, anthocyanins, catechins/EGCG, quercetin, ellagic acid and total polyphenols: no values at all** in any of the three files, although the nutrient list defines them. Isoflavones appear on 7 Foundation foods only. This confirms the earlier probe. They cannot be tracked in milligrams from these files.
6. **Ergothioneine** has values for 11 Foundation foods, all mushrooms. Education plus a "mushroom" food-category counter is the only honest option.
7. **Glucosinolates, sulforaphane, curcumin, fermented-food status, cruciferous vegetables and plant diversity are not in the nutrient tables.** They need a curated classification (food groups), not composition data.

## Provisional classification (for owner and reviewer to challenge; not approved)

| Marker | Provisional use | Why |
|---|---|---|
| EPA, DHA, ALA | Candidate for quantitative tracking, shown as partial with coverage | Real measurements for a quarter to three quarters of foods in two datasets; none for Survey dishes |
| Lutein + zeaxanthin, lycopene, beta-carotene | Per-food information, not totals | Coverage 3% to 30%, many copied or assumed values |
| Beta-glucan, soluble fibre | Serving-based (oat, barley, rye), not totals | Foundation only |
| Anthocyanins, flavonoids, EGCG, quercetin, ellagic acid | Food-category counters (for example berries) or deferred | No data in the imported files |
| Ergothioneine | Education only, mushrooms | 11 foods |
| Glucosinolates, sulforaphane, curcumin | Education only or deferred | No composition data |
| Plant diversity, food-group servings, cruciferous vegetables, fermented foods | Serving-based from a curated classification | Not nutrients |

## What this changes in the proposal

- The first release should lead with **food-group servings and plant diversity**, which do not depend on missing composition data, and add **EPA, DHA and ALA** as the one set of quantitative markers.
- The importer change (new nutrient ids 1278, 1272, 1404 and, for per-food information, 1122, 1123, 1107) is a small, additive re-import. It is a production data change, so the dry run and exact commands come first and the owner runs it.
- A reference-data approach that reads from the USDA files directly (not through the diary snapshots) is confirmed as necessary.
- Whether any flavonoid dataset can be added is a licensing question for the owner and reviewer, not an engineering task.
