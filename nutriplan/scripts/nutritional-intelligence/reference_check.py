#!/usr/bin/env python3
"""Independent check of the nutritional intelligence week calculation.

Computes the expected result for a fixed sample week WITHOUT the app's code or the generator's output tables, except the
plant mapping itself (food_plants.csv), which is the reviewed policy rather than a calculation:

  * marker amounts straight from USDA's raw food_nutrient.csv files (not markers.csv);
  * value states classified here from USDA's own derivation DESCRIPTIONS by keyword (the generator uses a code table), so a
    disagreement between the two methods shows up as a failed comparison;
  * survey dish ingredients straight from USDA's raw input_food.csv (not dish_ingredients.csv), linked to foods here;
  * recipe portions (nested, fractional servings), the 7-day window (day 6 in, day 7 and future days out), empty recipes,
    unresolved lines followed by valid ones, all calculated here by hand-written arithmetic.

Two weeks: a mixed one (every kind of gap, positive estimated and imputed values) and one where every marker is complete.
It writes a JSON fixture that backend test IntelligenceReferenceCheckTests replays through the C# service and compares:
plant grams per type (before anything is summed into totals), marker amounts and states, coverage and every list.

Not covered: the plant mapping decisions (policy, see MAPPING_REVIEW.md); recipe matching; the HTTP layer.

Usage:
  python3 -I reference_check.py <foundation dir> <sr legacy dir> <survey dir> <reference dir> <out.json>
"""
import csv, glob, json, os, sys
from decimal import Decimal, ROUND_HALF_UP, getcontext

getcontext().prec = 34

# ---- the sample week (window ends on END; daysBeforeEnd 0..6 is inside) ----------------------------------------------
END = "2026-12-15"
SINGLE = {  # fdc id -> (dataset, display name); categories are read from the raw USDA files
    "175167": ("SR Legacy", "Salmon, Atlantic, farmed, cooked"),
    "169705": ("SR Legacy", "Oats"),
    "168462": ("SR Legacy", "Spinach, raw"),
    "170187": ("SR Legacy", "Walnuts, english"),
    "169998": ("SR Legacy", "Sweet corn, raw"),
    "170285": ("SR Legacy", "Barley, pearled, cooked"),
    "168421": ("SR Legacy", "Kale, raw"),
    "167565": ("SR Legacy", "Butterfinger bar"),               # EPA: assumed zero
    "167540": ("SR Legacy", "Fruit leather pieces"),           # EPA: imputed zero
    "167694": ("SR Legacy", "Turkey and pork sausage"),        # DHA 0.021 g, no derivation stated
    "167527": ("SR Legacy", "Pound cake bread"),               # EPA 0.002 g/100 g: 10 g gives 0.2 mg
    "171711": ("SR Legacy", "Blueberries, raw"),
    "170000": ("SR Legacy", "Onions, raw"),
    "172421": ("SR Legacy", "Lentils, cooked"),
    "167814": ("SR Legacy", "Pork leg, raw"),                  # ALA/DHA estimated (PAK), positive
    "167823": ("SR Legacy", "Pork loin, braised"),             # ALA/DHA imputed (PIK), positive
}
SURVEY = {"2708384": "Oatmeal made with milk, fat added", "2706749": "Beef salad"}
RECIPES = {
    "compote": {"name": "Compote", "servings": 3, "lines": [{"food": "171711", "grams": 300}, {"food": "170187", "grams": 30}]},
    "parfait": {"name": "Parfait", "servings": 1, "lines": [{"recipe": "compote", "servings": 0.5}, {"ignored": "water"}]},
    "stew": {"name": "Stew", "servings": 4, "lines": [{"unmatched": "mystery spice"}, {"food": "170000", "grams": 200},
                                                       {"food": "172421", "grams": 400}]},
    "empty": {"name": "Empty soup", "servings": 2, "lines": []},
}
DIARY = [  # (daysBeforeEnd, kind, id, grams for foods / servings for recipes)
    (0, "food", "175167", "85"), (0, "food", "169705", "40"),
    (1, "food", "168462", "60"), (1, "food", "170187", "28"),
    (1, "food", "167814", "100"),       # positive estimated values
    (2, "food", "169998", "100"), (2, "food", "170285", "150"), (2, "food", "167823", "100"),   # positive imputed values
    (3, "food", "168421", None), (3, "survey", "2708384", "250"),
    (4, "survey", "2706749", "200"), (4, "food", "167565", "100"),
    (5, "food", "167540", "100"), (5, "food", "167694", "50"), (5, "food", "167527", "10"),
    (6, "recipe", "parfait", "1.5"), (6, "recipe", "stew", "1"), (6, "recipe", "empty", "1"),
    (7, "food", "171711", "100"),       # day 7: outside the window
    (-1, "food", "168462", "500"),      # tomorrow: outside the window
]
# A second week where every marker is complete: all food weighed, every value measured or estimated (some estimates positive).
COMPLETE_DIARY = [(0, "food", "175167", "85"), (3, "food", "167814", "100")]
WEEKS = [("mixed", DIARY), ("complete", COMPLETE_DIARY)]
MARKERS = {"epa": ("1278", "mg"), "dha": ("1272", "mg"), "ala": ("1404", "g")}
NON_PLANT = {"Beef Products", "Pork Products", "Poultry Products", "Lamb, Veal, and Game Products", "Finfish and Shellfish Products",
             "Dairy and Egg Products", "Sausages and Luncheon Meats", "Fats and Oils", "Beverages", "Alcoholic Beverages"}

def state_from_description(code, desc, amount):
    """Value state from USDA's description text, deliberately not from a code list."""
    if not code: return "Unspecified"
    d = desc.lower()
    if d.startswith("assumed zero"): return "AssumedZero"
    uncertain = ("unknown if analytical or calculated", "based on other nutrient/s; value used directly",
                 "when at least one code is not")
    if any(u in d for u in uncertain): return "Unspecified"
    borrowed = ("based on another form", "calculated from different food", "imputed", "taken from another source",
                "other procedure used from imputing", "based on another form of the same food")
    if any(b in d for b in borrowed): return "Imputed"
    direct = d in ("analytical",) or d.startswith("analytical data; from the literature") \
        or d.startswith("manufacturer supplied(industry or trade association), analytical data")
    # Aggregates of sources 1/12/13 fall through to Estimated: source 1 allows "derived from analytical" (review of #108).
    if direct: return "MeasuredZero" if amount == 0 else "Measured"
    return "Estimated"   # regression, summing, formulation, recipes, labels, standards: USDA calculations

def folder(p):
    if os.path.exists(os.path.join(p, "food.csv")): return p
    found = sorted(d for d in glob.glob(os.path.join(p, "*", "")) if os.path.exists(os.path.join(d, "food.csv")))
    if len(found) != 1:
        sys.exit(f"{p}: expected a USDA release folder (with food.csv) or exactly one such subfolder, found {len(found)}")
    return found[0]

def rows(p, name): return csv.DictReader(open(os.path.join(p, name), encoding="utf-8"))

def q6(v):
    r = v.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)
    return v if (r == 0 and v != 0) else r

def share6(v):
    r = v.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)
    return v if (r == 0 and v != 0) or (r == 1 and v != 1) else r

def dec(v): return Decimal(str(v))

def main(fnd, sr, srv, ref, out):
    fnd, sr, srv = folder(fnd), folder(sr), folder(srv)

    # USDA's categories and survey/foundation links, read from the raw files.
    category = {}
    for p in (fnd, sr):
        cats = {r["id"]: r["description"] for r in rows(p, "food_category.csv")}
        for r in rows(p, "food.csv"): category[r["fdc_id"]] = cats.get(r["food_category_id"], "")
    ndb = {r["NDB_number"]: r["fdc_id"] for r in rows(sr, "sr_legacy_food.csv")}
    fnd_ndb = {r["NDB_number"]: r["fdc_id"] for r in rows(fnd, "foundation_food.csv") if r["NDB_number"]}
    survey_ids = {r["fdc_id"] for r in rows(srv, "food.csv") if r["data_type"] == "survey_fndds_food"}
    survey_code = {r["food_code"]: r["fdc_id"] for r in rows(srv, "survey_fndds_food.csv") if r["fdc_id"] in survey_ids}
    dish_rows = {}
    for r in rows(srv, "input_food.csv"):
        if r["fdc_id"] in survey_ids: dish_rows.setdefault(r["fdc_id"], []).append(r)

    plants = {r["fdc_id"]: r for r in csv.DictReader(open(os.path.join(ref, "food_plants.csv"), encoding="utf-8"))}
    plant_cat = {r["id"]: r["category"] for r in csv.DictReader(open(os.path.join(ref, "plant_types.csv"), encoding="utf-8"))}

    # Raw marker values for every single food used anywhere.
    wanted = set(SINGLE)
    descs = {r["id"]: (r["code"], r["description"]) for r in rows(sr, "food_nutrient_derivation.csv")}  # only SR ships it
    raw = {}
    for p in (fnd, sr):
        for r in rows(p, "food_nutrient.csv"):
            if r["fdc_id"] in wanted and r["amount"] != "":
                did = r["derivation_id"]
                if did and did not in descs:
                    sys.exit(f"FDC {r['fdc_id']} nutrient {r['nutrient_id']}: derivation_id {did!r} is not in food_nutrient_derivation.csv")
                code, desc = descs[did] if did else ("", "")
                raw[(r["fdc_id"], r["nutrient_id"])] = (dec(r["amount"]), code, desc)

    def compute(diary):
        days = {}            # day -> list of (entry name, classified?, [(plant, grams or None)])
        leaves = []          # (name, fdc or None, kind, grams or None) for markers
        not_weighed = set()

        def single(fdc, cat, grams):
            """(classified, plant or None) for one single food."""
            r = plants.get(fdc)
            if r is None: return (cat in NON_PLANT), None
            if r["decision"] in ("count", "fungus_algae"): return True, (r["plant_type"], grams)
            return r["decision"] == "not_counted", None

        def dish(fdc, grams, hits, depth=0):
            """Adds hits; returns (usable, partly). Every ingredient is evaluated before the flags are combined."""
            items = dish_rows.get(fdc, [])
            total = sum(dec(i["gram_weight"]) for i in items)
            if depth >= 10 or not items or total <= 0: return False, False
            partly_flags = []
            for i in sorted(items, key=lambda i: int(i["seq_num"])):
                share = dec(i["gram_weight"]) * grams / total if grams is not None else None
                code = i["sr_code"]
                fdc_i = ndb.get(code) or fnd_ndb.get(code)
                if fdc_i:
                    ok, hit = single(fdc_i, category.get(fdc_i, ""), share)
                    if hit: hits.append(hit)
                    partly_flags.append(not ok)
                elif code in survey_code:
                    ok, sub_partly = dish(survey_code[code], share, hits, depth + 1)
                    partly_flags.append((not ok) or sub_partly)
                else:
                    additive = i["sr_description"].endswith(" as ingredient") or i["sr_description"].endswith("composite in cereals")
                    partly_flags.append(not additive)
            return True, any(partly_flags)

        def expand(rid, path, fraction, lines_out):
            recipe = RECIPES[rid]
            before, counted = len(lines_out), False
            for line in recipe["lines"]:
                if "ignored" in line: continue
                counted = True
                if "unmatched" in line: lines_out.append((f"{path}: {line['unmatched']}", None, None)); continue
                if "recipe" in line:
                    sub = RECIPES[line["recipe"]]
                    f = fraction * dec(line["servings"]) / dec(sub["servings"]) if fraction is not None else None
                    expand(line["recipe"], f"{path}: {sub['name']}", f, lines_out); continue
                g = dec(line["grams"]) * fraction if fraction is not None else None
                lines_out.append((f"{path}: {SINGLE[line['food']][1]}", line["food"], g))
            if not counted or len(lines_out) == before: lines_out.append((f"{path} (no ingredients to count)", None, None))

        entries_in_window = [e for e in diary if 0 <= e[0] <= 6]
        for day, kind, ident, amount in entries_in_window:
            lines = days.setdefault(day, [])
            if kind == "food":
                name = SINGLE[ident][1]
                g = dec(amount) if amount is not None else None
                ok, hit = single(ident, category[ident], g)
                lines.append((name, ok, [hit] if hit else []))
                leaves.append((name, ident, g))
            elif kind == "survey":
                name, g = SURVEY[ident], dec(amount)
                hits = []
                ok, partly = dish(ident, g, hits)
                if not ok: lines.append((name, False, []))
                else:
                    lines.append((name, True, hits))
                    if partly: lines.append((f"{name} (some ingredients)", False, []))
                leaves.append((name, None, g))      # survey dishes carry no marker values: unknown
            else:
                recipe = RECIPES[ident]
                fraction = dec(amount) / dec(recipe["servings"])
                out_lines = []
                expand(ident, recipe["name"], fraction, out_lines)
                for name, fdc, g in out_lines:
                    if fdc is None: lines.append((name, False, []))
                    else:
                        ok, hit = single(fdc, category[fdc], g)
                        lines.append((name, ok, [hit] if hit else []))
                    leaves.append((name, fdc, g))

        # Plants (no minimum amount: rule 2.7 default)
        plant_grams, plant_unknown, plant_days, plant_from, unclassified = {}, {}, {}, {}, set()
        for day, lines in days.items():
            for name, ok, hits in lines:
                if not ok: unclassified.add(name); continue
                for p, g in hits:
                    plant_days.setdefault(p, set()).add(day)
                    plant_from.setdefault(p, set()).add(name)
                    plant_grams[p] = plant_grams.get(p, Decimal(0)) + (g if g is not None else 0)
                    plant_unknown[p] = plant_unknown.get(p, False) or g is None
        for name, fdc, g in leaves:
            if g is None: not_weighed.add(name)

        plant_list = sorted(p for p in plant_grams if plant_cat[p] not in ("fungus", "alga"))
        markers = {}
        for m, (nid, unit) in MARKERS.items():
            grams_by_state, amounts = {}, {"Measured": Decimal(0), "Estimated": Decimal(0), "Imputed": Decimal(0), "Unspecified": Decimal(0)}
            for name, fdc, g in leaves:
                if g is None: continue
                if fdc is None or (fdc, nid) not in raw: grams_by_state["Unknown"] = grams_by_state.get("Unknown", 0) + g; continue
                amount, code, desc = raw[(fdc, nid)]
                st = state_from_description(code, desc, amount)
                grams_by_state[st] = grams_by_state.get(st, 0) + g
                value = amount * g / 100 * (1000 if unit == "mg" else 1)    # USDA stores these fatty acids in g per 100 g
                key = "Measured" if st in ("Measured", "MeasuredZero") else st
                if key in amounts: amounts[key] += value
            total = sum(grams_by_state.values(), Decimal(0))
            reliable = sum(grams_by_state.get(s, 0) for s in ("Measured", "MeasuredZero", "Estimated"))
            if not entries_in_window: status = "nothingLogged"
            elif total == 0 or reliable == 0: status = "unknown"
            elif reliable < total or not_weighed: status = "partial"
            else: status = "complete"
            markers[m] = {
                "status": status,
                "measured": str(q6(amounts["Measured"])), "estimated": str(q6(amounts["Estimated"])),
                "imputed": str(q6(amounts["Imputed"])), "unspecified": str(q6(amounts["Unspecified"])),
                "lowerBound": str(q6(amounts["Measured"] + amounts["Estimated"])),
                "weighedGrams": str(q6(total)), "reliableGrams": str(q6(reliable)),
                "coverage": str(share6(reliable / total)) if total else None,
                "unknownShare": str(share6(grams_by_state.get("Unknown", Decimal(0)) / total)) if total else None,
            }

        return {
        "plants": [{"id": p, "grams": str(q6(plant_grams[p])), "someGramsUnknown": plant_unknown[p],
                    "days": len(plant_days[p])} for p in plant_list],
        "fungiAndAlgae": sorted(p for p in plant_grams if plant_cat[p] in ("fungus", "alga")),
        "plantCount": len(plant_list),
        "unclassified": sorted(unclassified, key=str.upper), "isMinimum": bool(unclassified),
        "notWeighed": sorted(not_weighed, key=str.upper), "daysLogged": len({e[0] for e in entries_in_window}),
        "markers": markers,
    }

    result = {
        "note": "Generated by scripts/nutritional-intelligence/reference_check.py from USDA raw files; do not edit by hand.",
        "end": END,
        "foods": {k: {"dataset": v[0], "name": v[1], "category": category[k]} for k, v in SINGLE.items()},
        "survey": {k: {"name": v, "category": category.get(k, "")} for k, v in SURVEY.items()},
        "recipes": RECIPES,
        "weeks": [{"name": n, "diary": [{"daysBeforeEnd": d, "kind": k, "id": i, "amount": a} for d, k, i, a in diary],
                   "expected": compute(diary)} for n, diary in WEEKS],
    }
    with open(out, "w", encoding="utf-8") as f: json.dump(result, f, indent=2); f.write("\n")
    print(json.dumps([w["expected"] for w in result["weeks"]], indent=2))

if __name__ == "__main__":
    if len(sys.argv) != 6: sys.exit(__doc__)
    main(*sys.argv[1:])
