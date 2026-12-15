using NutriPlan.Application.Intelligence;
using NutriPlan.Domain.Diary;
using NutriPlan.Domain.Foods;
using NutriPlan.Domain.Intelligence;
using NutriPlan.Domain.Nutrients;
using NutriPlan.Domain.Recipes;

namespace NutriPlan.Application.Tests;

/// <summary>
/// Plant variety and omega-3 from the diary (docs/nutritional-intelligence/COUNTING_RULES.md): traced through foods, recipes
/// and USDA dish ingredient lists; anything untraceable is unclassified or unknown, never "no plants" or zero.
/// </summary>
public class IntelligenceTests
{
    private sealed class FakeReference : INutritionReference
    {
        public Dictionary<string, ReferenceFood> Foods { get; } = [];
        public Dictionary<string, List<DishIngredient>> Dishes { get; } = [];
        public Dictionary<(string, string), MarkerValue> Values { get; } = [];
        public ReferenceInfo Info { get; } = new("test", "DRAFT", new Dictionary<string, string> { ["sr_legacy"] = "SR-2018" });
        public ReferenceFood? Food(string fdcId) => Foods.GetValueOrDefault(fdcId);
        public IReadOnlyList<DishIngredient> DishIngredients(string dishFdcId) => Dishes.GetValueOrDefault(dishFdcId) ?? [];
        public MarkerValue Marker(string fdcId, string marker) => Values.GetValueOrDefault((fdcId, marker)) ?? MarkerValue.Unknown;
    }

    private static readonly PlantType Blueberry = new("blueberry", "blueberry", PlantCategory.Fruit);
    private static readonly PlantType Oat = new("oat", "oat", PlantCategory.WholeGrain);
    private static readonly PlantType Onion = new("onion", "onion", PlantCategory.Vegetable);
    private static readonly PlantType Shiitake = new("mushroom-shiitake", "mushroom (shiitake)", PlantCategory.Fungus);
    private static readonly Provenance Sr = new("USDA FoodData Central", null, "SR-2018", "USDA derivation A");

    private readonly InMemoryStore _store = new(); // Today = Wed 18 Nov 2026
    private readonly FakeReference _ref = new();

    public IntelligenceTests()
    {
        Plant("1", "Blueberries, raw", PlantDecision.Count, Blueberry);
        Plant("2", "Oats", PlantDecision.Count, Oat);
        Plant("3", "Onions, raw", PlantDecision.Count, Onion);
        Plant("4", "Mushrooms, shiitake, raw", PlantDecision.FungusAlgae, Shiitake);
        Plant("5", "Orange juice, raw", PlantDecision.NotCounted, null);
        Plant("6", "Fruit salad, canned", PlantDecision.Mixed, null);
        _ref.Values[("10", "epa")] = MarkerValue.Measured(0.862m, CompositionUnit.Gram, Sr);
        _ref.Values[("10", "dha")] = MarkerValue.Measured(1.104m, CompositionUnit.Gram, Sr);
        _ref.Values[("10", "ala")] = MarkerValue.Imputed(0.1m, CompositionUnit.Gram, Sr);
        _ref.Values[("2", "epa")] = MarkerValue.AssumedZero(CompositionUnit.Gram, Sr);
    }

    private void Plant(string fdc, string name, PlantDecision d, PlantType? t) =>
        _ref.Foods[fdc] = new ReferenceFood(fdc, "SR Legacy", name, "x", d, t, "high", "test");

    private Food Usda(string name, string fdc, string? category = null, FoodSource source = FoodSource.UsdaSrLegacy)
    {
        var f = new Food(name, source, new NutrientProfile(new Dictionary<int, double> { [NutrientIds.Energy] = 100 }), sourceId: fdc, category: category);
        _store.Foods.Add(f);
        return f;
    }

    private void Log(Food f, double? grams, int daysAgo = 1)
    {
        var item = grams is { } g ? ItemSnapshot.ForFood(f.Id, f.Name, g, f.NutrientsPer100g)
            : ItemSnapshot.ForVolumeFood(f.Id, f.Name, 250, f.NutrientsPer100g);
        _store.Diary.Add(new DiaryEntry(_store.Today.AddDays(-daysAgo), MealSlot.Lunch, item));
    }

    private void LogRecipe(Recipe r, double servings, int daysAgo = 1) =>
        _store.Diary.Add(new DiaryEntry(_store.Today.AddDays(-daysAgo), MealSlot.Dinner,
            new ItemSnapshot(ItemKind.Recipe, null, r.Id, r.Name, servings, "serving", null, NutrientProfile.Empty) { Servings = servings }));

    private static RecipeIngredient FoodLine(int pos, Food f, double grams)
    {
        var i = new RecipeIngredient { Position = pos, FoodText = f.Name, Status = IngredientMatchStatus.Confirmed };
        i.UseFood(f.Id, f.Name, grams);
        return i;
    }

    private Recipe AddRecipe(string name, double servings, params RecipeIngredient[] lines)
    {
        var r = new Recipe(name, servings);
        r.ReplaceIngredients(lines);
        _store.Recipes.Add(r);
        return r;
    }

    private Task<IntelligenceWeekDto> Week() => new IntelligenceService(_store, _store, _store, _ref, _store).GetWeekAsync(null);

    [Fact]
    public async Task Distinct_plants_count_once_across_the_week_and_fungi_are_kept_apart()
    {
        var blue = Usda("Blueberries, raw", "1");
        Log(blue, 50, 1);
        Log(blue, 80, 3);
        Log(Usda("Oats", "2"), 40);
        Log(Usda("Mushrooms, shiitake, raw", "4"), 30);

        var w = await Week();
        Assert.Equal(2, w.PlantCount);
        Assert.False(w.IsMinimum);
        Assert.Equal(["blueberry", "oat"], w.Plants.Select(p => p.Id).Order());
        Assert.Equal(2, w.Plants.Single(p => p.Id == "blueberry").Days.Count);
        Assert.Equal("mushroom (shiitake)", Assert.Single(w.FungiAndAlgae).Name);
        Assert.Equal(1, w.ByCategory["wholeGrain"]);
        Assert.Equal(_store.Today.AddDays(-6), w.From);
        Assert.Equal(_store.Today, w.To);
        Assert.Equal("DRAFT", w.Status);
    }

    [Fact]
    public async Task Only_the_last_seven_days_are_counted()
    {
        Log(Usda("Blueberries, raw", "1"), 50, 7);
        Assert.Equal(0, (await Week()).PlantCount);
    }

    [Fact]
    public async Task Juice_is_classified_as_no_plant_but_mixed_and_user_foods_make_the_count_a_minimum()
    {
        Log(Usda("Orange juice, raw", "5"), 240);
        var w1 = await Week();
        Assert.Equal(0, w1.PlantCount);
        Assert.False(w1.IsMinimum);
        Assert.Empty(w1.Unclassified);

        Log(Usda("Fruit salad, canned", "6"), 100);
        Log(new Food("Grandma's granola", FoodSource.User, NutrientProfile.Empty).Also(_store.Foods.Add), 50);
        var w2 = await Week();
        Assert.True(w2.IsMinimum);
        Assert.Equal(["Fruit salad, canned", "Grandma's granola"], w2.Unclassified);
    }

    [Fact]
    public async Task A_food_outside_the_mapping_is_no_plant_only_in_animal_fat_or_drink_categories()
    {
        Log(Usda("Chicken breast, roasted", "900", "Poultry Products"), 120);
        Assert.False((await Week()).IsMinimum);

        Log(Usda("Crackers, wheat", "901", "Baked Products"), 30);
        var w = await Week();
        Assert.True(w.IsMinimum);
        Assert.Equal(["Crackers, wheat"], w.Unclassified);
    }

    [Fact]
    public async Task A_recipe_counts_its_plants_and_unmatched_lines_make_it_a_minimum()
    {
        var onion = Usda("Onions, raw", "3");
        var oats = Usda("Oats", "2");
        var unmatched = new RecipeIngredient { Position = 3, FoodText = "secret spice", Status = IngredientMatchStatus.Unmatched };
        var salt = new RecipeIngredient { Position = 4, FoodText = "salt to taste", Status = IngredientMatchStatus.Ignored };
        LogRecipe(AddRecipe("Savory oats", 4, FoodLine(1, onion, 100), FoodLine(2, oats, 200), unmatched, salt), 1);

        var w = await Week();
        Assert.Equal(["oat", "onion"], w.Plants.Select(p => p.Id).Order());
        Assert.Equal(["Savory oats: secret spice"], w.Unclassified);
        Assert.Contains("Savory oats: secret spice", w.NotWeighed);
    }

    [Fact]
    public async Task Nested_recipes_are_followed_and_a_loop_cannot_run_forever()
    {
        var blue = Usda("Blueberries, raw", "1");
        var compote = AddRecipe("Compote", 2, FoodLine(1, blue, 300));
        var line = new RecipeIngredient { Position = 1, FoodText = "Compote", Status = IngredientMatchStatus.Confirmed };
        line.UseRecipe(compote.Id, "Compote", 1, null);
        LogRecipe(AddRecipe("Parfait", 1, line), 1);

        Assert.Equal("blueberry", Assert.Single((await Week()).Plants).Id);

        // A loop (refused by RecipeGraph when saving, but never trust stored data): stops at the depth guard.
        var a = new Recipe("A", 1); var b = new Recipe("B", 1);
        var toB = new RecipeIngredient { Position = 1, FoodText = "B", Status = IngredientMatchStatus.Confirmed }; toB.UseRecipe(b.Id, "B", 1, null);
        var toA = new RecipeIngredient { Position = 1, FoodText = "A", Status = IngredientMatchStatus.Confirmed }; toA.UseRecipe(a.Id, "A", 1, null);
        a.ReplaceIngredients([toB]); b.ReplaceIngredients([toA]);
        _store.Recipes.AddRange([a, b]);
        LogRecipe(a, 1);
        var w = await Week();
        Assert.True(w.IsMinimum);
    }

    [Fact]
    public async Task A_survey_dish_counts_through_its_usda_ingredients_and_flags_the_ones_it_cannot_classify()
    {
        _ref.Dishes["700"] = [new("1", null, 60, "Fruits and Fruit Juices", "Blueberries"), new(null, "710", 30, "", "Oatmeal, NFS"),
                              new("800", null, 10, "Dairy and Egg Products", "Milk"), new("801", null, 5, "Sweets", "Sugar"),
                              new(null, null, 0.1m, "Nutrient added as ingredient", "Iron as ingredient")];
        _ref.Dishes["710"] = [new("2", null, 40, "Cereal Grains and Pasta", "Oats")];
        Log(Usda("Oatmeal with blueberries", "700", source: FoodSource.UsdaSurvey), 210);

        var w = await Week();
        Assert.Equal(["blueberry", "oat"], w.Plants.Select(p => p.Id).Order());
        Assert.True(w.IsMinimum);
        Assert.Equal(["Oatmeal with blueberries (some ingredients)"], w.Unclassified);
    }

    [Fact]
    public async Task Omega3_totals_keep_measured_imputed_and_unknown_apart()
    {
        Log(Usda("Salmon, Atlantic, farmed, cooked", "10", "Finfish and Shellfish Products"), 100);
        Log(Usda("Oats", "2"), 50);
        Log(Usda("Crackers, wheat", "901", "Baked Products"), 50);

        var w = await Week();
        var epa = w.Markers.Single(m => m.Id == "epa");
        Assert.Equal("mg", epa.Unit);
        Assert.Equal(862m, epa.Measured);          // 0.862 g/100 g × 100 g
        Assert.Equal(862m, epa.LowerBound);
        Assert.Equal(200m, epa.WeighedGrams);
        Assert.Equal(0.5m, epa.Coverage);          // only salmon has a measured value; oats carry an assumed zero, crackers nothing
        Assert.Equal(0.25m, epa.UnknownShare);
        Assert.Equal(0.25m, epa.LowConfidenceShare);
        Assert.Contains(epa.Warnings, x => x.Code == "unknown");
        Assert.Contains(epa.Warnings, x => x.Code == "assumed-zero");
        Assert.Equal(["SR-2018"], epa.Sources);

        var ala = w.Markers.Single(m => m.Id == "ala");
        Assert.Equal("g", ala.Unit);
        Assert.Equal(0m, ala.Measured);
        Assert.Equal(0.1m, ala.Imputed);           // copied by USDA from a similar food: never added to the lower bound
        Assert.Equal(0m, ala.LowerBound);
    }

    [Fact]
    public async Task Entries_without_a_gram_weight_are_listed_as_not_weighed_not_counted_as_zero()
    {
        Log(Usda("Salmon, Atlantic, farmed, cooked", "10"), null);
        var w = await Week();
        var epa = w.Markers.Single(m => m.Id == "epa");
        Assert.Equal(0m, epa.WeighedGrams);
        Assert.Null(epa.Coverage);
        Assert.Equal(["Salmon, Atlantic, farmed, cooked"], w.NotWeighed);
    }

    [Fact]
    public async Task Recipe_portions_scale_ingredient_grams_for_markers()
    {
        var salmon = Usda("Salmon, Atlantic, farmed, cooked", "10");
        LogRecipe(AddRecipe("Salmon bowls", 4, FoodLine(1, salmon, 400)), 0.5);
        var epa = (await Week()).Markers.Single(m => m.Id == "epa");
        Assert.Equal(50m, epa.WeighedGrams);       // 400 g / 4 servings × 0.5
        Assert.Equal(431m, epa.Measured);
    }
}

internal static class TestExtensions
{
    public static T Also<T>(this T value, Action<T> action) { action(value); return value; }
}
