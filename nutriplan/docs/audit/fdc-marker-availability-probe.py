# Probes which candidate markers USDA FoodData Central actually reports for ten representative foods (read-only API calls).
# Run: python3 fdc-marker-availability-probe.py   (uses the public DEMO_KEY; a real key via FDC_API_KEY avoids its low rate limit)
import os
import json, re, urllib.request, urllib.parse, sys
K=os.environ.get("FDC_API_KEY","DEMO_KEY")
def get(u):
    r=urllib.request.urlopen(u,timeout=40); return json.load(r), r.headers.get("X-RateLimit-Remaining")
foods=["Blueberries, raw","Oats, whole grain, rolled, old fashioned","Salmon, Atlantic, farmed, raw","Flaxseed","Broccoli, raw","Tomatoes, red, ripe, raw","Kale, raw","Tea, green, brewed","Yogurt, plain, whole milk","Sauerkraut, canned"]
ids=[];rem=None
for q in foods:
    d,rem=get("https://api.nal.usda.gov/fdc/v1/foods/search?"+urllib.parse.urlencode({"query":q,"dataType":"Foundation,SR Legacy","pageSize":1,"api_key":K}))
    f=d["foods"][0]; ids.append(f["fdcId"]); print(q,"->",f["fdcId"],f["dataType"],f["description"])
d,rem=get("https://api.nal.usda.gov/fdc/v1/foods?"+urllib.parse.urlencode({"fdcIds":",".join(map(str,ids)),"format":"full","api_key":K}))
json.dump(d,open("fdc-probe-detail.json","w"))
pat=re.compile(r"anthocy|flavon|flavan|catechin|epigallo|quercetin|kaempf|isoflav|proanth|glucan|20:5|22:6|18:3|lycopene|lutein|soluble|ellag|curcum|ergothi|glucosinol|sulforaph|apigen|luteolin|naringenin|hesperetin|myricetin|polyphenol",re.I)
print("remaining",rem)
for f in d:
    print("\n##",f["fdcId"],f["description"],f["dataType"])
    for n in f["foodNutrients"]:
        nm=n["nutrient"]["name"]
        if pat.search(nm): print("  ",n["nutrient"]["id"],nm,n.get("amount"),n["nutrient"]["unitName"],"| derivation:",(n.get("foodNutrientDerivation") or {}).get("description"))
