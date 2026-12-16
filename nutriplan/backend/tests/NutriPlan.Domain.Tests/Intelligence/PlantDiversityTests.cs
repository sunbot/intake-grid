using NutriPlan.Domain.Intelligence;

namespace NutriPlan.Domain.Tests.Intelligence;

/// <summary>The worked examples in docs/nutritional-intelligence/COUNTING_RULES.md section 6, plus the counting properties.</summary>
public class PlantDiversityTests
{
    private static readonly DateOnly Mon = new(2026, 12, 14);
    private static PlantType P(string name, PlantCategory c) => new(name.Replace(' ', '-'), name, c);
    private static readonly PlantType Oat = P("oat", PlantCategory.WholeGrain), Blueberry = P("blueberry", PlantCategory.Fruit),
        Flax = P("flaxseed", PlantCategory.Seed), Broccoli = P("broccoli", PlantCategory.Vegetable), Cauliflower = P("cauliflower", PlantCategory.Vegetable),
        Wheat = P("wheat", PlantCategory.WholeGrain), Strawberry = P("strawberry", PlantCategory.Fruit), Banana = P("banana", PlantCategory.Fruit),
        Spinach = P("spinach", PlantCategory.Vegetable), Carrot = P("carrot", PlantCategory.Vegetable), Potato = P("potato", PlantCategory.Vegetable),
        Onion = P("onion", PlantCategory.Vegetable), Parsley = P("parsley", PlantCategory.Herb), Mushroom = P("mushroom (white)", PlantCategory.Fungus);

    private static DiaryPlantLine Line(string name, params (PlantType T, decimal? G)[] plants) => LineOn(Mon, name, plants);
    private static DiaryPlantLine LineOn(DateOnly d, string name, params (PlantType T, decimal? G)[] plants) =>
        new(d, name, ClassificationStatus.Classified, plants.Select(p => new PlantHit(p.T, p.G)).ToList());
    private static DiaryPlantLine Unknown(string name) => new(Mon, name, ClassificationStatus.Unclassified, []);
    private static DiversityResult Week(params DiaryPlantLine[] lines) => PlantDiversity.Count(lines, Mon, Mon.AddDays(6));

    [Fact]
    public void Oatmeal_with_blueberries_and_flax_counts_three_and_milk_none()
    {
        var r = Week(Line("Oatmeal", (Oat, 40), (Blueberry, 75), (Flax, 10)), Line("Milk"));
        Assert.Equal(3, r.PlantCount);
        Assert.False(r.IsMinimum);
    }

    [Fact]
    public void The_same_oatmeal_on_three_days_still_counts_three()
    {
        var lines = Enumerable.Range(0, 3).Select(i => LineOn(Mon.AddDays(i), "Oatmeal", (Oat, 40), (Blueberry, 75), (Flax, 10))).ToArray();
        var r = Week(lines);
        Assert.Equal(3, r.PlantCount);
        Assert.Equal(3, r.Plants.Single(p => p.Type == Oat).Days.Count);
        Assert.Equal(3, r.DaysLogged);
    }

    [Fact]
    public void Broccoli_and_cauliflower_are_two_types() => Assert.Equal(2, Week(Line("Stir-fry", (Broccoli, 80), (Cauliflower, 80))).PlantCount);

    [Fact]
    public void Refined_foods_are_classified_with_no_plants_and_count_nothing()
    {
        var r = Week(Line("White bread"), Line("White rice"), Line("Sugar"));
        Assert.Equal(0, r.PlantCount);
        Assert.False(r.IsMinimum);   // classified, not unknown
    }

    [Fact]
    public void Whole_wheat_bread_counts_wheat() => Assert.Equal("wheat", Week(Line("Whole wheat bread", (Wheat, 30))).Plants.Single().Type.Name);

    [Fact]
    public void A_smoothie_counts_through_its_ingredients() =>
        Assert.Equal(4, Week(Line("Smoothie", (Blueberry, 50), (Strawberry, 50), (Banana, 60), (Spinach, 20))).PlantCount);

    [Fact]
    public void A_survey_dish_counts_through_its_ingredient_list() =>
        Assert.Equal(3, Week(Line("Chicken stew", (Carrot, 30), (Potato, 60), (Onion, 15))).PlantCount);

    [Fact]
    public void A_pinch_of_parsley_counts_by_default_but_not_with_a_5_gram_threshold()
    {
        var salad = Line("Salad", (Parsley, 2m), (Spinach, 40m));
        Assert.Equal(2, Week(salad).PlantCount);
        var strict = PlantDiversity.Count([salad], Mon, Mon.AddDays(6), new DiversityRules { MinimumGrams = 5 });
        Assert.Equal(1, strict.PlantCount);
        Assert.Equal(["parsley"], strict.BelowThreshold);
    }

    [Fact]
    public void The_threshold_adds_the_days_grams_across_entries()
    {
        var r = PlantDiversity.Count([Line("Soup", (Parsley, 3m)), Line("Salad", (Parsley, 3m))], Mon, Mon, new DiversityRules { MinimumGrams = 5 });
        Assert.Equal(1, r.PlantCount);
        Assert.Empty(r.BelowThreshold);
    }

    [Fact]
    public void Unknown_grams_count_by_default_but_cannot_pass_a_threshold()
    {
        Assert.Equal(1, Week(Line("Herbs", (Parsley, null))).PlantCount);
        Assert.Equal(0, PlantDiversity.Count([Line("Herbs", (Parsley, null))], Mon, Mon, new DiversityRules { MinimumGrams = 1 }).PlantCount);
    }

    [Fact]
    public void A_branded_bar_is_unclassified_and_makes_the_count_a_minimum()
    {
        var r = Week(Line("Oatmeal", (Oat, 40)), Unknown("Granola bar"));
        Assert.Equal(1, r.PlantCount);
        Assert.True(r.IsMinimum);
        Assert.Equal(["Granola bar"], r.Unclassified);
    }

    [Fact]
    public void Mushrooms_are_counted_apart_from_plants()
    {
        var r = Week(Line("Sautéed mushrooms", (Mushroom, 100)));
        Assert.Equal(0, r.PlantCount);
        Assert.Single(r.FungiAndAlgae);
    }

    [Fact]
    public void Entries_outside_the_window_are_ignored()
    {
        var r = PlantDiversity.Count([LineOn(Mon.AddDays(-1), "Oatmeal", (Oat, 40)), LineOn(Mon.AddDays(7), "Smoothie", (Banana, 60))], Mon, Mon.AddDays(6));
        Assert.Equal(0, r.PlantCount);
        Assert.Equal(0, r.DaysLogged);
    }

    [Fact]
    public void Each_plant_shows_the_entries_it_came_from()
    {
        var r = Week(Line("Oatmeal", (Oat, 40), (Blueberry, 30)), Line("Muffin", (Blueberry, 20)));
        Assert.Equal(["Muffin", "Oatmeal"], r.Plants.Single(p => p.Type == Blueberry).From);
        Assert.Equal(1, r.ByCategory[PlantCategory.WholeGrain]);
        Assert.Equal(1, r.ByCategory[PlantCategory.Fruit]);
    }

    [Fact]
    public void Order_of_entries_never_changes_the_result()
    {
        var lines = new[] { Line("A", (Oat, 1)), Line("B", (Blueberry, 2), (Oat, 3)), Unknown("C"), LineOn(Mon.AddDays(2), "D", (Flax, 4)), Line("E", (Mushroom, 5)) };
        var a = Week(lines);
        var b = Week(lines.Reverse().ToArray());
        Assert.Equal(a.Plants.Select(p => (p.Type.Id, string.Join("|", p.From))), b.Plants.Select(p => (p.Type.Id, string.Join("|", p.From))));
        Assert.Equal(a.Unclassified, b.Unclassified);
        Assert.Equal(a.FungiAndAlgae.Count, b.FungiAndAlgae.Count);
    }

    [Fact]
    public void Adding_an_entry_never_lowers_the_count()
    {
        var r = new Random(3);
        var pool = new[] { Oat, Blueberry, Flax, Broccoli, Cauliflower, Wheat, Strawberry, Banana, Spinach, Carrot, Potato, Onion, Parsley, Mushroom };
        var lines = new List<DiaryPlantLine>();
        var last = 0;
        for (var i = 0; i < 200; i++)
        {
            lines.Add(LineOn(Mon.AddDays(r.Next(0, 7)), $"e{i}", (pool[r.Next(pool.Length)], r.Next(1, 100))));
            var n = Week([.. lines]).PlantCount;
            Assert.True(n >= last);
            last = n;
        }
        Assert.True(last <= pool.Count(p => p.IsPlant));
    }

    [Fact]
    public void Invalid_input_is_refused()
    {
        Assert.Throws<ArgumentException>(() => PlantDiversity.Count([], Mon, Mon.AddDays(-1)));
        Assert.Throws<ArgumentOutOfRangeException>(() => PlantDiversity.Count([], Mon, Mon, new DiversityRules { MinimumGrams = -1 }));
    }
}
