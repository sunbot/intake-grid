#!/usr/bin/env python3
"""Independent check of the nutritional intelligence week calculation.

Computes the expected result for a fixed sample diary WITHOUT the app's code:
  * omega-3 amounts straight from USDA's raw food_nutrient.csv files (not from the generated markers.csv), with the
    derivation codes classified again here, separately from build_reference.py;
  * plant counts from the reviewed artefacts (food_plants.csv, dish_ingredients.csv) applying COUNTING_RULES.md.
Writes a JSON fixture that backend test IntelligenceReferenceCheckTests compares against the C# service.

Usage:
  python3 -I reference_check.py <foundation dir> <sr legacy dir> <reference dir> <out.json>
"""
import csv, glob, json, os, sys
from decimal import Decimal, ROUND_HALF_UP

# The sample diary: (days before the window's last day, entry name, kind, fdc id, dataset, USDA category, grams or None).
DIARY = [
    (0, "Salmon, Atlantic, farmed, cooked", "single", "175167", "SR Legacy", "Finfish and Shellfish Products", "85"),
    (0, "Oats", "single", "169705", "SR Legacy", "Cereal Grains and Pasta", "40"),
    (1, "Spinach, raw", "single", "168462", "SR Legacy", "Vegetables and Vegetable Products", "60"),
    (1, "Walnuts, english", "single", "170187", "SR Legacy", "Nut and Seed Products", "28"),
    (2, "Sweet corn, raw", "single", "169998", "SR Legacy", "Vegetables and Vegetable Products", "100"),
    (2, "Barley, pearled, cooked", "single", "170285", "SR Legacy", "Cereal Grains and Pasta", "150"),
    (3, "Kale, raw", "single", "168421", "SR Legacy", "Vegetables and Vegetable Products", None),
    (3, "Oatmeal made with milk, fat added", "survey", "2708384", "Survey", "Cereals", "250"),
    (4, "Spinach, raw", "single", "168462", "SR Legacy", "Vegetables and Vegetable Products", "30"),
    (8, "Blueberries, raw (outside the window)", "single", "171711", "SR Legacy", "Fruits and Fruit Juices", "100"),
]
MARKERS = {"epa": ("1278", "mg"), "dha": ("1272", "mg"), "ala": ("1404", "g")}
NON_PLANT = {"Beef Products", "Pork Products", "Poultry Products", "Lamb, Veal, and Game Products", "Finfish and Shellfish Products",
             "Dairy and Egg Products", "Sausages and Luncheon Meats", "Fats and Oils", "Beverages", "Alcoholic Beverages",
             "Nutrient added as ingredient"}

# USDA derivation code -> value state, written out again here from the SR Legacy documentation.
MEASURED_CODES = {"A", "AI", "AR", "AS", "JA", "MA", "PAE", "PAK", "DA"}
IMPUTED_STARTS = ("BF", "BNA", "CA", "DI", "O", "PIE", "PIK", "T")

def value_state(code, amount):
    if code == "Z": return "AssumedZero"
    if code in MEASURED_CODES: return "MeasuredZero" if amount == 0 else "Measured"
    if code and any(code.startswith(p) for p in IMPUTED_STARTS): return "Imputed"
    return "Estimated"

def folder(p):
    return p if os.path.exists(os.path.join(p, "food.csv")) else glob.glob(os.path.join(p, "*", ""))[0]

def rows(p, name): return csv.DictReader(open(os.path.join(p, name), encoding="utf-8"))

def main(fnd, sr, ref, out):
    fnd, sr = folder(fnd), folder(sr)
    wanted = {e[3] for e in DIARY if e[2] == "single"}
    raw = {}
    codes = {r["id"]: r["code"] for r in rows(sr, "food_nutrient_derivation.csv")}   # only SR ships the code table
    for p in (fnd, sr):
        for r in rows(p, "food_nutrient.csv"):
            if r["fdc_id"] in wanted and r["amount"] != "":
                raw[(r["fdc_id"], r["nutrient_id"])] = (Decimal(r["amount"]), codes.get(r["derivation_id"], ""))

    plants = {r["fdc_id"]: r for r in csv.DictReader(open(os.path.join(ref, "food_plants.csv"), encoding="utf-8"))}
    dishes = {}
    for r in csv.DictReader(open(os.path.join(ref, "dish_ingredients.csv"), encoding="utf-8")):
        dishes.setdefault(r["dish_fdc_id"], []).append(r)

    in_window = [e for e in DIARY if e[0] < 7]
    counted, fungi, unclassified, not_weighed = {}, {}, set(), set()

    def single(fdc, category, name):
        """Returns True when classified; records a plant or fungus."""
        r = plants.get(fdc)
        if r is None: return category in NON_PLANT
        if r["decision"] in ("count", "fungus_algae"):
            (fungi if r["decision"] == "fungus_algae" else counted).setdefault(r["plant_type"], set()).add(name)
            return True
        return r["decision"] == "not_counted"

    def dish(fdc, name, depth=0):
        items = dishes.get(fdc, [])
        if depth >= 10 or not items: return False, False
        partly = False
        for i in items:
            if i["ingredient_survey_fdc_id"]:
                ok, sub_partly = dish(i["ingredient_survey_fdc_id"], name, depth + 1)
                partly = partly or not ok or sub_partly
            elif i["ingredient_fdc_id"]:
                partly = partly or not single(i["ingredient_fdc_id"], i["ingredient_usda_category"], name)
            elif i["ingredient_usda_category"] not in NON_PLANT:
                partly = True
        return True, partly

    totals = {m: {"Measured": Decimal(0), "Estimated": Decimal(0), "Imputed": Decimal(0), "grams": {}} for m in MARKERS}
    for _, name, kind, fdc, _, category, grams in in_window:
        if kind == "single":
            if not single(fdc, category, name): unclassified.add(name)
        else:
            ok, partly = dish(fdc, name)
            if not ok: unclassified.add(name)
            elif partly: unclassified.add(f"{name} (some ingredients)")
        if grams is None:
            not_weighed.add(name); continue
        g = Decimal(grams)
        for m, (nid, unit) in MARKERS.items():
            t = totals[m]
            if kind != "single" or (fdc, nid) not in raw:
                t["grams"]["Unknown"] = t["grams"].get("Unknown", 0) + g; continue
            amount, code = raw[(fdc, nid)]
            state = value_state(code, amount)
            t["grams"][state] = t["grams"].get(state, 0) + g
            per_unit = Decimal(1000) if unit == "mg" else Decimal(1)       # USDA stores these fatty acids in g
            contribution = amount * g / 100 * per_unit
            if state in ("Measured", "MeasuredZero"): t["Measured"] += contribution
            elif state in ("Estimated", "Imputed"): t[state] += contribution

    def q(v, places="0.001"): return str(Decimal(v).quantize(Decimal(places), rounding=ROUND_HALF_UP))
    markers = {}
    for m, t in totals.items():
        total_g = sum(t["grams"].values())
        covered = sum(t["grams"].get(s, 0) for s in ("Measured", "MeasuredZero", "Estimated", "BelowDetection"))
        markers[m] = {"measured": q(t["Measured"]), "estimated": q(t["Estimated"]), "imputed": q(t["Imputed"]),
                      "lowerBound": q(t["Measured"] + t["Estimated"]), "weighedGrams": q(total_g),
                      "coverage": q(covered / total_g, "0.0001") if total_g else None,
                      "unknownShare": q(t["grams"].get("Unknown", 0) / total_g, "0.0001") if total_g else None}

    result = {
        "note": "Generated by scripts/nutritional-intelligence/reference_check.py from USDA raw files; do not edit by hand.",
        "diary": [{"daysBeforeEnd": d, "name": n, "kind": k, "fdcId": f, "dataset": ds, "category": c, "grams": g} for d, n, k, f, ds, c, g in DIARY],
        "expected": {
            "plants": sorted(counted), "fungiAndAlgae": sorted(fungi), "plantCount": len(counted),
            "unclassified": sorted(unclassified, key=str.lower), "isMinimum": bool(unclassified),
            "notWeighed": sorted(not_weighed, key=str.lower), "daysLogged": len({e[0] for e in in_window}),
            "markers": markers,
        },
    }
    with open(out, "w", encoding="utf-8") as f: json.dump(result, f, indent=2); f.write("\n")
    print(json.dumps(result["expected"], indent=2))

if __name__ == "__main__":
    if len(sys.argv) != 5: sys.exit(__doc__)
    main(*sys.argv[1:])
