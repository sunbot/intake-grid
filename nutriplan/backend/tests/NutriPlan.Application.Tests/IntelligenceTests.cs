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

    // ---- PR #107 review: findings 3, 8 and 9 -----------------------------------------------------------------------

    [Fact]
    public async Task An_empty_recipe_still_counts_its_day_and_is_reported_as_unresolved()
    {
        LogRecipe(AddRecipe("Empty soup", 2), 1, daysAgo: 2);
        var ignoredOnly = new RecipeIngredient { Position = 1, FoodText = "water", Status = IngredientMatchStatus.Ignored };
        LogRecipe(AddRecipe("Just water", 1, ignoredOnly), 1, daysAgo: 3);

        var w = await Week();
        Assert.Equal(2, w.DaysLogged);
        Assert.True(w.IsMinimum);
        Assert.Contains("Empty soup (no ingredients to count)", w.Unclassified);
        Assert.Contains("Just water (no ingredients to count)", w.Unclassified);
    }

    [Fact]
    public async Task An_empty_nested_recipe_is_unresolved_while_the_rest_still_counts()
    {
        var empty = AddRecipe("Dressing", 1);
        var line = new RecipeIngredient { Position = 2, FoodText = "Dressing", Status = IngredientMatchStatus.Confirmed };
        line.UseRecipe(empty.Id, "Dressing", 1, null);
        var salt = new RecipeIngredient { Position = 3, FoodText = "salt", Status = IngredientMatchStatus.Ignored };
        LogRecipe(AddRecipe("Salad", 1, FoodLine(1, Usda("Onions, raw", "3"), 50), line, salt), 1);

        var w = await Week();
        Assert.Equal("onion", Assert.Single(w.Plants).Id);
        Assert.Equal(["Salad: Dressing (no ingredients to count)"], w.Unclassified);   // the ignored salt line is not reported
    }

    /// <summary>Each recipe uses the next one five times, nine levels deep: 5^9 ≈ 1.95 million leaves if followed naively.</summary>
    [Fact]
    public async Task High_fan_out_recipe_graphs_are_bounded_and_reported_as_partial()
    {
        var bottom = AddRecipe("Level 9", 1, FoodLine(1, Usda("Oats", "2"), 10));
        var current = bottom;
        for (var level = 8; level >= 0; level--)
        {
            var lines = Enumerable.Range(1, 5).Select(i =>
            {
                var l = new RecipeIngredient { Position = i, FoodText = current.Name, Status = IngredientMatchStatus.Confirmed };
                l.UseRecipe(current.Id, current.Name, 1, null);
                return l;
            }).ToArray();
            current = AddRecipe($"Level {level}", 1, lines);
        }
        LogRecipe(current, 1);
        Log(Usda("Blueberries, raw", "1"), 50);

        var sw = System.Diagnostics.Stopwatch.StartNew();
        var w = await Week();
        Assert.True(sw.Elapsed < TimeSpan.FromSeconds(5), $"took {sw.Elapsed}");
        Assert.True(w.IsMinimum);
        Assert.Contains(w.Unclassified, u => u.EndsWith("(too many nested ingredients to follow)"));
        Assert.Contains(w.Plants, p => p.Id == "blueberry");                             // the rest of the week is intact
    }

    [Fact]
    public async Task A_shared_sub_recipe_used_twice_counts_both_portions()
    {
        var salmon = Usda("Salmon, Atlantic, farmed, cooked", "10");
        var fish = AddRecipe("Fish", 2, FoodLine(1, salmon, 200));                       // 100 g per serving
        RecipeIngredient Use(int pos) { var l = new RecipeIngredient { Position = pos, FoodText = "Fish", Status = IngredientMatchStatus.Confirmed }; l.UseRecipe(fish.Id, "Fish", 1, null); return l; }
        LogRecipe(AddRecipe("Double fish", 1, Use(1), Use(2)), 1);
        Assert.Equal(200m, (await Week()).Markers.Single(m => m.Id == "epa").WeighedGrams);
    }

    [Theory]
    [InlineData(1e-30)]   // positive, but zero once converted to decimal
    [InlineData(1e30)]    // beyond decimal's range
    [InlineData(5e6)]     // five tonnes: not a plausible portion
    public async Task An_unusable_amount_is_named_and_the_rest_of_the_week_survives(double grams)
    {
        Log(Usda("Oats", "2"), grams);
        Log(Usda("Blueberries, raw", "1"), 50);
        var w = await Week();
        Assert.Contains("Oats (amount not usable)", w.NotWeighed);
        Assert.Contains(w.Plants, p => p.Id == "blueberry");
    }

    [Fact]
    public async Task An_enormous_recipe_portion_does_not_lose_the_week()
    {
        LogRecipe(AddRecipe("Oat bowl", 1, FoodLine(1, Usda("Oats", "2"), 40)), 1e300);
        Log(Usda("Blueberries, raw", "1"), 50);
        var w = await Week();
        Assert.Contains(w.Plants, p => p.Id == "blueberry");
        Assert.Contains("Oat bowl (amount not usable)", w.NotWeighed);
    }

    // ---- PR #107 review: findings 1 and 4 (completeness decided on the server, from exact grams) -------------------

    private async Task<MarkerSummaryDto> Epa() => (await Week()).Markers.Single(m => m.Id == "epa");

    [Fact]
    public async Task No_entries_means_nothing_logged() => Assert.Equal("nothingLogged", (await Epa()).Status);

    [Fact]
    public async Task Only_unweighed_entries_are_unknown_with_a_reason()
    {
        Log(Usda("Salmon, Atlantic, farmed, cooked", "10"), null);
        var epa = await Epa();
        Assert.Equal("unknown", epa.Status);
        Assert.Contains("not-weighed", epa.Reasons!);
    }

    [Theory]
    [InlineData("assumed-zero")]
    [InlineData("imputed-zero")]
    [InlineData("unspecified")]
    [InlineData("no-record")]
    public async Task Only_unreliable_values_are_unknown_never_a_zero_total(string kind)
    {
        _ref.Values[("20", "epa")] = kind switch
        {
            "assumed-zero" => MarkerValue.AssumedZero(CompositionUnit.Gram, Sr),
            "imputed-zero" => MarkerValue.Imputed(0m, CompositionUnit.Gram, Sr),
            "unspecified" => MarkerValue.Unspecified(0.021m, CompositionUnit.Gram, Sr),
            _ => MarkerValue.Unknown,
        };
        Log(Usda("Some food", "20", "Finfish and Shellfish Products"), 100);
        var epa = await Epa();
        Assert.Equal("unknown", epa.Status);
        Assert.Equal(0m, epa.ReliableGrams);
        Assert.Equal(0m, epa.LowerBound);
        if (kind == "unspecified") Assert.Equal(21m, epa.Unspecified);   // kept for audit, not added: 0.021 g × 100 g / 100 = 21 mg
    }

    [Fact]
    public async Task A_genuine_measured_zero_is_a_known_zero()
    {
        _ref.Values[("21", "epa")] = MarkerValue.MeasuredZero(CompositionUnit.Gram, Sr);
        Log(Usda("Measured food", "21", "Dairy and Egg Products"), 100);
        var epa = await Epa();
        Assert.Equal("complete", epa.Status);
        Assert.Equal(0m, epa.LowerBound);
    }

    [Fact]
    public async Task Salmon_plus_an_imputed_food_is_partial_with_the_exact_known_amount()
    {
        _ref.Values[("22", "epa")] = MarkerValue.Imputed(0.5m, CompositionUnit.Gram, Sr);
        Log(Usda("Salmon, Atlantic, farmed, cooked", "10"), 85);
        Log(Usda("Similar fish", "22"), 100);
        var epa = await Epa();
        Assert.Equal("partial", epa.Status);
        Assert.Equal(732.7m, epa.LowerBound);       // 0.862 g/100 g × 85 g = 0.7327 g = 732.7 mg, unrounded
        Assert.Equal(500m, epa.Imputed);            // kept apart
        Assert.Contains("imputed", epa.Reasons!);
    }

    [Theory]
    [InlineData("unknown")]
    [InlineData("assumed-zero")]
    [InlineData("not-weighed")]
    public async Task A_reliable_value_plus_a_gap_is_at_least_the_supported_amount(string gap)
    {
        Log(Usda("Salmon, Atlantic, farmed, cooked", "10"), 85);
        if (gap == "unknown") Log(Usda("Crackers, wheat", "901", "Baked Products"), 50);
        if (gap == "assumed-zero") Log(Usda("Oats", "2"), 50);
        if (gap == "not-weighed") Log(Usda("Salmon, Atlantic, farmed, cooked", "10"), null);
        var epa = await Epa();
        Assert.Equal("partial", epa.Status);
        Assert.Equal(732.7m, epa.LowerBound);
        Assert.Contains(gap, epa.Reasons!);
    }

    [Fact]
    public async Task A_tiny_gap_never_rounds_to_complete_coverage()
    {
        Log(Usda("Salmon, Atlantic, farmed, cooked", "10"), 3000);
        Log(Usda("Crackers, wheat", "901", "Baked Products"), 0.1);
        var epa = await Epa();
        Assert.Equal("partial", epa.Status);
        Assert.True(epa.Coverage < 1m, $"coverage {epa.Coverage}");
        Assert.True(epa.UnknownShare > 0m);
    }

    [Fact]
    public async Task Small_amounts_survive_the_api()
    {
        _ref.Values[("23", "epa")] = MarkerValue.Measured(0.002m, CompositionUnit.Gram, Sr);
        _ref.Values[("23", "ala")] = MarkerValue.Measured(0.0005m, CompositionUnit.Gram, Sr);
        Log(Usda("Trace food", "23", "Finfish and Shellfish Products"), 10);
        var w = await Week();
        Assert.Equal(0.2m, w.Markers.Single(m => m.Id == "epa").LowerBound);     // 0.002 g × 10 / 100 = 0.0002 g = 0.2 mg
        Assert.Equal(0.00005m, w.Markers.Single(m => m.Id == "ala").LowerBound); // 0.0005 × 10 / 100 = 0.00005 g
    }

    [Fact]
    public async Task A_tiny_lower_bound_is_returned_exactly_never_rounded_up()
    {
        // Review of #108: 0.05 g at 0.001 g ALA/100 g = 0.0000005 g; 6-place rounding returned 0.000001 g (double the support).
        _ref.Values[("24", "ala")] = MarkerValue.Measured(0.001m, CompositionUnit.Gram, Sr);
        Log(Usda("Trace seed", "24", "Nut and Seed Products"), 0.05);
        Log(Usda("Crackers, wheat", "901", "Baked Products"), 50);
        var ala = (await Week()).Markers.Single(m => m.Id == "ala");
        Assert.Equal("partial", ala.Status);
        Assert.Equal(0.0000005m, ala.LowerBound);
    }

    [Fact]
    public async Task A_nested_portion_below_decimal_precision_keeps_its_plants_and_is_never_complete()
    {
        // Review of #108: five links of 0.0001 of a 500-serving recipe made the oats' grams exactly 0 before any guard ran,
        // so the week showed no plants, nothing unresolved and complete EPA.
        var current = AddRecipe("Level 5", 500, FoodLine(1, Usda("Oats", "2"), 40));
        for (var level = 4; level >= 0; level--)
        {
            var l = new RecipeIngredient { Position = 1, FoodText = current.Name, Status = IngredientMatchStatus.Confirmed };
            l.UseRecipe(current.Id, current.Name, 0.0001, null);
            current = AddRecipe($"Level {level}", level == 0 ? 1 : 500, l);
        }
        LogRecipe(current, 1);
        Log(Usda("Salmon, Atlantic, farmed, cooked", "10"), 85);
        var w = await Week();
        var oat = Assert.Single(w.Plants, p => p.Id == "oat");
        Assert.True(oat.SomeGramsUnknown);
        Assert.Contains(w.NotWeighed, n => n.EndsWith("(amount not usable)"));
        Assert.Equal("partial", w.Markers.Single(m => m.Id == "epa").Status);
    }

    [Fact]
    public async Task Many_unusable_leaves_stay_cheap_and_are_each_named_once()
    {
        // Review of #108: 20 sub-recipes × 100 lines of 50 kg at 30 servings each made 2,000 unusable leaves, and a prefix
        // search per leaf allocated about 146 MB for one entry.
        var lines = Enumerable.Range(1, 20).Select(i =>
        {
            var sub = AddRecipe($"Bulk {i}", 1, Enumerable.Range(1, 100).Select(j => FoodLine(j, Usda($"Oats {i}-{j}", "2"), 50_000)).ToArray());
            var l = new RecipeIngredient { Position = i, FoodText = sub.Name, Status = IngredientMatchStatus.Confirmed };
            l.UseRecipe(sub.Id, sub.Name, 30, null);
            return l;
        }).ToArray();
        LogRecipe(AddRecipe("Huge batch", 1, lines), 1);
        var before = GC.GetAllocatedBytesForCurrentThread();
        var w = await Week();
        var allocated = GC.GetAllocatedBytesForCurrentThread() - before;
        Assert.True(allocated < 30_000_000, $"allocated {allocated:N0} bytes");
        Assert.Equal(2000, w.NotWeighed.Count(n => n.EndsWith("(amount not usable)")));
        Assert.Equal(2000, w.NotWeighed.Count);                 // never listed a second time as merely unweighed
    }

    [Fact]
    public async Task A_sub_recipe_used_twice_at_a_fraction_gives_hand_calculated_grams()
    {
        // Child: 4 servings, 10 g oats → 2.5 g per serving. Parent: 2 servings, two lines of 1 child serving each.
        // Half a parent serving uses a quarter of each line: 0.25 child servings × 2.5 g = 0.625 g, twice: 1.25 g of oats.
        var child = AddRecipe("Oat crumble", 4, FoodLine(1, Usda("Oats", "2"), 10));
        RecipeIngredient Use(int pos) { var l = new RecipeIngredient { Position = pos, FoodText = child.Name, Status = IngredientMatchStatus.Confirmed }; l.UseRecipe(child.Id, child.Name, 1, null); return l; }
        LogRecipe(AddRecipe("Double crumble", 2, Use(1), Use(2)), 0.5);
        var oat = Assert.Single((await Week()).Plants, p => p.Id == "oat");
        Assert.Equal(1.25m, oat.Grams);
        Assert.False(oat.SomeGramsUnknown);
    }

    [Fact]
    public void Rounding_never_turns_a_gap_into_full_coverage_or_a_positive_value_into_zero()
    {
        Assert.Equal(0.9999999m, IntelligenceService.Share(0.9999999m));
        Assert.Equal(0.0000001m, IntelligenceService.Share(0.0000001m));
        Assert.Equal(0.0000001m, IntelligenceService.Amount(0.0000001m));
        Assert.Equal(732.7123456789m, IntelligenceService.Amount(732.7123456789m));   // amounts are never rounded
        Assert.Equal(0.333333m, IntelligenceService.Share(1m / 3m));
    }
}

internal static class TestExtensions
{
    public static T Also<T>(this T value, Action<T> action) { action(value); return value; }
}
