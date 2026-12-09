using NutriPlan.Domain.Foods;
using NutriPlan.Domain.Nutrients;
using NutriPlan.Domain.Units;

namespace NutriPlan.Domain.Tests;

/// <summary>A restaurant item is counted per serving: it is never given a weight or a volume, and never converted to one.</summary>
public class RestaurantItemTests
{
    private static NutrientProfile PerItem(double kcal, double protein) =>
        new(new Dictionary<int, double> { [NutrientIds.Energy] = kcal, [NutrientIds.Protein] = protein });

    private static Food Burger() => Food.RestaurantItem("Little Cheeseburger", "Five Guys", PerItem(615, 27), "Burger", "restaurant:fiveguys.com");

    [Fact]
    public void It_is_stored_per_serving_with_no_weight()
    {
        var f = Burger();
        Assert.Equal(NutrientBasis.Serving, f.Basis);
        Assert.Equal("serving", f.BaseUnit);
        Assert.False(f.HasMass);
        Assert.False(f.IsVolume);
        Assert.Equal("Five Guys", f.Brand);
        Assert.Equal(FoodSource.User, f.Source);
        var portion = Assert.Single(f.Portions);
        Assert.Equal(("burger", 1.0), (portion.Description, portion.GramWeight));
        Assert.Equal(615, f.NutrientsFor(1).Calories, 3);
        Assert.Equal(1230, f.NutrientsFor(2).Calories, 3);
        Assert.Equal(13.5, f.NutrientsFor(0.5)[NutrientIds.Protein]!.Value, 3);
    }

    [Fact]
    public void Its_only_measure_is_its_own_serving()
    {
        var m = Assert.Single(FoodMeasures.For(Burger()));
        Assert.Equal(("burger", "burgers", 1.0, MeasureKind.Count, true), (m.Unit, m.Plural, m.BasePerUnit, m.Kind, m.Countable));
    }

    [Fact]
    public void A_food_without_a_serving_name_is_counted_in_servings()
    {
        var f = Food.RestaurantItem("Cajun Fries", "Five Guys", PerItem(953, 15), null, null);
        Assert.Equal("serving", Assert.Single(FoodMeasures.For(f)).Unit);
        Assert.Equal(2, QuantityResolver.Resolve(f, 2, "servings").Grams);
    }

    [Fact]
    public void A_multi_word_serving_name_is_offered_and_resolves()
    {
        var f = Food.RestaurantItem("Fries", "Five Guys", PerItem(953, 15), "order of fries", null);
        var m = Assert.Single(FoodMeasures.For(f));
        Assert.Equal("order", m.Unit);
        Assert.Equal(1.5, QuantityResolver.Resolve(f, 1.5, "orders").Grams);
    }

    [Theory]
    [InlineData(2, "burger", 2)]
    [InlineData(2, "burgers", 2)]
    [InlineData(1, null, 1)]
    [InlineData(3, "serving", 3)]
    [InlineData(1, "each", 1)]
    public void Counts_resolve_to_servings(double amount, string? unit, double servings) =>
        Assert.Equal(servings, QuantityResolver.Resolve(Burger(), amount, unit).Grams);

    [Theory]
    [InlineData("g")]
    [InlineData("oz")]
    [InlineData("cup")]
    [InlineData("ml")]
    [InlineData("slice")]
    public void Weights_volumes_and_other_measures_are_refused_not_guessed(string unit)
    {
        var r = QuantityResolver.Resolve(Burger(), 100, unit);
        Assert.Null(r.Grams);
        Assert.Equal(ResolutionMethod.Unresolved, r.Method);
        Assert.Contains("burger", r.Explanation);
    }
}
