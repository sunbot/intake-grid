using NutriPlan.Domain.Diary;
using NutriPlan.Domain.Foods;
using NutriPlan.Domain.Intelligence;
using NutriPlan.Domain.Recipes;

namespace NutriPlan.Application.Intelligence;

/// <summary>A marker the week view reports, in the unit it is shown in.</summary>
public sealed record MarkerSpec(string Id, string Name, CompositionUnit Unit);

/// <summary>What one diary entry contributes: plant lines for <see cref="PlantDiversity"/> and marker contributions.</summary>
public sealed record EntryAnalysis(
    IReadOnlyList<DiaryPlantLine> PlantLines,
    IReadOnlyDictionary<string, IReadOnlyList<Contribution>> Markers,
    IReadOnlyList<string> NotWeighed);

/// <summary>
/// Turns diary entries into plant hits and marker contributions using only the built-in reference and the foods and recipes
/// they point at. Pure: no I/O, no language model, no assumed amounts. Anything it can't trace is reported as unclassified
/// (plants) or unknown (markers), never as zero.
/// </summary>
public sealed class IntelligenceCalculator(
    INutritionReference reference,
    IReadOnlyDictionary<Guid, Food> foods,
    IReadOnlyDictionary<Guid, Recipe> recipes)
{
    public const int MaxRecipeDepth = 10;

    public static IReadOnlyList<MarkerSpec> Markers { get; } =
    [
        new("epa", "EPA (omega-3)", CompositionUnit.Milligram),
        new("dha", "DHA (omega-3)", CompositionUnit.Milligram),
        new("ala", "ALA (plant omega-3)", CompositionUnit.Gram),
    ];

    /// <summary>
    /// USDA categories that hold no plant foods for counting (rule 2.10–2.12: animal foods, fats and oils, drinks).
    /// A food in any other category that isn't in the plant mapping is unclassified, not "no plants".
    /// </summary>
    public static readonly IReadOnlySet<string> NonPlantCategories = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "Beef Products", "Pork Products", "Poultry Products", "Lamb, Veal, and Game Products", "Finfish and Shellfish Products",
        "Dairy and Egg Products", "Sausages and Luncheon Meats", "Fats and Oils", "Beverages", "Alcoholic Beverages",
        // Not a food: vitamins, minerals and fibre USDA lists as ingredients of fortified survey dishes.
        "Nutrient added as ingredient",
    };

    /// <summary>One food reached through the entry. <paramref name="Unusable"/>: its amount existed but couldn't be used (reported
    /// once, by name, as "amount not usable"), so it isn't listed again as merely unweighed.</summary>
    private sealed record Leaf(string Name, Food? Food, decimal? Grams, bool Unusable = false);

    /// <summary>Largest gram amount taken as a real portion (one tonne). Anything larger is reported as not usable.</summary>
    public const decimal MaxGrams = 1_000_000m;

    /// <summary>
    /// Most recipe lines and dish ingredients followed for one diary entry. Nested recipes can repeat a sub-recipe many times
    /// (5 uses per level over 9 levels is about 2 million lines); past this budget the rest is reported as unresolved.
    /// </summary>
    public const int MaxWorkPerEntry = 5_000;

    private int _work;
    private bool _overBudget;
    private CancellationToken _ct;

    public EntryAnalysis Analyse(DateOnly date, ItemSnapshot item, CancellationToken ct = default)
    {
        _ct = ct;
        try { return AnalyseChecked(date, item); }
        catch (OverflowException)
        {
            // Arithmetic beyond decimal's range somewhere in this entry: report the entry, keep the rest of the week.
            var name = $"{item.Name} (amount not usable)";
            return new EntryAnalysis([Unclassified(date, item.Name)],
                Markers.ToDictionary(m => m.Id, _ => (IReadOnlyList<Contribution>)[]), [name]);
        }
    }

    private EntryAnalysis AnalyseChecked(DateOnly date, ItemSnapshot item)
    {
        _work = 0;
        _overBudget = false;
        var leaves = new List<Leaf>();
        var unusable = new List<string>();
        switch (item.Kind)
        {
            case ItemKind.Food:
                var food = item.FoodId is { } fid ? foods.GetValueOrDefault(fid) : null;
                leaves.Add(LeafFor(item.Name, food, item.Grams, null, unusable));
                break;
            case ItemKind.Recipe when item.RecipeId is { } rid && recipes.TryGetValue(rid, out var recipe) && recipe.Servings > 0:
                decimal? fraction = null;
                if (item.RecipeServings is { } s && s > 0)
                    fraction = ToDecimal(s) is { } servings && ToDecimal(recipe.Servings) is { } yields && yields > 0 ? Ratio(servings, 1, yields) : null;
                // A portion that can't be represented: its foods still count as plants, with unknown grams.
                if (item.RecipeServings is > 0 && fraction is null) unusable.Add($"{item.Name} (amount not usable)");
                Expand(recipe, item.Name, fraction, 0, leaves, unusable);
                break;
            default:
                leaves.Add(LeafFor(item.Name, null, item.Grams, null, unusable));
                break;
        }
        if (_overBudget) leaves.Add(new Leaf($"{item.Name} (too many nested ingredients to follow)", null, null));

        var plantLines = new List<DiaryPlantLine>();
        var contributions = Markers.ToDictionary(m => m.Id, _ => new List<Contribution>());
        var notWeighed = new SortedSet<string>(unusable, StringComparer.OrdinalIgnoreCase);
        var visited = 0;
        foreach (var leaf in leaves)
        {
            if (++visited % 256 == 0) _ct.ThrowIfCancellationRequested();
            plantLines.AddRange(PlantLines(date, leaf));
            var fdc = UsdaSingleFoodId(leaf.Food);
            foreach (var m in Markers)
            {
                if (leaf.Grams is not { } g) continue;
                var value = fdc is null ? MarkerValue.Unknown : reference.Marker(fdc, m.Id);
                contributions[m.Id].Add(MarkerCalculator.Contribute(value, g));
            }
            if (leaf.Grams is null && !leaf.Unusable) notWeighed.Add(leaf.Name);
        }
        return new EntryAnalysis(plantLines,
            contributions.ToDictionary(kv => kv.Key, kv => (IReadOnlyList<Contribution>)kv.Value), notWeighed.ToList());
    }

    /// <summary>Counts one unit of work; false once the entry's budget is spent. Also honours cancellation.</summary>
    private bool Step()
    {
        if (++_work % 256 == 0) _ct.ThrowIfCancellationRequested();
        if (_work <= MaxWorkPerEntry) return true;
        _overBudget = true;
        return false;
    }

    private void Expand(Recipe recipe, string path, decimal? fraction, int depth, List<Leaf> leaves, List<string> unusable)
    {
        if (depth >= MaxRecipeDepth) { leaves.Add(new Leaf(path, null, null)); return; }
        var before = leaves.Count;
        var anyCounted = false;
        foreach (var line in recipe.Ingredients)
        {
            if (line.Status == IngredientMatchStatus.Ignored) continue;     // a deliberate exclusion ("salt to taste", water)
            if (!Step()) return;
            anyCounted = true;
            var name = $"{path}: {(line.IsRecipe ? line.RecipeName : line.FoodName) ?? line.FoodText}";
            if (!line.CountsTowardNutrition) { leaves.Add(new Leaf(name, null, null)); continue; }
            if (line.IsRecipe)
            {
                if (!recipes.TryGetValue(line.RecipeId!.Value, out var sub) || sub.Servings <= 0) { leaves.Add(new Leaf(name, null, null)); continue; }
                decimal? subFraction = null;
                if (fraction is { } f)
                {
                    subFraction = ToDecimal(line.Servings!.Value) is { } used && ToDecimal(sub.Servings) is { } yields && yields > 0 ? Ratio(f, used, yields) : null;
                    // Too small or too large to represent: named once; its foods still count as plants, with unknown grams.
                    if (subFraction is null) unusable.Add($"{name} (amount not usable)");
                }
                Expand(sub, name, subFraction, depth + 1, leaves, unusable);
                if (_overBudget) return;
                continue;
            }
            leaves.Add(LeafFor(name, foods.GetValueOrDefault(line.FoodId!.Value), fraction is null ? null : line.Grams, fraction, unusable));
        }
        // Nothing to count (no lines, or only deliberately excluded ones): unresolved, never "no plants".
        if (!anyCounted || leaves.Count == before) leaves.Add(new Leaf($"{path} (no ingredients to count)", null, null));
    }

    /// <summary>
    /// The leaf for a food line: its grams (times <paramref name="fraction"/> when given), or no grams and named once as
    /// "amount not usable" when the amount can't stand for a real portion (NaN, negative, above <see cref="MaxGrams"/>, or a
    /// positive amount that becomes zero in decimal arithmetic).
    /// </summary>
    private static Leaf LeafFor(string name, Food? food, double? grams, decimal? fraction, List<string> unusable)
    {
        if (grams is not { } g) return new Leaf(name, food, null);
        var d = ToDecimal(g);
        if (d is { } dg && fraction is { } fr) d = Ratio(dg, fr, 1);
        if (d is null || d > MaxGrams) { unusable.Add($"{name} (amount not usable)"); return new Leaf(name, food, null, Unusable: true); }
        return new Leaf(name, food, d);
    }

    /// <summary>a × b ÷ c, or null when a positive result would underflow to zero (or overflow). Never turns an amount into 0.</summary>
    private static decimal? Ratio(decimal a, decimal b, decimal c)
    {
        if (c <= 0) return null;
        try
        {
            var r = a * b / c;
            return r == 0 && a > 0 && b > 0 ? null : r;
        }
        catch (OverflowException) { return null; }
    }

    /// <summary>Exact conversion guarded against NaN, infinities, negatives, values outside decimal's range, and positive values
    /// below the 6-decimal precision used for portions (they would silently become zero).</summary>
    private static decimal? ToDecimal(double v)
    {
        if (!double.IsFinite(v) || v < 0 || v >= 7.9e27) return null;
        var d = Math.Round((decimal)v, 6);
        return d == 0 && v > 0 ? null : d;
    }

    private IEnumerable<DiaryPlantLine> PlantLines(DateOnly date, Leaf leaf)
    {
        if (leaf.Food is not { } food) return [Unclassified(date, leaf.Name)];
        if (food.Source == FoodSource.UsdaSurvey && food.SourceId is { } dishId) return DishLines(date, leaf, dishId);
        if (UsdaSingleFoodId(food) is not { } fdc) return [Unclassified(date, leaf.Name)];
        return Single(fdc, food.Category, leaf.Grams) switch
        {
            (true, var hit) => [new DiaryPlantLine(date, leaf.Name, ClassificationStatus.Classified, hit is null ? [] : [hit])],
            _ => [Unclassified(date, leaf.Name)],
        };
    }

    /// <summary>A survey dish counts through USDA's own ingredient list, each ingredient's share scaled to the grams eaten.</summary>
    private IEnumerable<DiaryPlantLine> DishLines(DateOnly date, Leaf leaf, string dishId)
    {
        var hits = new List<PlantHit>();
        var partly = false;
        if (!CollectDish(dishId, leaf.Grams, 0, hits, ref partly)) return [Unclassified(date, leaf.Name)];
        var lines = new List<DiaryPlantLine> { new(date, leaf.Name, ClassificationStatus.Classified, hits) };
        if (partly) lines.Add(Unclassified(date, $"{leaf.Name} (some ingredients)"));
        return lines;
    }

    /// <summary>Adds a dish's plant hits; false when the dish has no usable ingredient list. Survey ingredients are followed.</summary>
    private bool CollectDish(string dishId, decimal? grams, int depth, List<PlantHit> hits, ref bool partly)
    {
        var ingredients = reference.DishIngredients(dishId);
        var total = ingredients.Sum(i => i.Grams);
        if (depth >= MaxRecipeDepth || ingredients.Count == 0 || total <= 0) return false;
        foreach (var ing in ingredients)
        {
            if (!Step()) { partly = true; return true; }
            decimal? share = grams is { } g ? Ratio(ing.Grams, g, total) : null;   // underflow: the plant counts, grams unknown
            if (ing.SurveyFdcId is { } sub)
            {
                if (!CollectDish(sub, share, depth + 1, hits, ref partly)) partly = true;
                continue;
            }
            var (classified, hit) = ing.FdcId is { } fdc ? Single(fdc, ing.UsdaCategory, share)
                : NonPlantCategories.Contains(ing.UsdaCategory) ? (true, null) : (false, (PlantHit?)null);
            if (!classified) partly = true;
            else if (hit is not null) hits.Add(hit);
        }
        return true;
    }

    /// <summary>(classified?, plant hit or null) for one USDA single food.</summary>
    private (bool Classified, PlantHit? Hit) Single(string fdcId, string? category, decimal? grams)
    {
        if (reference.Food(fdcId) is { } r)
            return r.Decision switch
            {
                PlantDecision.Count or PlantDecision.FungusAlgae when r.Plant is not null => (true, new PlantHit(r.Plant, grams)),
                PlantDecision.NotCounted => (true, null),
                _ => (false, null),
            };
        return category is not null && NonPlantCategories.Contains(category) ? (true, null) : (false, null);
    }

    private static string? UsdaSingleFoodId(Food? food) =>
        food is { Source: FoodSource.UsdaFoundation or FoodSource.UsdaSrLegacy, SourceId: { Length: > 0 } id } ? id : null;

    private static DiaryPlantLine Unclassified(DateOnly date, string name) => new(date, name, ClassificationStatus.Unclassified, []);

}
