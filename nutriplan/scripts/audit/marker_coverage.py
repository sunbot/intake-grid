#!/usr/bin/env python3
"""Marker coverage across the USDA files the app imports (read-only; no database, no network).

Usage: python3 -I marker_coverage.py <foundation dir> <sr legacy dir> <survey dir> > report.md

For each candidate marker and each dataset, counts the foods that have a value, split into: a value above zero, a zero,
and (for SR Legacy, which ships derivation codes) a zero that USDA labels "assumed zero" or a value copied from a similar
food. A food with no row for the marker is UNKNOWN, never zero. The importer imports Foundation (foundation_food only),
SR Legacy and Survey (FNDDS) foods, so those are the populations counted.
"""
import csv, sys, collections

MARKERS = {
    "EPA (20:5 n-3)": [1278], "DHA (22:6 n-3)": [1272], "ALA (18:3 n-3)": [1404],
    "Lycopene": [1122], "Lutein + zeaxanthin": [1123], "Beta-carotene": [1107],
    "Beta-glucan": [2058], "Soluble fiber (any)": [1082, 2035, 2036, 2037], "Insoluble fiber (any)": [1084, 2034],
    "Total flavonoids / any flavonoid class": [1347, 1348, 1362, 1363, 1372, 1378, 1386, 1343],
    "Anthocyanidins (any)": [1348, 1349, 1357, 1358, 1359, 1360, 1361],
    "Catechins (total or EGCG)": [1363, 1364, 1365, 1366, 1367, 1368],
    "Quercetin": [1391], "Isoflavones": [1343, 1340, 1341], "Ellagic acid": [1203], "Total polyphenols": [1209],
    "Ergothioneine": [2057],
}

def load(folder, ftype):
    import os
    base = folder
    if not os.path.exists(os.path.join(base, "food.csv")):
        subs = [d for d in os.listdir(base) if os.path.isdir(os.path.join(base, d))]
        base = os.path.join(base, subs[0])
    foods = {}
    for r in csv.DictReader(open(os.path.join(base, "food.csv"), encoding="utf-8")):
        if r["data_type"] == ftype: foods[r["fdc_id"]] = r["description"]
    deriv = {}
    p = os.path.join(base, "food_nutrient_derivation.csv")
    if os.path.exists(p): deriv = {r["id"]: r["description"] for r in csv.DictReader(open(p, encoding="utf-8"))}
    return base, foods, deriv

def main(folders):
    ids = {i for v in MARKERS.values() for i in v}
    out = []
    for label, folder, ftype in (("Foundation", folders[0], "foundation_food"), ("SR Legacy", folders[1], "sr_legacy_food"), ("Survey (FNDDS)", folders[2], "survey_fndds_food")):
        import os
        base, foods, deriv = load(folder, ftype)
        rows = collections.defaultdict(dict)  # fdc -> nutrient -> (amount, derivation)
        for r in csv.DictReader(open(os.path.join(base, "food_nutrient.csv"), encoding="utf-8")):
            n = int(r["nutrient_id"])
            if n in ids and r["fdc_id"] in foods and r["amount"] != "":
                rows[r["fdc_id"]][n] = (float(r["amount"]), deriv.get(r["derivation_id"], ""))
        out.append(f"\n### {label}: {len(foods)} foods\n")
        out.append("| Marker | Value > 0 | of which copied from a similar food | Zero (measured or unlabelled) | Zero labelled assumed or copied | **No value (unknown)** | Share with a usable value > 0 |")
        out.append("|---|---:|---:|---:|---:|---:|---:|")
        for name, nids in MARKERS.items():
            pos = zero = zlab = unk = posc = 0
            for fid in foods:
                have = [rows[fid][n] for n in nids if n in rows.get(fid, {})]
                if not have: unk += 1; continue
                if any(a > 0 for a, _ in have):
                    pos += 1
                    if all(('another form' in d) or ('ssumed' in d) for a, d in have if a > 0): posc += 1
                    continue
                if any(("ssumed zero" in d) or ("another form" in d) or ("imputed" in d.lower()) for _, d in have): zlab += 1
                else: zero += 1
            n = len(foods)
            out.append(f"| {name} | {pos} | {posc} | {zero} | {zlab} | {unk} | {100*pos/n:.1f}% |")
    print("\n".join(out))

if __name__ == "__main__":
    if len(sys.argv) != 4: sys.exit(__doc__)
    main(sys.argv[1:])
