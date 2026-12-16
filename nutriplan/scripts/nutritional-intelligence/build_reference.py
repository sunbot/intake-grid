#!/usr/bin/env python3
"""Builds the Nutritional Intelligence reference data from the USDA files production imports. Read-only on its inputs.

Usage:
  python3 -I build_reference.py <foundation dir> <sr legacy dir> <survey dir> <output dir>

Writes (all deterministic, sorted, UTF-8 CSV):
  plant_types.csv      every plant type the draft mapping uses: id, name, category
  food_plants.csv      a DRAFT classification of single foods (SR Legacy and Foundation) in plant categories, for review
  dish_ingredients.csv survey (FNDDS) dish -> every ingredient row of USDA's own input_food lists: SR FDC id, or the survey
                       food it names, or neither (a nutrient added as an ingredient, or unclassified); grams; SR category; USDA's description
  markers.csv          dataset, EPA, DHA, ALA, lycopene, lutein+zeaxanthin, beta-carotene, beta-glucan per 100 g, with value state
  manifest.json        dataset versions, rule version, row counts

The classification is produced by explicit name rules below (no AI). Every row records the rule that fired and a
confidence; anything the rules can't decide is "review". It is a draft for a qualified reviewer, not approved data.
"""
import hashlib
from collections import Counter
import csv, glob, json, os, re, sys

RULES_VERSION = "draft-2 (2026-12-16)"   # draft-2: derivation states (Unspecified, NR/MC/JO, JA), category clashes
PLANT_CATEGORIES = {"Vegetables and Vegetable Products", "Fruits and Fruit Juices", "Legumes and Legume Products",
                    "Nut and Seed Products", "Cereal Grains and Pasta", "Spices and Herbs", "Breakfast Cereals"}

# ---- lexicon: name head -> (plant type id, display name, category) --------------------------------------------
V, F, L, N, S, G, H, SP, FU, AL = "vegetable", "fruit", "legume", "nut", "seed", "whole_grain", "herb", "spice", "fungus", "alga"
LEX = {}
def add(cat, *names):
    for n in names:
        key, _, display = n.partition("=")
        display = display or key
        LEX[key] = (re.sub(r"[^a-z0-9]+", "-", display.lower()).strip("-"), display, cat)

add(V, "potatoes=potato", "potato=potato", "potato flour=potato", "corn=sweet corn", "peppers=pepper", "pepper=pepper", "pimento=pepper",
    "onions=onion", "broccoli", "tomatoes=tomato", "tomato products=tomato", "tomato sauce=tomato", "tomato powder=tomato", "tomato juice=tomato",
    "sweet potato", "sweet potatoes=sweet potato", "carrots=carrot", "carrot", "carrot juice=carrot", "asparagus", "spinach", "cauliflower",
    "turnip greens", "taro", "beets=beet", "radishes=radish", "artichokes=artichoke", "balsam-pear (bitter gourd)=bitter gourd", "gourd",
    "kale", "pumpkin", "brussels sprouts", "collards", "mustard greens", "okra", "turnips=turnip", "lettuce", "leeks=leek", "bamboo shoots",
    "eggplant", "butterbur", "amaranth leaves", "cress", "drumstick leaves", "jute", "kohlrabi", "lotus root", "mountain yam",
    "mustard spinach", "new zealand spinach", "pumpkin leaves", "rutabagas=rutabaga", "sesbania flower", "arrowhead", "beet greens",
    "borage", "chrysanthemum", "drumstick pods", "lambsquarters", "dandelion greens", "purslane", "salsify", "water convolvulus",
    "sweet potato leaves", "burdock root", "cardoon", "celeriac", "celery", "chard", "chayote", "yambean (jicama)=jicama", "dock",
    "parsnips=parsnip", "waxgourd", "yam", "pokeberry shoots", "hearts of palm", "cucumber", "pickles=cucumber", "taro leaves", "taro shoots",
    "tree fern", "nopales", "grape leaves", "fiddlehead ferns", "ginger root=ginger", "pumpkin flowers", "chives", "waterchestnuts=water chestnut",
    "shallots=shallot", "broccoli raab", "endive", "escarole", "radicchio", "tomatillos=tomatillo", "lemon grass (citronella)=lemongrass",
    "wasabi", "cornsalad", "garlic", "jerusalem-artichokes=jerusalem artichoke", "kanpyo", "sauerkraut=cabbage", "fennel", "arugula",
    "epazote", "fireweed", "malabar spinach", "yautia (tannier)=yautia", "cassava", "celtuce", "chicory greens=chicory", "chicory roots=chicory",
    "chicory", "coriander (cilantro) leaves=cilantro", "watercress", "winged bean tuber=winged bean", "eppaw", "radish seeds=radish",
    "poi=taro", "vinespinach", "winged bean leaves=winged bean", "alfalfa seeds=alfalfa", "arrowroot", "chrysanthemum leaves=chrysanthemum",
    "turnip greens and turnips=turnip", "squash=squash", "cabbage=cabbage", "parsley")
add(L, "peas=green pea", "soybeans=soybean", "soybean", "lima beans=lima bean", "cowpeas (blackeyes)=black-eyed pea", "cowpeas=black-eyed pea",
    "mung beans=mung bean", "lentils=lentil", "hyacinth-beans=hyacinth bean", "hyacinth beans=hyacinth bean", "yardlong bean", "yardlong beans=yardlong bean",
    "broadbeans=fava bean", "broadbeans (fava beans)=fava bean", "pigeonpeas=pigeon pea", "pigeon peas (red gram)=pigeon pea", "edamame=soybean",
    "winged beans=winged bean", "winged bean", "peanuts=peanut", "peanut butter=peanut", "peanut butter with omega-3=peanut", "peanut spread=peanut",
    "chickpeas (garbanzo beans=chickpea", "chickpea flour (besan)=chickpea", "lupins=lupin", "mothbeans=moth bean", "mungo beans=urad bean",
    "tofu=soybean", "tempeh=soybean", "natto=soybean", "miso=soybean", "okara=soybean", "refried beans=pinto bean", "frijoles rojos volteados (refried beans=red bean")
add(F, "apples=apple", "applesauce=apple", "crabapples=crabapple", "apricots=apricot", "pears=pear", "cherries=cherry", "peaches=peach", "plums=plum",
    "pineapple", "grapefruit", "blueberries=blueberry", "figs=fig", "raspberries=raspberry", "plantains=plantain", "oranges=orange", "grapes=grape",
    "strawberries=strawberry", "tangerines=mandarin", "clementines=mandarin", "rhubarb", "prunes=plum", "prune puree=plum", "raisins=grape",
    "melons=melon", "melon balls=melon", "olives=olive", "persimmons=persimmon", "avocados=avocado", "blackberries=blackberry",
    "currants=currant", "nance", "jujube", "kiwifruit", "jackfruit", "dates=date", "litchis=lychee", "longans=longan", "boysenberries=boysenberry",
    "cranberries=cranberry", "gooseberries=gooseberry", "guavas=guava", "bananas=banana", "lemons=lemon", "limes=lime", "prickly pears=prickly pear",
    "pummelo", "sapodilla", "sapote", "soursop", "tamarinds=tamarind", "watermelon", "abiyuch", "rowal", "horned melon (kiwano)=kiwano",
    "java-plum", "kumquats=kumquat", "quinces=quince", "rambutan", "roselle", "rose-apples=rose apple", "sugar-apples=sugar apple", "feijoa",
    "durian", "loganberries=loganberry", "mangosteen", "mango", "mangos=mango", "passion-fruit=passion fruit", "pitanga", "pomegranates=pomegranate",
    "loquats=loquat", "mammy-apple", "mulberries=mulberry", "nectarines=nectarine", "oheloberries=oheloberry", "papayas=papaya", "papaya",
    "acerola", "breadfruit", "carambola", "custard-apple", "elderberries=elderberry", "goji berries=goji berry", "groundcherries=groundcherry",
    "carissa", "cherimoya", "naranjilla (lulo) pulp=naranjilla")
add(G, "buckwheat", "buckwheat groats=buckwheat", "quinoa", "millet", "amaranth grain=amaranth", "teff", "sorghum grain=sorghum", "spelt",
    "triticale", "bulgur=wheat", "rye grain=rye", "wild rice", "oats (includes foods for usda's food distribution program)=oat", "corn grain=corn (grain)")
add(F, "pear", "apple", "peach", "plum", "orange", "banana", "strawberry", "nectarine", "kiwi=kiwifruit", "grape", "cherry", "lemon", "lime",
    "blackberry", "raspberry", "blueberry", "cantaloupe=melon", "honeydew melon=melon", "melon", "mango", "papaya", "pineapple", "clementine=mandarin")
add(V, "tomato", "onion", "carrot", "potato", "broccoli", "cabbage", "kale", "lettuce", "pepper", "cucumber", "squash", "celery",
    "spinach", "garlic", "mushroom", "beet", "radish", "brussels sprouts", "cauliflower", "eggplant", "zucchini=summer squash", "pumpkin")
add(L, "blackeye pea=black-eyed pea", "chickpeas=chickpea", "lentil=lentil", "pinto beans=pinto bean", "black beans=black bean",
    "kidney beans=kidney bean", "navy beans=navy bean", "great northern beans=great northern bean", "soy flour=soybean")
add(G, "wheat=wheat", "fonio", "sorghum", "rice, brown=rice", "oats=oat")
add(S, "chia seeds=chia seed", "flaxseed", "sunflower seed=sunflower seed", "pumpkin seeds=pumpkin seed", "hemp seeds=hemp seed")
add(H, "basil", "dill weed=dill", "thyme", "rosemary", "spearmint=mint", "peppermint=mint")
add(SP, "capers=caper", "horseradish")
SPICE = {"bay leaf": (H, "bay leaf"), "coriander leaf": (H, "cilantro"), "marjoram": (H, "marjoram"), "parsley": (H, "parsley"),
         "sage": (H, "sage"), "savory": (H, "savory"), "tarragon": (H, "tarragon"), "thyme": (H, "thyme"), "basil": (H, "basil"),
         "chervil": (H, "chervil"), "dill weed": (H, "dill"), "oregano": (H, "oregano"), "rosemary": (H, "rosemary"),
         "caraway seed": (SP, "caraway"), "cardamom": (SP, "cardamom"), "celery seed": (SP, "celery seed"), "coriander seed": (SP, "coriander seed"),
         "cumin seed": (SP, "cumin"), "dill seed": (SP, "dill seed"), "ginger": (V, "ginger"), "mace": (SP, "nutmeg"), "mustard seed": (SP, "mustard seed"),
         "saffron": (SP, "saffron"), "allspice": (SP, "allspice"), "anise seed": (SP, "anise"), "cinnamon": (SP, "cinnamon"), "cloves": (SP, "clove"),
         "fennel seed": (SP, "fennel seed"), "fenugreek seed": (SP, "fenugreek"), "garlic powder": (V, "garlic"), "nutmeg": (SP, "nutmeg"),
         "onion powder": (V, "onion"), "paprika": (SP, "paprika"), "poppy seed": (SP, "poppy seed"), "turmeric": (SP, "turmeric"),
         "pepper": (SP, "black pepper")}
NUTS = {"chestnuts": (N, "chestnut"), "almonds": (N, "almond"), "almond butter": (N, "almond"), "almond paste": (N, "almond"),
        "coconut meat": (N, "coconut"), "cashew nuts": (N, "cashew"), "cashew butter": (N, "cashew"), "pecans": (N, "pecan"),
        "walnuts": (N, "walnut"), "macadamia nuts": (N, "macadamia"), "pistachio nuts": (N, "pistachio"), "ginkgo nuts": (N, "ginkgo nut"),
        "hazelnuts or filberts": (N, "hazelnut"), "acorns": (N, "acorn"), "pine nuts": (N, "pine nut"), "beechnuts": (N, "beechnut"),
        "hickorynuts": (N, "hickory nut"), "brazilnuts": (N, "brazil nut"), "butternuts": (N, "butternut"), "pilinuts": (N, "pili nut"),
        "sunflower seed kernels": (S, "sunflower seed"), "sunflower seed kernels from shell": (S, "sunflower seed"), "sunflower seed butter": (S, "sunflower seed"),
        "sesame butter": (S, "sesame"), "sunflower seed": (S, "sunflower seed"), "sesame seed kernels": (S, "sesame"), "sesame seeds": (S, "sesame"),
        "pumpkin and squash seed kernels": (S, "pumpkin seed"), "pumpkin and squash seeds": (S, "pumpkin seed"), "breadfruit seeds": (S, "breadfruit seed"),
        "lotus seeds": (S, "lotus seed"), "breadnut tree seeds": (S, "breadnut seed"), "watermelon seed kernels": (S, "watermelon seed"),
        "flaxseed": (S, "flaxseed"), "hemp seed": (S, "hemp seed"), "chia seeds": (S, "chia seed"), "safflower seed kernels": (S, "safflower seed"),
        "cottonseed kernels": (S, "cottonseed"), "sisymbrium sp. seeds": (S, "sisymbrium seed")}
# named beans, peppers, squash, cabbage, lettuce, mushrooms: the second part of the name is the culinary type
BEAN_TYPES = {"carioca": "pinto bean", "light tan": "white bean", "small red": "red bean", "red": "red bean", "cranberry": "cranberry bean",
              "black mother": "black bean", "dark red kidney": "kidney bean", "light red kidney": "kidney bean", "flor de mayo": "red bean",
              "mayocoba": "yellow bean", "small white navy": "navy bean", "small red": "red bean", "kidney": "kidney bean", "pinto": "pinto bean", "navy": "navy bean", "black": "black bean", "black turtle": "black bean",
              "great northern": "great northern bean", "adzuki": "adzuki bean", "cranberry (roman)": "cranberry bean", "white": "white bean",
              "french": "french bean", "pink": "pink bean", "small white": "white bean", "yellow": "yellow bean", "mung": "mung bean",
              "fava": "fava bean", "shellie": "shellie bean", "snap": "green bean"}

# ---- decision keywords --------------------------------------------------------------------------------------------
EXTRACTED = re.compile(r"\b(starch|cornstarch|tapioca|gluten|protein isolate|protein concentrate|bran|germ|oil(?! roasted)\b|extract|"
                       r"coconut milk|coconut cream|coconut water|defatted|meal\b|vinegar)", re.I)
JUICE = re.compile(r"\b(juice|nectar|drink|smoothie|lemonade)\b", re.I)
PROCESSED_ANALOG = re.compile(r"\b(vegetarian (?:fillets|meatloaf|patties)|frankfurter|bacon|luncheon|meatballs|sausage|meat extender|veggie burgers|soymilk|silk\b|"
                              r"vitasoy|soy sauce|yeast extract|tofu yogurt|sandwich spread|chicken|creamer|nog)\b", re.I)
MIXED = re.compile(r"\b(cocktail|salad|mixed|succotash|with pork|chili with beans|falafel|hummus|seasoning|curry powder|chili powder|"
                   r"poultry seasoning|pumpkin pie spice|relish|souffle|pudding|pie mix)\b", re.I)
def mixed_name(h, low): return " and " in h or bool(MIXED.search(low))
REFINED_GRAIN = re.compile(r"\b(white|enriched|unenriched|degermed|semolina|couscous|noodles|pasta|spaghetti|macaroni|vermicelli|pearled|hominy|"
                           r"farina|flour)\b", re.I)
WHOLE_GRAIN = re.compile(r"\b(whole[- ]grain|whole[- ]wheat|whole wheat|brown|wild rice|hulled|groats|whole)\b", re.I)
UNCERTAIN_PREP = re.compile(r"\b(onion rings|puffs|pancakes|wedges|catsup|french fried|fried|fast food|chips)\b", re.I)

def head(desc):
    parts = [p.strip().lower() for p in desc.split(",")]
    if parts[0] in ("nuts", "seeds", "spices", "beans") and len(parts) > 1: return parts[0], parts[1], parts
    return parts[0], parts[1] if len(parts) > 1 else "", parts

def pid(display): return re.sub(r"[^a-z0-9]+", "-", display.lower()).strip("-")

def classify(desc, category):
    """Returns (decision, plant_type_id, plant_name, plant_category, confidence, rule)."""
    h, second, parts = head(desc)
    low = desc.lower()
    if h == "salt" or low.startswith("salt,"): return "not_counted", "", "", "", "high", "salt (not a plant)"
    if "tofu" in low and "yogurt" not in low:
        return "count", "soybean", "soybean", L, "medium", "soy food (tofu): reviewer decides whether processed soy counts (rule 2.3)"
    if "juice" in h or h.endswith("nectar"): return "not_counted", "", "", "", "medium", "juice or nectar (rule 2.2; reviewer decides)"
    if h == "lemon peel" or h == "orange peel": return "count", pid(h.split()[0]), h.split()[0], F, "medium", "citrus peel counted as the fruit"
    if PROCESSED_ANALOG.search(low): return "not_counted", "", "", "", "high", "processed product or drink (rule 2.3/2.8)"
    if category == "Breakfast Cereals":
        plain = not re.search(r"\b(flavor|flavored|sweetened|maple|apple|fruit|raisin|cinnamon|honey|sugar|with|bran)\b", low)
        if low.startswith("cereals, oats,") and plain: return "count", "oat", "oat", G, "medium", "plain oats (rule 2.4)"
        if low.startswith("cereals, whole wheat") and plain: return "count", "wheat", "wheat", G, "medium", "plain whole wheat cereal (rule 2.4)"
        return "mixed", "", "", "", "medium", "breakfast cereal: needs its ingredient list (rule 2.11)"
    if category == "Cereal Grains and Pasta":
        if EXTRACTED.search(low): return "not_counted", "", "", "", "high", "extracted grain fraction or starch (rule 2.3)"
        base = {"rice": ("rice", "rice"), "wheat flour": ("wheat", "wheat"), "wheat": ("wheat", "wheat"), "corn flour": ("corn (grain)", "corn"),
                "cornmeal": ("corn (grain)", "corn"), "rye flour": ("rye", "rye"), "barley": ("barley", "barley"), "rice flour": ("rice", "rice"),
                "sorghum flour": ("sorghum", "sorghum"), "oat flour": ("oat", "oat"), "buckwheat flour": ("buckwheat", "buckwheat"),
                "millet flour": ("millet", "millet"), "barley flour or meal": ("barley", "barley"), "triticale flour": ("triticale", "triticale"),
                "wheat flours": ("wheat", "wheat"), "spaghetti": ("wheat", "wheat"), "pasta": ("wheat", "wheat"), "macaroni": ("wheat", "wheat"),
                "noodles": ("wheat", "wheat"), "rice noodles": ("rice", "rice"), "semolina": ("wheat", "wheat"), "couscous": ("wheat", "wheat"),
                "hominy": ("corn (grain)", "corn"), "barley malt flour": ("barley", "barley")}.get(h)
        if h == "flour" and len(parts) > 1:
            grain = re.sub(r"^(whole )", "", parts[1]).replace("whole wheat", "wheat")
            if "whole" in parts[1]: return "count", pid(grain.split()[0]), grain.split()[0], G, "medium", "whole-grain flour (rule 2.4)"
            return "not_counted", "", "", "", "medium", "refined flour (rule 2.3)"
        if h == "wheat" and not REFINED_GRAIN.search(low): return "count", "wheat", "wheat", G, "medium", "whole wheat kernels (rule 2.4)"
        if h in LEX and LEX[h][2] in (G, S): return "count", LEX[h][0], LEX[h][1], G, "high", "whole grain by name (rule 2.4)"
        if base:
            if WHOLE_GRAIN.search(low) and not re.search(r"\b(white|enriched|degermed|pearled)\b", low):
                return "count", pid(base[0]), base[0], G, "medium", "whole-grain wording in name (rule 2.4)"
            if REFINED_GRAIN.search(low) or h in ("rice", "rice flour", "rice noodles"):
                return "not_counted", "", "", "", "medium", "refined grain (rule 2.3/2.4)"
        return "review", "", "", "", "low", "grain not decided by rules"
    if category == "Spices and Herbs":
        if EXTRACTED.search(low) or "vanilla" in low or h == "salt": return "not_counted", "", "", "", "high", "extract, vinegar or salt (rule 2.3)"
        if mixed_name(h, low): return "mixed", "", "", "", "medium", "blend: counts through its parts only if they are known (rule 2.11)"
        if h == "spices" and second in SPICE:
            cat, name = SPICE[second]; return "count", pid(name), name, cat, "high", "named herb or spice (rule 2.5)"
        if h in LEX: return "count", LEX[h][0], LEX[h][1], LEX[h][2], "high", "named herb or spice (rule 2.5)"
        if h == "mustard": return "review", "", "", "", "low", "prepared condiment"
        return "review", "", "", "", "low", "spice not decided by rules"
    if category == "Nut and Seed Products":
        if EXTRACTED.search(low) or "flour" in low or "formulated" in low: return "not_counted", "", "", "", "high", "flour, meal, oil or extracted product (rule 2.3)"
        if second == "mixed nuts": return "mixed", "", "", "", "medium", "mixed nuts: parts not listed (rule 2.11)"
        if second in NUTS: cat, name = NUTS[second]; return "count", pid(name), name, cat, "high", "named nut or seed"
        return "review", "", "", "", "low", "nut or seed not decided by rules"
    # vegetables, fruits, legumes
    if h in ("mushrooms", "mushroom", "fungi", "jew's ear", "pepeao"):
        kind = second if h.startswith("mushroom") and second and not second.startswith(("raw", "cooked", "canned", "dried", "stir")) else h
        return "fungus_algae", pid(f"mushroom {kind}" if h.startswith("mushroom") else h), (f"mushroom ({kind})" if h.startswith("mushroom") else h), FU, "medium", "fungi counted apart from plants (rule 2.6)"
    if h == "seaweed": return "fungus_algae", pid(f"seaweed {second}"), f"seaweed ({second})", AL, "medium", "algae counted apart from plants (rule 2.6)"
    if h.endswith(("juice", "nectar")) or h in ("fruit juice smoothie", "juice", "vegetable juice cocktail", "vegetable juice", "tomato and vegetable juice"):
        return "not_counted", "", "", "", "medium", "juice or nectar (rule 2.2; reviewer decides)"
    if h in ("candied fruit", "maraschino cherries", "cranberry sauce", "guava sauce", "catsup", "pickle relish", "cranberry-orange relish", "yokan", "silk chocolate", "papad", "carob flour"):
        return "review", "", "", "", "low", "sweetened or prepared product"
    if mixed_name(h, low) or h in ("vegetables", "peas and carrots", "peas and onions", "corn with red and green peppers", "potato salad", "beans, baked", "chili with beans"):
        return "mixed", "", "", "", "medium", "mixed food: needs its ingredient list (rule 2.11)"
    if h == "beans" or h.startswith("beans"):
        if second == "dry" and len(parts) > 2: second = re.sub(r"\s*\(.*\)", "", parts[2]).strip()
        t = BEAN_TYPES.get(second) or BEAN_TYPES.get(second.split()[0] if second else "")
        if t: return "count", pid(t), t, (V if t == "green bean" else L), "high", "named bean type (rule 2.1)"
        return "review", "", "", "", "low", "bean type not recognised"
    if h in ("squash", "peppers", "cabbage", "lettuce"):
        second = re.sub(r"\s*\(.*\)", "", second).replace("chile", "chili").strip()
        sub = second if second and not re.match(r"(raw|cooked|frozen|canned|all varieties|freeze-dried|dried)", second) else ""
        name = {"squash": f"{sub} squash" if sub else "squash", "peppers": f"{sub} pepper" if sub else "pepper",
                "cabbage": f"{sub} cabbage" if sub else "cabbage", "lettuce": f"{sub} lettuce" if sub else "lettuce"}[h]
        return "count", pid(name), name, V, "medium" if sub else "low", "culinary type from the second part of the name (rule 2.1)"
    if h in LEX:
        conf = "medium" if UNCERTAIN_PREP.search(low) else "high"
        rule = "named plant food; fried or processed form, reviewer to confirm" if conf == "medium" else "named plant food"
        if EXTRACTED.search(low): return "not_counted", "", "", "", "medium", "extracted product (rule 2.3)"
        return "count", LEX[h][0], LEX[h][1], LEX[h][2], conf, rule
    return "review", "", "", "", "low", "not in the draft lexicon"

def folder(p):
    """The release directory itself (it holds food.csv), or its one child that does. Anything else is an error, never a guess."""
    if os.path.exists(os.path.join(p, "food.csv")): return p
    found = sorted(d for d in glob.glob(os.path.join(p, "*", "")) if os.path.exists(os.path.join(d, "food.csv")))
    if len(found) != 1:
        sys.exit(f"{p}: expected a USDA release folder (with food.csv) or exactly one such subfolder, found {len(found)}"
                 + (": " + ", ".join(found) if found else ""))
    return found[0]

def read(p, name): return csv.DictReader(open(os.path.join(p, name), encoding="utf-8"))

MARKERS = {1278: ("epa", "g"), 1272: ("dha", "g"), 1404: ("ala", "g"), 1122: ("lycopene", "ug"), 1123: ("lutein_zeaxanthin", "ug"),
           1107: ("beta_carotene", "ug"), 2058: ("beta_glucan", "g")}
# Every derivation code in USDA's food_nutrient_derivation.csv (SR Legacy 2018-04), classified from USDA's own description.
# Measured: a laboratory analysis of this food. Estimated: USDA calculated it (from analytical components, regression,
# formulation, recipe, label or standard). Imputed: borrowed from another or similar food. Codes not listed stop the build.
DERIVATION_STATE = {
    # "Analytical"; "Analytical data; from the literature or government; incomplete documentation"; "Aggregated data ... only
    # source codes 1 and 12 and/or 13" (analytical); "Manufacturer supplied, Analytical data, incomplete documentation".
    "A": "Measured", "AI": "Measured", "MA": "Measured",
    # "Aggregated data involving combinations of data with only source codes 1, 12, and/or 13": source 1 is "analytical or
    # derived from analytical", so the aggregate isn't shown to be a direct measurement (review of #108). Counted, as an estimate.
    "JA": "Estimated",
    # Derived by USDA from data rather than analysed directly.
    "AR": "Estimated",   # Analytical data; derived by linear regression
    "AS": "Estimated",   # Summed (from analysed components)
    "DA": "Estimated",   # Concentration adjustment using factor; derived from analytical data
    "PAE": "Estimated", "PAK": "Estimated",  # Based on physical composition; derived from analytical data
    "BD": "Estimated",   # Based on same food; drained solids from solids and liquids
    "NC": "Estimated", "NP": "Estimated",  # Calculated from other nutrients / by difference
    "FLA": "Estimated", "FLC": "Estimated", "FLM": "Estimated",  # Estimated formulation from ingredient list
    # Method not reliably known (PR #107 review, adopted from the parallel review): kept for audit, never counted.
    "NR": "Unspecified",  # "Nutrient that is based on other nutrient/s; value used directly" (for ALA: likely total 18:3,
                          # which is the open reviewer question in MAPPING_REVIEW.md)
    "MC": "Unspecified",  # "Calculated by manufacturer or unknown if analytical or calculated"
    "JO": "Unspecified",  # "Aggregated data ... when at least one code is not 1, 6, 12, or 13": mixed, partly unknown sources
    "ML": "Estimated",   # Manufacturer: value behind a label claim
    "S": "Estimated",    # Product standard (enrichment level)
    "LC": "Estimated", "LCCS": "Estimated", "LCSA": "Estimated", "LCSE": "Estimated", "LCSL": "Estimated",
    "LCSG": "Estimated", "LCCD": "Estimated", "LCGE": "Estimated", "LCGA": "Estimated", "LCGL": "Estimated",  # label claims
    "RA": "Estimated", "RC": "Estimated", "RF": "Estimated", "RK": "Estimated", "RKA": "Estimated", "RKI": "Estimated",
    "RP": "Estimated", "RPA": "Estimated", "RPI": "Estimated",  # Recipe calculations
    # Borrowed from another form of the food, a similar food, a food-category average, imputed data or another table.
    **{c: "Imputed" for c in ("BFAN", "BFCN", "BFFN", "BFFY", "BFNN", "BFNY", "BFPN", "BFPY", "BFSN", "BFSY", "BFYN", "BFYY",
                               "BFZN", "BFZY", "BNA", "CAAN", "CAFN", "CASN", "CAZN", "DI", "O", "PIE", "PIK", "T")},
    "Z": "AssumedZero",  # Assumed zero (insignificant amount or not naturally occurring)
}

def state(code, amount):
    """(value state, derivation text). A blank derivation is Unspecified: USDA gave the amount but not how it was obtained."""
    if not code: return "Unspecified", "USDA did not state a derivation"
    if code not in DERIVATION_STATE: sys.exit(f"Unknown USDA derivation code {code!r}: classify it in DERIVATION_STATE first")
    st = DERIVATION_STATE[code]
    if st == "AssumedZero": return st, "USDA derivation Z (assumed zero)"
    if st == "Unspecified": return st, f"USDA derivation {code} (method not reliably known)"
    if st == "Measured" and amount == 0: return "MeasuredZero", "USDA derivation " + code
    return st, "USDA derivation " + code

# Plant types whose foods disagree on a category: the category used for the type everywhere (display choice kept from draft-1).
# Scientific choice for the reviewer (MAPPING_REVIEW.md). A clash not listed here stops the build.
CANONICAL_CATEGORY = {"cilantro": "herb", "parsley": "herb", "winged-bean": "legume", "chia-seed": "seed"}

def main(fnd, sr, srv, out):
    fnd, sr, srv = folder(fnd), folder(sr), folder(srv)
    deriv_code = {r["id"]: r["code"] for r in read(sr, "food_nutrient_derivation.csv")}
    rows, versions = [], {"foundation": os.path.basename(fnd.rstrip("/")), "sr_legacy": os.path.basename(sr.rstrip("/")), "survey": os.path.basename(srv.rstrip("/"))}
    foods = {}
    for label, p, ftype in (("Foundation", fnd, "foundation_food"), ("SR Legacy", sr, "sr_legacy_food")):
        cats = {r["id"]: r["description"] for r in read(p, "food_category.csv")}
        for r in read(p, "food.csv"):
            if r["data_type"] != ftype: continue
            foods[r["fdc_id"]] = label
            c = cats.get(r["food_category_id"], "")
            if c in PLANT_CATEGORIES:
                rows.append([r["fdc_id"], label, r["description"], c, *classify(r["description"], c)])
    rows.sort(key=lambda r: int(r[0]))
    clash = {}
    for r in rows:
        if r[5]: clash.setdefault(r[5], set()).add(r[7])
    for t, cats in clash.items():
        if len(cats) > 1 and t not in CANONICAL_CATEGORY: sys.exit(f"Plant type {t!r} has categories {sorted(cats)}: add it to CANONICAL_CATEGORY")
    for r in rows:
        if r[5] in CANONICAL_CATEGORY: r[7] = CANONICAL_CATEGORY[r[5]]
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "food_plants.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["fdc_id", "dataset", "description", "usda_category", "decision", "plant_type", "plant_name", "plant_category", "confidence", "rule"]); w.writerows(rows)
    types = sorted({(r[5], r[6], r[7]) for r in rows if r[5]})
    with open(os.path.join(out, "plant_types.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["id", "name", "category"])
        seen = set()
        for t, n, c in types:
            if t in seen: continue
            seen.add(t); w.writerow([t, n, c])
    # survey dishes -> ingredients (USDA's own lists). Ingredient codes are SR NDB numbers; map to SR FDC ids.
    ndb = {r["NDB_number"]: r["fdc_id"] for r in read(sr, "sr_legacy_food.csv")}
    sr_cats = {r["id"]: r["description"] for r in read(sr, "food_category.csv")}
    sr_cat_of = {r["fdc_id"]: sr_cats.get(r["food_category_id"], "") for r in read(sr, "food.csv")}
    survey = {r["fdc_id"] for r in read(srv, "food.csv") if r["data_type"] == "survey_fndds_food"}
    # Every ingredient row is kept: SR ingredients by SR FDC id, survey-coded ingredients (8-digit FNDDS codes) by the survey
    # food with that code (counted through its own list), and anything else with neither id so it shows as unclassified.
    fnd_ndb = {r["NDB_number"]: r["fdc_id"] for r in read(fnd, "foundation_food.csv") if r["NDB_number"]}
    fnd_cats = {r["id"]: r["description"] for r in read(fnd, "food_category.csv")}
    sr_cat_of.update({r["fdc_id"]: fnd_cats.get(r["food_category_id"], "") for r in read(fnd, "food.csv")})
    survey_code = {r["food_code"]: r["fdc_id"] for r in read(srv, "survey_fndds_food.csv") if r["fdc_id"] in survey}
    dish = []
    for r in read(srv, "input_food.csv"):
        if r["fdc_id"] not in survey: continue
        sr_id = ndb.get(r["sr_code"]) or fnd_ndb.get(r["sr_code"], "")
        sv_id = "" if sr_id else survey_code.get(r["sr_code"], "")
        additive = not sr_id and not sv_id and re.search(r"( as ingredient|composite in cereals)$", r["sr_description"])
        category = sr_cat_of.get(sr_id, "") if sr_id else ("Nutrient added as ingredient" if additive else "")
        dish.append([r["fdc_id"], sr_id, sv_id, r["gram_weight"] or "", category, r["sr_description"]])
    dish.sort(key=lambda r: (int(r[0]), r[1], r[2], r[5]))
    with open(os.path.join(out, "dish_ingredients.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["dish_fdc_id", "ingredient_fdc_id", "ingredient_survey_fdc_id", "grams", "ingredient_usda_category", "ingredient_description"]); w.writerows(dish)
    # markers
    mk = []
    for label, p in (("Foundation", fnd), ("SR Legacy", sr)):
        for r in read(p, "food_nutrient.csv"):
            n = int(r["nutrient_id"])
            if n in MARKERS and r["fdc_id"] in foods and foods[r["fdc_id"]] == label and r["amount"] != "":
                did = r["derivation_id"]
                if did and did not in deriv_code:   # a broken link is an error, never a blank (Unspecified) method
                    sys.exit(f"{label} FDC {r['fdc_id']} nutrient {n}: derivation_id {did!r} is not in food_nutrient_derivation.csv")
                a = float(r["amount"]); s, m = state(deriv_code.get(did, ""), a)
                mk.append([r["fdc_id"], label, MARKERS[n][0], r["amount"], MARKERS[n][1], s, m])
    mk.sort(key=lambda r: (int(r[0]), r[2]))
    with open(os.path.join(out, "markers.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f); w.writerow(["fdc_id", "dataset", "marker", "amount_per_100g", "unit", "state", "derivation"]); w.writerows(mk)
    summary = {}
    for r in rows: summary[r[4]] = summary.get(r[4], 0) + 1
    manifest = {"rules_version": RULES_VERSION, "datasets": versions, "status": "DRAFT - not reviewed by a qualified nutrition professional",
                "rows": {"food_plants": len(rows), "plant_types": len(seen), "dish_ingredients": len(dish), "markers": len(mk)},
                "decisions": dict(sorted(summary.items())),
                "marker_states": dict(sorted(Counter(r[5] for r in mk).items())),
                # The loader refuses a file whose bytes differ (truncated, hand-edited or mixed with another build).
                "sha256": {n: hashlib.sha256(open(os.path.join(out, n), "rb").read()).hexdigest()
                           for n in ("dish_ingredients.csv", "food_plants.csv", "markers.csv", "plant_types.csv")}}
    with open(os.path.join(out, "manifest.json"), "w", encoding="utf-8") as f: json.dump(manifest, f, indent=2); f.write("\n")
    print(json.dumps(manifest, indent=2))

if __name__ == "__main__":
    if len(sys.argv) != 5: sys.exit(__doc__)
    main(*sys.argv[1:])
