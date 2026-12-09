using NutriPlan.Application.Common;
using NutriPlan.Application.Diary;
using NutriPlan.Application.Foods;
using NutriPlan.Application.Recipes;
using NutriPlan.Domain.Diary;
using NutriPlan.Domain.Foods;
using NutriPlan.Domain.Nutrients;

namespace NutriPlan.Application.Tests;

/// <summary>Restaurant items you enter from the chain's own nutrition information: logged per serving, never weighed.</summary>
public class RestaurantItemTests
{
    private readonly InMemoryStore _store = new();
    private FoodService Foods() => new(_store, [], _store);
    private DiaryService Diary() => new(_store, _store, _store, _store, _store, _store);

    private static CreateFoodRequest Request(string? brand = "Five Guys", string? url = "https://www.fiveguys.com/menu/nutrition", string? serving = "burger") =>
        new("Little Cheeseburger", brand, null, 0, serving,
            new Dictionary<int, double> { [NutrientIds.Energy] = 615, [NutrientIds.Protein] = 27, [NutrientIds.Fat] = 32 },
            null, "restaurant", url);

    private async Task<FoodSummaryDto> Create(CreateFoodRequest? r = null) => await Foods().CreateCustomAsync(r ?? Request());

    [Fact]
    public async Task Creating_one_keeps_the_restaurant_the_site_and_per_serving_numbers()
    {
        var dto = await Create();
        Assert.Equal(("Little Cheeseburger", "Five Guys", "serving"), (dto.Name, dto.Brand, dto.BaseUnit));
        Assert.Equal(("restaurant", "fiveguys.com"), (dto.EnteredFrom, dto.SourceSite));
        Assert.NotNull(dto.EnteredAt);
        Assert.Equal(61500, dto.Per100g.Calories, 0); // per 100 servings, as documented on the DTO
        var m = Assert.Single(dto.Measures!);
        Assert.Equal(("burger", 1.0), (m.Unit, m.Base));
        Assert.Equal(NutrientBasis.Serving, _store.Foods.Single().Basis);
    }

    [Theory]
    [InlineData(null, "restaurant")]
    [InlineData("", "restaurant")]
    [InlineData("fiveguys.com", "restaurant:fiveguys.com")]
    [InlineData("http://WWW.FiveGuys.com/x?y=1", "restaurant:fiveguys.com")]
    public void Only_the_site_is_kept_from_the_address(string? url, string expected) =>
        Assert.Equal(expected, FoodService.RestaurantSourceId(url));

    [Theory]
    [InlineData("not a site")]
    [InlineData("javascript:alert(1)")]
    [InlineData("ftp://fiveguys.com")]
    public void A_bad_address_is_refused(string url) =>
        Assert.Throws<ValidationException>(() => FoodService.RestaurantSourceId(url));

    [Fact]
    public async Task The_restaurant_and_calories_are_required_and_values_cannot_be_negative()
    {
        await Assert.ThrowsAsync<ValidationException>(() => Create(Request(brand: " ")));
        var noCalories = Request() with { NutrientsPerServing = new Dictionary<int, double> { [NutrientIds.Protein] = 27 } };
        await Assert.ThrowsAsync<ValidationException>(() => Create(noCalories));
        var negative = Request() with { NutrientsPerServing = new Dictionary<int, double> { [NutrientIds.Energy] = 615, [NutrientIds.Fat] = -1 } };
        await Assert.ThrowsAsync<ValidationException>(() => Create(negative));
        Assert.Empty(_store.Foods);
    }

    [Fact]
    public async Task Unknown_nutrients_stay_unknown()
    {
        var dto = await Create();
        var food = _store.Foods.Single();
        Assert.Null(food.NutrientsFor(1)[NutrientIds.Fiber]); // not entered, so not zero
        Assert.Equal(32, food.NutrientsFor(1)[NutrientIds.Fat]!.Value, 3);
        Assert.Equal("serving", dto.BaseUnit);
    }

    [Fact]
    public async Task Logging_records_servings_and_no_weight()
    {
        var dto = await Create();
        var two = await Diary().LogFoodAsync(new LogFoodRequest(_store.Today, MealSlot.Dinner, dto.Id, null, 2, "burgers"));
        Assert.Null(two.Item.Grams);
        Assert.Equal((2.0, "burgers"), (two.Item.Quantity, two.Item.Unit));
        Assert.Equal(1230, two.Item.Nutrition.Calories, 0);

        var plain = await Diary().LogFoodAsync(new LogFoodRequest(_store.Today, MealSlot.Dinner, dto.Id, null, 1, null));
        Assert.Equal((1.0, "burger", 615.0), (plain.Item.Quantity, plain.Item.Unit, plain.Item.Nutrition.Calories));
    }

    [Fact]
    public async Task Weights_and_typos_are_refused_when_logging()
    {
        var dto = await Create();
        await Assert.ThrowsAsync<ValidationException>(() => Diary().LogFoodAsync(new LogFoodRequest(_store.Today, MealSlot.Lunch, dto.Id, null, 200, "g")));
        await Assert.ThrowsAsync<ValidationException>(() => Diary().LogFoodAsync(new LogFoodRequest(_store.Today, MealSlot.Lunch, dto.Id, null, 60, "burgers")));
        Assert.Empty(_store.Diary);
    }

    [Fact]
    public async Task Changing_the_amount_scales_the_entry_and_never_adds_a_weight()
    {
        var dto = await Create();
        var logged = await Diary().LogFoodAsync(new LogFoodRequest(_store.Today, MealSlot.Dinner, dto.Id, null, 1, "burger"));
        var three = await Diary().UpdateAsync(logged.Id, null, null, null, null, default, amount: 3, unit: "burger");
        Assert.Null(three.Item.Grams);
        Assert.Equal(1845, three.Item.Nutrition.Calories, 0);
        var half = await Diary().UpdateAsync(logged.Id, null, null, null, null, default, amount: 0.5, unit: "serving");
        Assert.Null(half.Item.Grams);
        Assert.Equal(307.5, half.Item.Nutrition.Calories, 0);
        await Assert.ThrowsAsync<ValidationException>(() => Diary().UpdateAsync(logged.Id, null, null, null, null, default, amount: 100, unit: "g"));
        await Assert.ThrowsAsync<ValidationException>(() => Diary().UpdateAsync(logged.Id, null, null, null, null, default, amount: 51, unit: "burger"));
    }

    [Fact]
    public async Task It_cannot_be_a_recipe_ingredient()
    {
        var dto = await Create();
        var recipes = new RecipeService(_store, _store, Foods(), null!, _store);
        var recipe = await recipes.CreateAsync(new SaveRecipeRequest("Burger night", 2, ["1 burger"], null, null, null, null, null));
        var ex = await Assert.ThrowsAsync<ValidationException>(() =>
            recipes.UpdateIngredientAsync(recipe.Summary.Id, 0, new UpdateIngredientRequest(dto.Id, null, 1, "burger", null)));
        Assert.Contains("can't be recipe ingredients", ex.Message);
    }
}
