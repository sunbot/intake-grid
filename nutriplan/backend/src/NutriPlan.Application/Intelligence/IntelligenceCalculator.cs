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

    private sealed record Leaf(string Name, Food? Food, decimal? Grams);

    public EntryAnalysis Analyse(DateOnly date, ItemSnapshot item)
    {
        var leaves = new List<Leaf>();
        switch (item.Kind)
        {
            case ItemKind.Food:
                var food = item.FoodId is { } fid ? foods.GetValueOrDefault(fid) : null;
                leaves.Add(new Leaf(item.Name, food, ToGrams(item.Grams)));
                break;
            case ItemKind.Recipe when item.RecipeId is { } rid && recipes.TryGetValue(rid, out var recipe) && recipe.Servings > 0:
                decimal? fraction = item.RecipeServings is { } s and > 0 ? (decimal)s / (decimal)recipe.Servings : null;
                Expand(recipe, item.Name, fraction, 0, leaves);
                break;
            default:
                leaves.Add(new Leaf(item.Name, null, ToGrams(item.Grams)));
                break;
        }

        var plantLines = new List<DiaryPlantLine>();
        var contributions = Markers.ToDictionary(m => m.Id, _ => new List<Contribution>());
        var notWeighed = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var leaf in leaves)
        {
            plantLines.AddRange(PlantLines(date, leaf));
            var fdc = UsdaSingleFoodId(leaf.Food);
            foreach (var m in Markers)
            {
                if (leaf.Grams is not { } g) continue;
                var value = fdc is null ? MarkerValue.Unknown : reference.Marker(fdc, m.Id);
                contributions[m.Id].Add(MarkerCalculator.Contribute(value, g));
            }
            if (leaf.Grams is null) notWeighed.Add(leaf.Name);
        }
        return new EntryAnalysis(plantLines,
            contributions.ToDictionary(kv => kv.Key, kv => (IReadOnlyList<Contribution>)kv.Value), notWeighed.ToList());
    }

    private void Expand(Recipe recipe, string path, decimal? fraction, int depth, List<Leaf> leaves)
    {
        if (depth >= MaxRecipeDepth) { leaves.Add(new Leaf(path, null, null)); return; }
        foreach (var line in recipe.Ingredients)
        {
            if (line.Status == IngredientMatchStatus.Ignored) continue;
            var name = $"{path}: {(line.IsRecipe ? line.RecipeName : line.FoodName) ?? line.FoodText}";
            if (!line.CountsTowardNutrition) { leaves.Add(new Leaf(name, null, null)); continue; }
            if (line.IsRecipe)
            {
                if (!recipes.TryGetValue(line.RecipeId!.Value, out var sub) || sub.Servings <= 0) { leaves.Add(new Leaf(name, null, null)); continue; }
                decimal? subFraction = fraction is { } f ? f * (decimal)line.Servings!.Value / (decimal)sub.Servings : null;
                Expand(sub, name, subFraction, depth + 1, leaves);
                continue;
            }
            var food = foods.GetValueOrDefault(line.FoodId!.Value);
            leaves.Add(new Leaf(name, food, fraction is { } fr && ToGrams(line.Grams) is { } lg ? lg * fr : null));
        }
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
            decimal? share = grams is { } g ? ing.Grams * g / total : null;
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

    private static decimal? ToGrams(double? grams) =>
        grams is { } g && double.IsFinite(g) && g >= 0 ? Math.Round((decimal)g, 4) : null;
}
