using NutriPlan.Domain.Foods;
using NutriPlan.Domain.Nutrients;

namespace NutriPlan.Domain.Tests;

/// <summary>USDA's own restaurant foods are labelled for what they are: a chain item frozen in 2018, or a generic estimate.</summary>
public class UsdaRestaurantFoodsTests
{
    private static Food Usda(string name, FoodSource source = FoodSource.UsdaSrLegacy, string? category = null) =>
        new(name, source, new NutrientProfile(new Dictionary<int, double> { [NutrientIds.Energy] = 250 }), sourceId: "1", category: category);

    [Theory]
    [InlineData("McDONALD'S, BIG MAC", "McDonald's")]
    [InlineData("McDONALD'S Bacon Ranch Salad with Crispy Chicken", "McDonald's")]
    [InlineData("CHICK-FIL-A, hash browns", "Chick-fil-A")]
    [InlineData("T.G.I. FRIDAY'S, classic sirloin steak (10 oz)", "TGI Fridays")]
    [InlineData("CARRABBA'S ITALIAN GRILL, lasagne", "Carrabba's Italian Grill")]
    [InlineData("WEND'YS, CLASSIC SINGLE Hamburger, no cheese", "Wendy's")]
    [InlineData("KFC, Fried Chicken, ORIGINAL RECIPE, Breast, meat only, skin and breading removed", "KFC")]
    public void Chain_items_name_their_chain(string name, string chain)
    {
        var f = Usda(name, category: "Fast Foods");
        Assert.Equal(UsdaRestaurantKind.ChainItem, UsdaRestaurantFoods.Classify(f));
        Assert.Equal(chain, UsdaRestaurantFoods.Chain(f));
    }

    [Fact]
    public void A_chain_item_is_recognised_without_a_category()
    {
        // The small development seed has no categories; the chain list alone is enough.
        Assert.Equal(UsdaRestaurantKind.ChainItem, UsdaRestaurantFoods.Classify(Usda("PIZZA HUT 14\" Pepperoni Pizza, Pan Crust")));
    }

    [Theory]
    [InlineData("Restaurant, Chinese, orange chicken", FoodSource.UsdaSrLegacy, "Restaurant Foods")]
    [InlineData("Fast Food, Pizza Chain, 14\" pizza, cheese topping, regular crust", FoodSource.UsdaSrLegacy, "Fast Foods")]
    [InlineData("Fast foods, cheeseburger; single, regular patty, with condiments", FoodSource.UsdaSrLegacy, null)]
    [InlineData("Beverages, coffee, brewed, espresso, restaurant-prepared", FoodSource.UsdaSrLegacy, "Beverages")]
    [InlineData("Hamburger slider, from fast food", FoodSource.UsdaSurvey, "Burgers")]
    [InlineData("Coleslaw, fast food / restaurant", FoodSource.UsdaSurvey, null)]
    [InlineData("Chicken nuggets, from restaurant", FoodSource.UsdaSurvey, null)]
    public void Generic_restaurant_foods_are_estimates(string name, FoodSource source, string? category)
    {
        var f = Usda(name, source, category);
        Assert.Equal(UsdaRestaurantKind.GenericEstimate, UsdaRestaurantFoods.Classify(f));
        Assert.Null(UsdaRestaurantFoods.Chain(f));
    }

    [Theory]
    [InlineData("Beef, New Zealand, imported, knuckle, cooked, fast fried", FoodSource.UsdaSrLegacy)]
    [InlineData("Nutritional drink or shake, ready-to-drink (Slim Fast)", FoodSource.UsdaSurvey)]
    [InlineData("Chicken, broilers or fryers, breast, meat only, raw", FoodSource.UsdaSrLegacy)]
    [InlineData("SILK Plain, soymilk", FoodSource.UsdaSrLegacy)]
    [InlineData("Subway sandwich bread, homemade", FoodSource.UsdaSurvey)]
    public void Other_usda_foods_are_not_restaurant_foods(string name, FoodSource source) =>
        Assert.Equal(UsdaRestaurantKind.None, UsdaRestaurantFoods.Classify(Usda(name, source)));

    [Theory]
    [InlineData(FoodSource.UsdaBranded)]
    [InlineData(FoodSource.User)]
    [InlineData(FoodSource.OpenFoodFacts)]
    public void Only_usda_generic_data_is_labelled(FoodSource source)
    {
        // A branded product or your own food that happens to mention a chain or "restaurant" keeps its own source label.
        var f = Usda("McDONALD'S, BIG MAC", source);
        Assert.Equal(UsdaRestaurantKind.None, UsdaRestaurantFoods.Classify(f));
        Assert.Null(UsdaRestaurantFoods.Chain(f));
    }

    [Fact]
    public void Your_restaurant_item_is_not_a_usda_one()
    {
        var mine = Food.RestaurantItem("Big Mac", "McDonald's", new NutrientProfile(new Dictionary<int, double> { [NutrientIds.Energy] = 590 }), "burger", "restaurant");
        Assert.Equal(UsdaRestaurantKind.None, UsdaRestaurantFoods.Classify(mine));
    }

    [Theory]
    [InlineData("chick fil a sandwich", "chick-fil-a sandwich")]
    [InlineData("Chickfila nuggets", "chick-fil-a nuggets")]
    [InlineData("chick-fil-a", "chick-fil-a")]
    [InlineData("tgi fridays steak", "fridays steak")]
    [InlineData("TGIF", "fridays")]
    [InlineData("T.G.I. Friday's", "fridays")]
    [InlineData("kentucky fried chicken breast", "kfc breast")]
    [InlineData("mcdonalds big mac", "mcdonalds big mac")]
    [InlineData("fried chicken", "fried chicken")]
    [InlineData("chickpeas", "chickpeas")]
    public void Chain_names_are_rewritten_to_usda_spelling(string query, string expected) =>
        Assert.Equal(expected, UsdaRestaurantFoods.WithChainSpellings(query));
}
