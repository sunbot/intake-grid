# Food-group and plant-diversity counting rules (draft for review)

Status: **proposal for a qualified reviewer. Not approved, not implemented.** Part of `docs/NUTRITIONAL_INTELLIGENCE.md`.
Branch: `feature/nutritional-intelligence-engine`.

## 0. What I could and could not verify

I tried to read the two sources these rules lean on. **Neither could be opened from this environment** (the hosts for the
PubMed Central article and for dietaryguidelines.gov are not reachable here). So:

- **American Gut plant counts.** A web search summary reports that McDonald et al. (2018, *mSystems*, "American Gut: an Open
  Platform for Citizen Science Microbiome Research", open access) found people who ate more than 30 types of plants a week had a more diverse
  gut microbiome than people who ate 10 or fewer, as an **association**, with small groups (the summary gives 41 and 44 people).
  I did **not** read how the paper counted "plants" (whether herbs, spices, grains, varieties or juices counted). Every counting rule below that
  borrows from it is my own design, not the paper's. The reviewer should read the paper's method before approving rule 2.
- **Dietary Guidelines for Americans.** A search summary reports five vegetable subgroups (dark green; red and orange; beans, peas and
  lentils; starchy; other) and "at least half of grains whole". It also suggests a **2025–2030 edition exists and may be current** (not checked: the
  food-group definitions may differ from the 2020–2025 edition). The listing of which foods belong in each subgroup is in the guideline appendix, which I have **not read**.
- **From the data (verified).** USDA categories in the imported files, and the FNDDS ingredient lists (section 5), I counted from the actual files.

Nothing here is a health claim. Every statement about health is deferred to the reviewer and the evidence phase.

## 1. Principles

1. **Counts, not scores.** Show "plant types this week: 18" and the foods behind it. No pass/fail line, no colour, no "you should" until a reviewer approves wording. A target such as 30 may be offered as an **optional personal goal**, never as a requirement.
2. **Unknown is not "no".** A food the system cannot classify is *unclassified*, not "not a plant". Totals say "at least N" when anything is unclassified, using the same partial-result idea as the marker model.
3. **Deterministic and explainable.** Every counted plant shows which logged foods put it there. No AI decides membership at run time. Classification is reviewed reference data, versioned like the marker data.
4. **Eaten, not planned.** Only diary entries count; plan entries never do.
5. **No double-counting.** A plant counts once per window however many times or in however many foods it appears.

## 2. Plant diversity: the counting rules

**Unit of count: a distinct plant food ("plant type") from a fixed, reviewed list.** Each has an id, a canonical name, and one
category: fruit, vegetable, legume, nut, seed, whole grain, herb, spice, or other.

| # | Rule | Recommendation | Alternatives and risk |
|---|---|---|---|
| 2.1 | **Level of a plant type** | Culinary level: broccoli, cauliflower and cabbage are three types; Granny Smith and Fuji apples are one type ("apple"). | Botanical species would merge broccoli, cauliflower, cabbage and kale (one species) and split little else; it is more rigorous but reads wrongly to users. *Reviewer decision.* |
| 2.2 | **Whole-food forms count** | Fresh, frozen, canned, dried, cooked, juiced-with-pulp forms of a plant count as that plant. | Counting juices/purées loosely inflates the count; excluding them undercounts smoothies. Proposal: a smoothie counts through its ingredients, not as a "juice". |
| 2.3 | **Refined or extracted products do not count** | White flour, refined sugar, oils, starches, isolates, and syrups do not count. Their plant is not counted from them. | Some argue refined grains should count as the plant; the usual wholegrain-versus-refined distinction suggests not. *Reviewer decision.* |
| 2.4 | **Grains** | Whole grains count (oats, brown rice, whole wheat, quinoa…). A refined grain product counts nothing. A product that is "whole grain" only in part: counts only if the matched food is classified whole grain. | Using ingredient order on labels is not possible here (no ingredient lists for branded foods). |
| 2.5 | **Herbs and spices** | Count, as their own category, when logged as a food or recipe ingredient with a weight. | They are tiny in mass; counting them is the main way trace ingredients inflate the number (rule 2.7). |
| 2.6 | **Mushrooms, seaweed, other non-plants** | Count in a separate row "Fungi and algae" and **not** in the plant total; show them beside it. | Many diversity lists include mushrooms. Whether to merge is *reviewer decision*; keeping them separate is the more truthful label. |
| 2.7 | **Trace ingredients** | One rule, one parameter: an ingredient counts only if it contributes at least *X* grams in the day's logged foods. Recommended default: **count at any logged weight above zero**, with the parameter exposed so the reviewer can change it. | A threshold (for example 5 g) cuts pinch-of-parsley inflation but is arbitrary and I have no source for a number. Counting everything is simple but inflates. *Reviewer decision; I will not pick a number without a source.* |
| 2.8 | **Drinks and sweeteners** | Coffee, tea, cocoa, wine and sweeteners do not count in the total. | Unknown how the reference study treated them. *Reviewer decision.* |
| 2.9 | **Window** | A rolling 7 days ending on the viewed day, and the calendar week as a second view. Days with nothing logged contribute nothing and are shown as such. | A calendar-only week makes Monday look poor. |
| 2.10 | **Incomplete logging** | Always labelled a minimum: "at least 18 plant types from what you logged." | Users who log partially get lower counts; the label says so. |
| 2.11 | **Mixed dishes and recipes** | Expand through ingredients (recipe graph, nested recipes) and count each plant once. A dish with no ingredient breakdown counts nothing and is listed as unclassified. | See section 5 for how USDA survey dishes can be expanded. |
| 2.12 | **Packaged and branded foods** | Counted only when matched to a plain plant food; otherwise unclassified. No guessing from the product name. | Under-counts packaged foods. Honest, and there is no ingredient list in our data. |
| 2.13 | **Repeats** | Same plant, any number of times, any number of foods, once. | |
| 2.14 | **Unmatched / user-entered foods** | Unclassified. | |

Worked examples under the recommended choices are in section 6; they become test fixtures.

## 3. Food-group servings: the rules

Groups to track (names follow the five-group structure the 2020–2025 Guidelines use, per the search summary; the reviewer confirms
the current edition): **vegetables** (dark green; red and orange; beans, peas and lentils; starchy; other), **fruits**, **grains**
(whole; refined), **protein foods** (meat, poultry, eggs, seafood, nuts and seeds, soy), **dairy** (milk, yogurt, cheese, fortified soy), **oils**.

| # | Rule | Recommendation |
|---|---|---|
| 3.1 | **Unit** | The Guidelines count in cup-equivalents and ounce-equivalents. I have **not read the reference amounts** and will not invent them. Until the reviewer supplies and approves the table, the app shows **"foods eaten from this group"** (a count of distinct foods and their grams), not servings. |
| 3.2 | **Beans, peas and lentils** | The same food may be counted as a vegetable subgroup or a protein food. The Guidelines' handling must be read and followed; until then show it once, as "beans, peas and lentils", in both groups' **lists** but add it to **one** count only (the reviewer chooses which). |
| 3.3 | **Each food has one group per component** | A mixed dish is expanded into its ingredients and each ingredient is assigned (a beef stew gives protein, starchy vegetable, other vegetable). A dish with no expansion is unclassified. |
| 3.4 | **Whole vs refined grain** | Follows rule 2.3 and 2.4. The "at least half whole grains" ratio is shown only as a descriptive ratio, with no verdict. |
| 3.5 | **Unknown amounts** | If an ingredient's gram weight is unknown, the food counts as present (a count) but contributes no amount, and the total is labelled a minimum. |
| 3.6 | **No targets yet** | Group targets depend on calorie level and age in the Guidelines. Not implemented until the reviewer approves the source table and the person's calorie level is chosen deliberately. |

## 4. Classification data (what has to exist)

- `PlantType`: id, canonical name, category, notes, source.
- `FoodClassification`: a food (FDC id, or a USDA category rule) mapped to zero or more `PlantType` and to food-group components; each row records who reviewed it, when, and the rule version.
- Versioned CSV files in the repository, validated in CI (unknown ids, duplicate rows, a food mapped to a plant type that is not on the list all fail the build), and loaded at startup. No runtime AI. No database migration for the first slice.

## 5. How much can be classified (verified from the imported USDA files, 2026-12-15)

Counted from the same files production downloads:

- **Single-food plant records are mostly in clear categories.** SR Legacy food categories include Vegetables and Vegetable Products (814 foods), Fruits and Fruit Juices (355), Legumes and Legume Products (290), Nut and Seed Products (137), Cereal Grains and Pasta (181), Spices and Herbs (63): **1,840 foods** that a reviewer can check row by row. That is feasible for a person to review.
- **Survey (FNDDS) dishes, about 40% of the foods, have ingredient lists.** 5,431 of the 5,432 survey foods list their ingredients (median 3 per dish, up to 20), each with a USDA SR code and gram weight. **14,079 of the 18,584 ingredient rows (76%) point to an SR Legacy food that the app already has.** So a mixed dish such as "chicken stir-fry" can be counted through its ingredients, not skipped. The importer does not read these ingredient files today; reading them is an additive import (not run here).
- **The remaining 24% of ingredient rows** (4,505 rows) point to other survey foods (4,214: counted through their own lists), Foundation foods (74), nutrients added as ingredients (208: not foods) or nothing linkable (9: unclassified). Updated 2026-12-15 when the mapping was built.
- **Branded products and restaurant items** have no ingredient lists in our data; they stay unclassified (rule 2.12).
- Not yet measured: how many of the 1,840 are single plants versus mixed or processed items (for example "Snacks, vegetable chips") that need a rule rather than a category.

Proposed classification method: a deterministic draft mapping generated from USDA category plus name rules, reviewed and corrected by a person row by row, committed as data. I have not produced the draft.

## 6. Worked examples (become test fixtures; expected counts under the recommended rules)

| Logged in a day | Plant types counted | Why |
|---|---|---|
| Rolled oats, blueberries, ground flaxseed, milk | 3 (oat, blueberry, flax) | Milk is not a plant. |
| The same oatmeal logged on three days | 3 | Repeats count once (2.13). |
| Broccoli and cauliflower stir-fried | 2 | Culinary level (2.1). |
| White bread, white rice, sugar | 0 | Refined (2.3, 2.4). |
| Whole wheat bread | 1 (wheat, whole grain) | 2.4. |
| Mixed berry smoothie (blueberry, strawberry, banana, spinach) | 4 | Counted through ingredients (2.2, 2.11). |
| Chicken stew from a survey dish with carrot, potato, onion | 3 | Through the dish's ingredient list (section 5). |
| Salad with parsley (2 g) | parsley counts | Default: any logged weight above zero (2.7). With a 5 g threshold it would not. |
| A branded granola bar | 0, listed unclassified | 2.12. |
| Sautéed mushrooms | 0 plants; 1 in "Fungi and algae" | 2.6. |
| Planned (not eaten) lentil soup | 0 | 1.4. |
| A user-entered "mystery salad" | 0, unclassified | 2.14. |

## 7. Wording limits

- Never call the count a health score, or say it improves health or the microbiome. At most: "Some research associates a wider variety of plant foods with a more diverse gut microbiome" once a reviewer approves the sentence and a primary source has been read.
- "30 plants a week" appears only as an optional goal the user can set, labelled as a popular guideline from observational research, not a requirement.
- No wording about missed groups implying deficiency (the roadmap already forbids this for Fill the Gaps).

## 8. Decisions the reviewer needs to make

1. Level of a plant type: culinary or botanical (2.1).
2. Whether refined grains and extracted products count (2.3).
3. Whether to count mushrooms and seaweed, and where (2.6).
4. The trace-ingredient rule and its number, with a source (2.7).
5. Drinks and sweeteners (2.8).
6. Which food-group edition and reference-amount table to follow, and where beans, peas and lentils are counted (3.1, 3.2).
7. Whether any target is shown, and the exact wording (section 7).
8. Who reviews the 1,840-row draft classification, and how disputes are settled.

## 9. What I recommend building next (after your answers)

Update 2026-12-15: items 2 and 3 are built (draft, see `MAPPING_REVIEW.md` and `RELEASE_GATE.md`); item 1 still needs a reader with access.

1. Read the American Gut method and the Guidelines appendix once a reader with access can paste or fetch them, and record the exact counting rules they use.
2. A draft `PlantType` list and food-to-plant mapping for the 1,840 single-food records, as a CSV for the reviewer.
3. An engine function that takes classified diary lines and returns the plant count, the unclassified list and the explanation per plant, with the tests in section 6.
