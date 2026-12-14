using NutriPlan.Application.Abstractions;
using NutriPlan.Application.Assistant;
using NutriPlan.Application.Common;
using NutriPlan.Application.Diary;
using NutriPlan.Application.Foods;
using NutriPlan.Application.Planning;
using NutriPlan.Domain.Diary;
using NutriPlan.Domain.Foods;
using NutriPlan.Domain.Planning;

namespace NutriPlan.Application.Tests;

/// <summary>Regression tests for the reliability review: Ask parsing, quantity resolution, raw/cooked, plan/diary integrity.</summary>
public class ReliabilityTests
{
    private static readonly Guid Me = Guid.NewGuid();
    private static readonly DateOnly Sat = new(2026, 11, 21);
    private readonly InMemoryStore _store = new();
    private DiaryService Diary() => new(_store, _store, _store, _store, _store, _store);
    private PlanService Plan() => new(_store, _store, _store, Diary(), _store, _store);
    private FoodService Foods() => new(_store, [], _store);

    // ---- Ask: segmentation and meals -------------------------------------------------------------------------

    [Fact]
    public void Spoken_list_without_commas_or_conjunctions_becomes_three_foods_and_no_invented_meal()
    {
        var r = RuleBasedInterpreter.Interpret("I had two pieces of toast two scrambled eggs and a cup of coffee", Sat);
        Assert.Equal(3, r.Items.Count);
        Assert.Equal(2, r.Items[0].Amount);
        Assert.Contains("toast", r.Items[0].FoodQuery);
        Assert.Equal(2, r.Items[1].Amount);
        Assert.Contains("scrambled eggs", r.Items[1].FoodQuery);
        Assert.Equal(1, r.Items[2].Amount);
        Assert.Equal("cup", r.Items[2].Unit);
        Assert.Contains("coffee", r.Items[2].FoodQuery);
        Assert.Null(r.Meal); // no meal was said, so none is guessed by the interpreter (the app applies a default the user can change)
    }

    [Theory]
    [InlineData("2 eggs and toast for breakfast", MealSlot.Breakfast)]
    [InlineData("I had a salad at lunch", MealSlot.Lunch)]
    [InlineData("dinner: 150 g salmon", MealSlot.Dinner)]
    [InlineData("an apple as a snack", MealSlot.Snack)]
    public void Only_an_explicit_meal_reference_sets_the_meal(string text, MealSlot meal) =>
        Assert.Equal(meal, RuleBasedInterpreter.Interpret(text, Sat).Meal);

    [Theory]
    [InlineData("I ate 2 eggs")]
    [InlineData("a banana and a coffee")]
    [InlineData("chicken breast 4 oz")]
    public void No_meal_word_means_no_meal(string text) =>
        Assert.Null(RuleBasedInterpreter.Interpret(text, Sat).Meal);

    [Theory]
    [InlineData("4 oz of chicken breast", 4, "oz", "chicken breast")]
    [InlineData("chicken breast 4 oz", 4, "oz", "chicken breast")]
    [InlineData("chicken breast 4oz", 4, "oz", "chicken breast")]
    [InlineData("half a pound of raw chicken", 0.5, "pound", "chicken")]
    [InlineData("100 g cooked chicken", 100, "g", "cooked chicken")]
    [InlineData("2 slices of toast", 2, "slices", "toast")]
    [InlineData("1 cup coffee", 1, "cup", "coffee")]
    public void Quantity_and_unit_survive_parsing(string text, double amount, string unit, string food)
    {
        var item = Assert.Single(RuleBasedInterpreter.Interpret(text, Sat).Items);
        Assert.Equal(amount, item.Amount);
        Assert.Equal(unit, item.Unit);
        Assert.Contains(food, item.FoodQuery);
    }

    [Fact]
    public void Repeated_quantities_stay_separate_foods()
    {
        var r = RuleBasedInterpreter.Interpret("2 eggs 2 slices of toast 1 cup of coffee 3 strips of bacon", Sat);
        Assert.Equal(4, r.Items.Count);
        Assert.Equal([2d, 2d, 1d, 3d], r.Items.Select(i => i.Amount!.Value));
    }

    [Fact]
    public void Mixed_units_each_keep_their_own()
    {
        var r = RuleBasedInterpreter.Interpret("200 g rice, 1 tbsp olive oil and half a cup of beans", Sat);
        Assert.Equal(["g", "tbsp", "cup"], r.Items.Select(i => i.Unit!));
        Assert.Equal(0.5, r.Items[2].Amount);
    }

    [Fact]
    public void Number_words_larger_than_twelve_are_understood()
    {
        var item = Assert.Single(RuleBasedInterpreter.Interpret("I ate twenty almonds", Sat).Items);
        Assert.Equal(20, item.Amount);
    }

    // ---- ItemNormalizer: protects the Claude path too --------------------------------------------------------

    [Fact]
    public void A_merged_item_from_the_model_is_split_back_into_foods()
    {
        var merged = new InterpretedItem("2 slices of toast 2 scrambled eggs", null, null, null, null, null);
        var result = ItemNormalizer.Normalize([merged]);
        Assert.Equal(2, result.Count);
        Assert.Equal(2, result[0].Amount);
        Assert.Equal(2, result[1].Amount);
    }

    [Fact]
    public void A_quantity_left_in_the_food_text_by_the_model_is_recovered()
    {
        var item = Assert.Single(ItemNormalizer.Normalize([new InterpretedItem("4 oz chicken breast", null, null, null, null, null)]));
        Assert.Equal(4, item.Amount);
        Assert.Equal("oz", item.Unit);
        Assert.DoesNotContain("4", item.FoodQuery);
    }

    [Fact]
    public void A_state_the_model_reports_is_kept_in_the_search_text()
    {
        var item = Assert.Single(ItemNormalizer.Normalize([new InterpretedItem("chicken breast", 100, "g", null, null, "cooked")]));
        Assert.Contains("cooked", item.FoodQuery, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(100, item.Amount);
    }

    [Fact]
    public void Items_that_are_already_right_pass_through_unchanged()
    {
        var item = new InterpretedItem("chicken breast", 4, "oz", null, null, null);
        Assert.Equal(item, Assert.Single(ItemNormalizer.Normalize([item])));
    }

    // ---- Quantities: mass is exact, volume needs the food's own measure --------------------------------------

    [Fact]
    public async Task Four_ounces_of_chicken_breast_is_matched_and_converted_without_asking()
    {
        _store.AddFood("Chicken, broilers or fryers, breast, meat only, raw", 120, 22.5, 0, 2.6);
        var m = (await Foods().MatchAsync("4 oz chicken breast", "chicken breast", 4, "oz", null, 5, default)).Matches[0];
        Assert.Equal(QuantityStatus.Given, m.Quantity.Status);
        Assert.Equal(113.4, m.Quantity.Grams!.Value, 1);
        Assert.NotNull(m.Nutrition);
        Assert.Equal(120 * 1.134, m.Nutrition!.Calories, 0);
    }

    [Fact]
    public async Task Half_a_pound_converts_by_mass_alone()
    {
        _store.AddFood("Chicken, broilers or fryers, breast, meat only, raw", 120, 22.5, 0, 2.6);
        var m = (await Foods().MatchAsync("half a pound of raw chicken breast", "raw chicken breast", 0.5, "pound", null, 5, default)).Matches[0];
        Assert.Equal(226.8, m.Quantity.Grams!.Value, 1);
    }

    [Fact]
    public async Task A_cup_of_a_food_with_no_cup_measure_is_not_invented()
    {
        _store.AddFood("Chicken breast, raw", 120, 22.5, 0, 2.6); // no portions
        var m = (await Foods().MatchAsync("1 cup chicken breast", "chicken breast", 1, "cup", null, 5, default)).Matches[0];
        Assert.Null(m.Quantity.Grams);
        Assert.Null(m.Nutrition);
        Assert.NotEqual(QuantityStatus.Given, m.Quantity.Status);
    }

    [Fact]
    public async Task A_cup_uses_the_foods_own_cup_measure()
    {
        _store.AddFood("Coffee, brewed", 1, 0.1, 0, 0, portions: new FoodPortion("cup", 237));
        var m = (await Foods().MatchAsync("1 cup coffee", "coffee", 1, "cup", null, 5, default)).Matches[0];
        Assert.Equal(237, m.Quantity.Grams!.Value, 0);
        Assert.Equal(QuantityStatus.Given, m.Quantity.Status);
    }

    [Fact]
    public async Task Two_pieces_of_toast_use_the_slice_portion_and_are_labelled_assumed()
    {
        _store.AddFood("Bread, whole wheat, toasted", 293, 9, 54, 4, portions: new FoodPortion("slice", 33));
        var m = (await Foods().MatchAsync("2 pieces of toast", "toast", 2, "pieces", null, 5, default)).Matches[0];
        Assert.Equal(66, m.Quantity.Grams!.Value, 0);
        Assert.Equal(QuantityStatus.Assumed, m.Quantity.Status);
    }

    [Fact]
    public async Task Two_scrambled_eggs_are_two_eggs_not_a_gram_guess()
    {
        _store.AddFood("Egg, whole, cooked, scrambled", 149, 10, 1.6, 11, portions: new FoodPortion("large", 61));
        var m = (await Foods().MatchAsync("2 scrambled eggs", "scrambled eggs", 2, null, null, 5, default)).Matches[0];
        Assert.Equal(122, m.Quantity.Grams!.Value, 0);
    }

    // ---- Raw vs cooked ---------------------------------------------------------------------------------------

    [Fact]
    public async Task A_requested_cooked_state_beats_a_raw_entry_and_the_reverse()
    {
        _store.AddFood("Chicken breast, raw", 120, 22.5, 0, 2.6);
        _store.AddFood("Chicken breast, cooked, roasted", 165, 31, 0, 3.6);
        var cooked = (await Foods().MatchAsync("100 g cooked chicken breast", "cooked chicken breast", 100, "g", null, 5, default)).Matches[0];
        var raw = (await Foods().MatchAsync("100 g raw chicken breast", "raw chicken breast", 100, "g", null, 5, default)).Matches[0];
        Assert.Contains("cooked", cooked.Food.Name);
        Assert.Contains("raw", raw.Food.Name);
        Assert.NotEqual(cooked.Nutrition!.Calories, raw.Nutrition!.Calories); // never silently converted between states
    }

    [Fact]
    public async Task Cooked_staples_are_the_default_when_eating_and_the_assumption_is_stated()
    {
        _store.AddFood("Rice, white, raw", 365, 7, 80, 0.7);
        _store.AddFood("Rice, white, cooked", 130, 2.7, 28, 0.3, portions: new FoodPortion("cup", 158));
        var m = (await Foods().MatchAsync("1 cup rice", "rice", 1, "cup", null, 5, default)).Matches[0];
        Assert.Contains("cooked", m.Food.Name);
        Assert.NotNull(m.Preparation);
        Assert.Equal("Cooked", m.Preparation!.State);
        Assert.Contains("Assumed cooked", m.Preparation.Note);
    }

    [Fact]
    public async Task Dry_rice_stays_dry()
    {
        _store.AddFood("Rice, white, raw", 365, 7, 80, 0.7, portions: new FoodPortion("cup", 185));
        _store.AddFood("Rice, white, cooked", 130, 2.7, 28, 0.3, portions: new FoodPortion("cup", 158));
        var m = (await Foods().MatchAsync("1 cup dry rice", "dry rice", 1, "cup", null, 5, default)).Matches[0];
        Assert.Contains("raw", m.Food.Name);
    }

    [Fact]
    public async Task A_raw_match_offers_the_cooked_counterpart_when_cooking_matters()
    {
        _store.AddFood("Chicken breast, raw", 120, 22.5, 0, 2.6);
        _store.AddFood("Chicken breast, cooked, roasted", 165, 31, 0, 3.6);
        var m = (await Foods().MatchAsync("4 oz chicken breast", "chicken breast", 4, "oz", null, 5, default)).Matches[0];
        Assert.Equal("Raw", m.Preparation!.State);
        Assert.NotNull(m.Preparation.OtherFoodId);
        Assert.Contains("cooked", m.Preparation.Note, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Fruit_gets_no_raw_or_cooked_prompt()
    {
        _store.AddFood("Banana, raw", 89, 1.1, 23, 0.3, portions: new FoodPortion("medium", 118));
        _store.AddFood("Banana, dehydrated, or banana powder", 346, 3.9, 88, 1.8);
        var m = (await Foods().MatchAsync("a banana", "banana", 1, null, null, 5, default)).Matches[0];
        Assert.Null(m.Preparation?.Note);
    }

    [Fact]
    public async Task Recipe_ingredient_matching_does_not_assume_cooked_staples()
    {
        _store.AddFood("Rice, white, raw", 365, 7, 80, 0.7);
        _store.AddFood("Rice, white, cooked", 130, 2.7, 28, 0.3);
        var ranked = await Foods().SearchRankedAsync("rice", 5, default, useHistory: false, assumeCookedStaples: false);
        Assert.Contains("raw", ranked[0].Food.Name);
    }

    // ---- Interpreter diagnostics -----------------------------------------------------------------------------

    private sealed class ThrowingInterpreter : ILanguageInterpreter
    {
        public bool IsAvailable => true;
        public Task<InterpretedRequest> InterpretAsync(string text, DateOnly today, CancellationToken ct = default) => throw new HttpRequestException("secret-looking detail sk-test-123");
    }

    private sealed class DiagnosticFailure : ILanguageInterpreter
    {
        public bool IsAvailable => true;
        public Task<InterpretedRequest> InterpretAsync(string text, DateOnly today, CancellationToken ct = default) =>
            throw new SafeDiagnosticException("Anthropic rejected the request: credit balance is too low.");
    }

    private sealed class MustNotBeCalled : ILanguageInterpreter
    {
        public bool IsAvailable => true;
        public Task<InterpretedRequest> InterpretAsync(string text, DateOnly today, CancellationToken ct = default) => throw new InvalidOperationException("cloud must not be called");
    }

    private static DeviceParse Parse(string intent, params DeviceParseItem[] items) => new(intent, items, null, null, null, null);

    [Fact]
    public async Task A_valid_phone_parse_is_used_without_calling_the_cloud_model()
    {
        _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5, portions: new FoodPortion("large", 50));
        var r = await Assistant(new MustNotBeCalled()).HandleAsync(new AssistantRequest("2 eggs", Sat, DeviceParse:
            Parse("logfood", new DeviceParseItem("egg", 2, "large", null, null, null))));
        Assert.Equal("Device", r.Interpreter);
        Assert.False(r.UsedLanguageModel);
        Assert.Equal("LogFood", r.Intent);
        Assert.Single(r.FoodMatches);
    }

    [Fact]
    public async Task A_phone_parse_without_a_date_gets_it_from_the_rules()
    {
        _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5, portions: new FoodPortion("large", 50));
        var r = await Assistant(new MustNotBeCalled()).HandleAsync(new AssistantRequest("plan 2 eggs for tomorrow", Sat, DeviceParse:
            Parse("PlanMeal", new DeviceParseItem("egg", 2, "large", null, null, null))));
        Assert.Equal("Device", r.Interpreter);
        Assert.Equal(Sat.AddDays(1), r.Date);
    }

    [Theory]
    [InlineData("Unknown")]
    [InlineData("5")]
    [InlineData("DeleteEverything")]
    [InlineData("")]
    public async Task An_unusable_phone_parse_is_ignored_and_the_normal_path_runs(string intent)
    {
        _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5, portions: new FoodPortion("large", 50));
        var r = await Assistant(null).HandleAsync(new AssistantRequest("2 eggs", Sat, DeviceParse:
            Parse(intent, new DeviceParseItem("egg", 2, "large", null, null, null))));
        Assert.Equal("Rules", r.Interpreter);
    }

    [Fact]
    public void Phone_parse_validation_caps_and_cleans_everything()
    {
        var many = Enumerable.Range(0, 30).Select(i => new DeviceParseItem(new string('x', 300), i == 0 ? -5 : 1e9, new string('u', 99), null, null, "medium-rare")).ToArray();
        var v = DeviceParseValidator.Validate(new DeviceParse("LogFood", many, "supper", "tomorrow", "ignored", 99))!;
        Assert.Equal(12, v.Items.Count);
        Assert.All(v.Items, i => { Assert.Equal(100, i.FoodQuery.Length); Assert.Null(i.Amount); Assert.Equal(30, i.Unit!.Length); Assert.Null(i.CookedState); });
        Assert.Null(v.Meal);
        Assert.Null(v.Date);
        Assert.Null(v.Reply);
        Assert.Null(DeviceParseValidator.Validate(new DeviceParse("LogFood", [], null, null, null, null)));
        Assert.Null(DeviceParseValidator.Validate(new DeviceParse("FindRecipes", [], null, null, " ", null)));
        var r = DeviceParseValidator.Validate(new DeviceParse("FindRecipes", [], "dinner", "2026-12-20", "high protein", 99))!;
        Assert.Equal("high protein", r.RecipeQuery);
        Assert.Null(r.RecipeCount);
        Assert.Equal(new DateOnly(2026, 12, 20), r.Date);
        Assert.Equal(NutriPlan.Domain.Diary.MealSlot.Dinner, r.Meal);
    }

    [Fact]
    public async Task A_safe_diagnostic_reason_is_shown_when_claude_fails()
    {
        _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5, portions: new FoodPortion("large", 50));
        var r = await Assistant(new DiagnosticFailure()).HandleAsync(new AssistantRequest("2 eggs", Sat));
        Assert.Equal("RulesFallback", r.Interpreter);
        Assert.Contains("credit balance is too low", r.InterpreterNote);
        Assert.Single(r.FoodMatches);
    }

    private sealed class FakeClaude(InterpretedRequest result) : ILanguageInterpreter
    {
        public bool IsAvailable => true;
        public Task<InterpretedRequest> InterpretAsync(string text, DateOnly today, CancellationToken ct = default) => Task.FromResult(result);
    }

    [Fact]
    public async Task The_response_says_rules_handled_it_when_claude_is_off()
    {
        _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5, portions: new FoodPortion("large", 50));
        var r = await Assistant(null).HandleAsync(new AssistantRequest("2 eggs", Sat));
        Assert.Equal("Rules", r.Interpreter);
        Assert.False(r.UsedLanguageModel);
    }

    [Fact]
    public async Task A_failing_claude_falls_back_to_rules_and_leaks_no_detail()
    {
        _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5, portions: new FoodPortion("large", 50));
        var r = await Assistant(new ThrowingInterpreter()).HandleAsync(new AssistantRequest("2 eggs", Sat));
        Assert.Equal("RulesFallback", r.Interpreter);
        Assert.Single(r.FoodMatches);
        Assert.DoesNotContain("sk-", r.InterpreterNote);
        Assert.DoesNotContain("secret", r.InterpreterNote);
    }

    [Fact]
    public async Task Claude_output_still_gets_its_numbers_from_the_database()
    {
        _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5, portions: new FoodPortion("large", 50));
        var claude = new FakeClaude(new InterpretedRequest(AssistantIntent.LogFood, [new InterpretedItem("eggs", 2, "large", null, null, null)], null, null, null, null, null));
        var r = await Assistant(claude).HandleAsync(new AssistantRequest("two eggs", Sat));
        Assert.Equal("Claude", r.Interpreter);
        Assert.Equal(143, r.FoodMatches[0].Matches[0].Food.Per100g.Calories); // per-100 g straight from the stored food
        Assert.Equal(100, r.FoodMatches[0].Matches[0].Quantity.Grams!.Value, 0);
    }

    [Theory]
    [InlineData("No amount was given, so I logged a donut without a quantity; tell me how many you had and I'll update it.", false)]
    [InlineData("I've added the eggs to breakfast.", false)]
    [InlineData("I'll update it once you tell me how many.", false)]
    [InlineData("Your toast was logged.", false)]
    [InlineData("I assumed a handful of almonds is about 1 oz.", true)]
    [InlineData("How many donuts did you have?", true)]
    [InlineData("Assumed a medium banana.", true)]
    public void A_sentence_that_says_something_was_already_logged_is_never_shown(string reply, bool shown) =>
        Assert.Equal(shown ? reply : null, AssistantService.TruthfulReply(reply));

    [Fact]
    public void No_reply_stays_no_reply() { Assert.Null(AssistantService.TruthfulReply(null)); Assert.Null(AssistantService.TruthfulReply("  ")); }

    [Theory]
    [InlineData("donut", "doughnut")]
    [InlineData("Glazed donuts", "Glazed doughnuts")]
    [InlineData("greek yoghurt", "greek yogurt")]
    [InlineData("omelette", "omelet")]
    [InlineData("egg", "egg whole")]                      // whole-query synonyms still win
    [InlineData("donutella", "donutella")]                // whole words only
    [InlineData("chicken breast", "chicken breast")]
    [InlineData("chick fil a nuggets", "chick-fil-a nuggets")]   // chain names as USDA spells them (R2)
    [InlineData("kentucky fried chicken", "kfc")]
    public void Queries_are_spelled_the_way_USDA_spells_them(string query, string expected) =>
        Assert.Equal(expected, FoodService.AsUsdaSpells(query));

    [Fact]
    public async Task Log_some_donuts_finds_USDAs_doughnuts_and_a_false_claim_from_the_model_is_dropped()
    {
        _store.AddFood("Doughnuts, yeast-leavened, glazed, enriched (includes honey buns)", 403, 6.2, 51, 21, portions: new FoodPortion("medium", 60));
        var claude = new FakeClaude(new InterpretedRequest(AssistantIntent.LogFood, [new InterpretedItem("donut", null, null, null, null, null)], null, null, null, null,
            "No amount was given, so I logged a donut without a quantity; tell me how many you had and I'll update it."));
        var saves = _store.Saves;
        var r = await Assistant(claude).HandleAsync(new AssistantRequest("Log some donuts", Sat));
        Assert.StartsWith("Doughnuts", Assert.Single(r.FoodMatches).Matches[0].Food.Name);
        Assert.DoesNotContain("I logged", r.Reply);
        Assert.Equal("Here's what I found. Check it, then log it.", r.Reply);
        Assert.Equal(saves, _store.Saves);                                  // asking saved nothing
    }

    [Fact]
    public async Task A_food_with_no_match_says_so_plainly_and_that_nothing_was_logged()
    {
        var r = await Assistant(null).HandleAsync(new AssistantRequest("log a florbinzap", Sat));
        Assert.Empty(Assert.Single(r.FoodMatches).Matches);
        Assert.Contains("couldn't find", r.Reply);
        Assert.Contains("Nothing has been logged", r.Reply);

        _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5, portions: new FoodPortion("large", 50));
        var several = await Assistant(null).HandleAsync(new AssistantRequest("2 eggs and a florbinzap", Sat));
        Assert.Contains("I couldn't find \u201cflorbinzap\u201d", several.Reply);          // a list never hides the one that needs a look
    }

    private sealed class CountingIdeas : IRecipeIdeaGenerator
    {
        public bool IsAvailable => true;
        public List<int> Counts { get; } = [];
        public Task<IReadOnlyList<RecipeIdea>> GenerateAsync(string request, int count, string? constraints, CancellationToken ct = default)
        {
            Counts.Add(count);
            return Task.FromResult<IReadOnlyList<RecipeIdea>>([]);
        }
    }

    [Fact]
    public async Task Saved_recipe_search_skips_generation_until_requested()
    {
        SavedRecipe("Lentil curry", 400);
        var generator = new CountingIdeas();
        var service = Assistant(null, generator);
        var result = await service.HandleAsync(new AssistantRequest("lentil curry recipe", Sat));
        Assert.Single(result.SavedRecipes);
        Assert.Empty(generator.Counts);
        Assert.True(result.CanGenerateIdeas);
        await service.HandleAsync(new AssistantRequest("lentil curry recipe", Sat, GenerateIdeas: true));
        await service.HandleAsync(new AssistantRequest("new lentil curry recipes", Sat));
        Assert.Equal(new[] { 2, 2 }, generator.Counts);
    }

    private sealed class OneIdea(RecipeIdea idea) : IRecipeIdeaGenerator
    {
        public bool IsAvailable => true;
        public Task<IReadOnlyList<RecipeIdea>> GenerateAsync(string request, int count, string? constraints, CancellationToken ct = default) => Task.FromResult<IReadOnlyList<RecipeIdea>>([idea]);
    }

    private sealed class FailIfCalled : IRecipeIdeaGenerator
    {
        public bool IsAvailable => true;
        public int Calls;
        public Task<IReadOnlyList<RecipeIdea>> GenerateAsync(string request, int count, string? constraints, CancellationToken ct = default) { Calls++; return Task.FromResult<IReadOnlyList<RecipeIdea>>([]); }
    }

    private void LentilFoods()
    {
        _store.AddFood("Lentils, pink or red, raw", 358, 24, 63, 2.2, portions: new FoodPortion("cup", 192));
        _store.AddFood("Onions, raw", 40, 1.1, 9, 0.1, portions: new FoodPortion("medium", 110));
    }

    [Fact]
    public async Task A_recipe_drafted_on_the_phone_is_priced_from_the_database_and_skips_the_cloud()
    {
        LentilFoods();
        var cloud = new FailIfCalled();
        var draft = new DeviceRecipe("Lentil soup", "Warm.", 4, ["1 cup red lentils", "1 medium onion"], "Simmer.");
        var r = await Assistant(null, cloud).HandleAsync(new AssistantRequest("lentil recipes", Sat, GenerateIdeas: true, DeviceRecipes: [draft]));
        var idea = Assert.Single(r.RecipeIdeas);
        Assert.Equal("Device", idea.Source);
        Assert.Equal(0, cloud.Calls);
        Assert.True(idea.PerServing.Calories > 0);
        Assert.Contains("drafted on this phone", r.Reply);
        Assert.Empty(_store.Recipes);
    }

    [Fact]
    public async Task A_phone_draft_that_matches_too_little_is_dropped_and_the_cloud_is_used()
    {
        LentilFoods();
        var cloud = new OneIdea(new RecipeIdea("Cloud soup", "x", 2, ["1 cup red lentils", "1 medium onion"], "Simmer."));
        var draft = new DeviceRecipe("Mystery", "", 2, ["3 zorbles", "1 cup red lentils", "2 blarg"], "Mix.");
        var r = await Assistant(null, cloud).HandleAsync(new AssistantRequest("lentil recipes", Sat, GenerateIdeas: true, DeviceRecipes: [draft]));
        Assert.Equal("Cloud soup", Assert.Single(r.RecipeIdeas).Name);
        Assert.Equal("Claude", r.RecipeIdeas[0].Source);
    }

    [Fact]
    public async Task A_dropped_phone_draft_with_no_cloud_says_so()
    {
        var draft = new DeviceRecipe("Mystery", "", 2, ["3 zorbles", "2 blarg"], "Mix.");
        var r = await Assistant(null).HandleAsync(new AssistantRequest("soup recipes", Sat, GenerateIdeas: true, DeviceRecipes: [draft]));
        Assert.Empty(r.RecipeIdeas);
        Assert.Contains("didn't match enough", r.Reply);
    }

    [Fact]
    public void Phone_recipe_validation_caps_and_rejects_empty_drafts()
    {
        var long1 = new string('a', 500);
        var many = Enumerable.Range(0, 9).Select(_ => new DeviceRecipe(long1, long1, 9999, Enumerable.Repeat(long1, 80).ToList(), long1 + long1)).ToList();
        var v = DeviceRecipeValidator.Validate(many);
        Assert.Equal(4, v.Count);
        Assert.All(v, r => { Assert.Equal(100, r.Name.Length); Assert.Equal(30, r.Ingredients.Count); Assert.Equal(150, r.Ingredients[0].Length); Assert.Equal(2, r.Servings); });
        Assert.Empty(DeviceRecipeValidator.Validate([new DeviceRecipe("", "", 2, ["1 egg", "1 cup milk"], ""), new DeviceRecipe("One line", "", 2, ["1 egg"], "")]));
        Assert.Empty(DeviceRecipeValidator.Validate(null));
    }

    [Fact]
    public async Task A_recipe_idea_shows_each_line_as_matched_for_review_and_saves_nothing()
    {
        _store.AddFood("Nuts, coconut milk, canned (liquid expressed from grated meat and water)", 197, 2, 2.8, 21.3, portions: new FoodPortion("cup", 226));
        _store.AddFood("Lentils, pink or red, raw", 358, 24, 63, 2.2, portions: new FoodPortion("cup", 192));
        var idea = new RecipeIdea("Lentil curry", "Quick", 4, ["1 cup red lentils", "1 can (13.5 oz) coconut milk", "1 can light coconut milk"], "Simmer.");
        var r = await Assistant(null, new OneIdea(idea)).HandleAsync(new AssistantRequest("lentil curry recipe", Sat));

        var lines = Assert.Single(r.RecipeIdeas).Lines!;
        Assert.Equal(3, lines.Count);
        Assert.Equal("UsdaSrLegacy", lines[1].FoodSource);
        Assert.Equal(754, lines[1].Nutrition!.Calories, 0);          // 382.7 g × 197 kcal/100 g, from the stored food
        Assert.Equal("Unmatched", lines[2].Status);                  // light coconut milk: no USDA entry, not guessed
        Assert.Empty(_store.Recipes);                                // an idea is only priced, never saved
    }

    [Fact]
    public async Task Planning_a_food_offers_only_recipes_named_for_it_not_every_recipe_that_contains_it()
    {
        _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5, portions: new FoodPortion("large", 50));
        var bread = new Domain.Recipes.Recipe("Banana bread", 8);
        bread.SetIngredientLines(["3 bananas", "2 eggs"]);
        _store.Recipes.Add(bread);
        var r = await Assistant(null).HandleAsync(new AssistantRequest("plan eggs for friday dinner", Sat));
        Assert.Equal("PlanMeal", r.Intent);
        Assert.Empty(r.SavedRecipes);                                   // "Banana bread" has eggs, but isn't what was asked for
    }

    private Domain.Recipes.Recipe SavedRecipe(string name, double kcalPerServing)
    {
        var recipe = new Domain.Recipes.Recipe(name, 4);
        recipe.ApplyNutrition(new Domain.Recipes.RecipeNutrition(Domain.Nutrients.NutrientProfile.Empty,
            new Domain.Nutrients.NutrientProfile(new Dictionary<int, double> { [Domain.Nutrients.NutrientIds.Energy] = kcalPerServing }), 1, []));
        _store.Recipes.Add(recipe);
        return recipe;
    }

    [Fact]
    public async Task Logging_by_asking_offers_your_own_recipe_named_like_what_you_said_with_the_servings_you_said()
    {
        SavedRecipe("Turkey Chili", 420);
        var bread = SavedRecipe("Banana bread", 250);
        bread.SetIngredientLines(["3 bananas"]);
        _store.AddFood("Bananas, raw", 89, 1.1, 23, 0.3, portions: new FoodPortion("medium", 118));
        _store.AddFood("Chili con carne with beans, canned", 105, 7, 11, 3.5);
        var claude = new FakeClaude(new InterpretedRequest(AssistantIntent.LogFood,
            [new InterpretedItem("my turkey chili", 2, "servings", null, null, null), new InterpretedItem("banana", 1, null, null, null, null)], MealSlot.Lunch, null, null, null, null));

        var r = await Assistant(claude).HandleAsync(new AssistantRequest("I had 2 servings of my turkey chili and a banana for lunch", Sat));

        Assert.Equal("Turkey Chili", r.FoodMatches[0].Recipe?.Name);
        Assert.Equal(2, r.FoodMatches[0].RecipeServings);
        Assert.False(r.FoodMatches[0].RecipeServingsAssumed);
        Assert.NotEmpty(r.FoodMatches[0].Matches);                    // the database foods stay available as alternatives
        Assert.Null(r.FoodMatches[1].Recipe);                         // "banana" isn't a recipe name (banana bread only contains it)
        Assert.Contains("1 of your recipes", r.Reply);
    }

    [Theory]
    [InlineData("turkey chili", "Turkey Chili")]
    [InlineData("turkey chilis", "Turkey Chili")]
    [InlineData("turkey chili with beans", "Turkey Chili")]   // the whole name was said
    [InlineData("my chili", "Turkey Chili")]                  // "my" makes part of the name enough
    [InlineData("chili", null)]                               // could be any chili
    [InlineData("banana", null)]                              // a banana, not your banana bread
    [InlineData("my banana", "Banana bread")]
    [InlineData("brown rice", null)]                          // a one-word recipe name must be said exactly
    [InlineData("rice", "Rice")]
    public async Task Which_phrases_name_one_of_your_recipes(string said, string? expected)
    {
        SavedRecipe("Turkey Chili", 420);
        SavedRecipe("Banana bread", 250);
        SavedRecipe("Rice", 200);
        var claude = new FakeClaude(new InterpretedRequest(AssistantIntent.LogFood, [new InterpretedItem(said, null, null, null, null, null)], null, null, null, null, null));
        var r = await Assistant(claude).HandleAsync(new AssistantRequest(said, Sat));
        Assert.Equal(expected, r.FoodMatches[0].Recipe?.Name);
    }

    [Theory]
    [InlineData(null, null, 1, true)]
    [InlineData(3d, null, 3, false)]
    [InlineData(2d, "servings", 2, false)]
    [InlineData(1d, "bowl", 1, true)]        // a bowl isn't known to be a serving of your recipe
    [InlineData(300d, "g", 1, true)]
    public void Servings_come_only_from_a_serving_count(double? amount, string? unit, double servings, bool assumed)
    {
        Assert.Equal((servings, assumed), AssistantService.ServingsSaid(new InterpretedItem("chili", amount, unit, null, null, null)));
    }

    [Fact]
    public async Task Planning_by_asking_offers_your_own_recipe_in_the_review_with_its_servings_and_does_not_list_it_twice()
    {
        SavedRecipe("Turkey chili", 420);
        _store.AddFood("Chili con carne with beans, canned", 105, 7, 11, 3.5);
        var claude = new FakeClaude(new InterpretedRequest(AssistantIntent.PlanMeal, [new InterpretedItem("turkey chili", 2, "servings", null, null, null)], MealSlot.Dinner, Sat.AddDays(2), null, null, null));
        var r = await Assistant(claude).HandleAsync(new AssistantRequest("plan 2 servings of turkey chili for Monday dinner", Sat));
        Assert.Equal("PlanMeal", r.Intent);
        var group = Assert.Single(r.FoodMatches);
        Assert.Equal("Turkey chili", group.Recipe?.Name);
        Assert.Equal(2, group.RecipeServings);
        Assert.Empty(r.SavedRecipes);                         // already in the review: not a second card with its own Plan button
        Assert.Contains("your plan", r.Reply);
        Assert.Contains("not your diary", r.Reply);
        Assert.Empty(_store.Plan);                            // nothing is planned until the review is confirmed
    }

    [Fact]
    public async Task Planning_a_partly_named_recipe_still_offers_it_as_a_card()
    {
        SavedRecipe("Turkey chili verde", 420);
        var claude = new FakeClaude(new InterpretedRequest(AssistantIntent.PlanMeal, [new InterpretedItem("chili", null, null, null, null, null)], MealSlot.Dinner, Sat.AddDays(2), null, null, null));
        var r = await Assistant(claude).HandleAsync(new AssistantRequest("plan chili for Monday dinner", Sat));
        Assert.Single(r.SavedRecipes);
        Assert.All(r.FoodMatches, g => Assert.Null(g.Recipe));
    }

    [Fact]
    public async Task Planning_foods_and_recipes_together_saves_all_as_planned_never_eaten_or_nothing()
    {
        var chili = SavedRecipe("Turkey chili", 420);
        var rice = _store.AddFood("Rice, white, cooked", 130, 2.7, 28, 0.3, portions: new FoodPortion("cup", 158));
        var monday = _store.Today.AddDays(2);

        var planned = await Plan().AddFoodsAsync(new AddPlanFoodsRequest(monday, MealSlot.Dinner, [new FoodAmount(rice.Id, null, 1, "cup")], [new RecipeAmount(chili.Id, 2)]));

        Assert.Equal(2, planned.Count);
        Assert.All(planned, p => Assert.Equal("Planned", p.Status));
        Assert.Contains(planned, p => Math.Abs(p.Item.Nutrition.Calories - 840) < 1);   // 2 servings x 420 kcal
        Assert.Empty(_store.Diary);

        var onlyRecipe = await Plan().AddFoodsAsync(new AddPlanFoodsRequest(monday, MealSlot.Lunch, [], [new RecipeAmount(chili.Id, 1)]));
        Assert.Single(onlyRecipe);

        var before = _store.Plan.Count;
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Plan().AddFoodsAsync(new AddPlanFoodsRequest(monday, MealSlot.Snack, [new FoodAmount(rice.Id, null, 1, "cup")], [new RecipeAmount(chili.Id, 0)])));
        Assert.Contains("Nothing was saved", ex.Message);
        Assert.Equal(before, _store.Plan.Count);
        await Assert.ThrowsAsync<ValidationException>(() => Plan().AddFoodsAsync(new AddPlanFoodsRequest(monday, MealSlot.Snack, [], [])));
    }

    [Theory]
    [InlineData("remove the cookie from yesterday", AssistantIntent.RemoveEntry, "cookie", null, null)]
    [InlineData("delete my lunch rice", AssistantIntent.RemoveEntry, "rice", null, null)]
    [InlineData("change my lunch rice to 1 cup", AssistantIntent.ChangeEntry, "rice", 1.0, "cup")]
    [InlineData("make the eggs 3 instead", AssistantIntent.LogFood, null, null, null)]   // no "to": not an edit
    [InlineData("update the oatmeal to 2 cups", AssistantIntent.ChangeEntry, "oatmeal", 2.0, "cups")]
    public void Rules_understand_removing_and_changing_a_logged_food(string text, AssistantIntent intent, string? what, double? amount, string? unit)
    {
        var r = RuleBasedInterpreter.Interpret(text, Sat);
        if (intent != AssistantIntent.ChangeEntry && intent != AssistantIntent.RemoveEntry) { Assert.NotEqual(AssistantIntent.RemoveEntry, r.Intent); Assert.NotEqual(AssistantIntent.ChangeEntry, r.Intent); return; }
        Assert.Equal(intent, r.Intent);
        Assert.Equal(what, Assert.Single(r.Items).FoodQuery);
        Assert.Equal(amount, r.Items[0].Amount);
        if (unit is not null) Assert.StartsWith(unit.TrimEnd('s'), r.Items[0].Unit);
        if (text.Contains("yesterday")) Assert.Equal(Sat.AddDays(-1), r.Date);
        if (text.Contains("lunch")) Assert.Equal(MealSlot.Lunch, r.Meal);
    }

    [Fact]
    public async Task Asking_to_remove_or_change_an_entry_previews_and_changes_nothing()
    {
        var rice = _store.AddFood("Rice, white, long-grain, cooked", 130, 2.7, 28, 0.3, portions: new FoodPortion("cup", 158));
        var cookie = _store.AddFood("Cookies, chocolate chip", 488, 5, 64, 24, portions: new FoodPortion("cookie", 30));
        var today = _store.Today;
        await Diary().LogFoodsAsync(new LogFoodsRequest(today, MealSlot.Lunch, [new FoodAmount(rice.Id, null, 0.5, "cup")]));
        await Diary().LogFoodsAsync(new LogFoodsRequest(today.AddDays(-1), MealSlot.Snack, [new FoodAmount(cookie.Id, null, 1, "cookie")]));
        var saves = _store.Saves;
        var before = _store.Diary.Select(d => (d.Id, d.Item.Quantity)).ToList();

        var rm = await Assistant(null).HandleAsync(new AssistantRequest("remove the cookie from yesterday", today));
        var edit = Assert.Single(rm.EntryEdits);
        Assert.Equal("Remove", edit.Action);
        Assert.Equal("Cookies, chocolate chip", Assert.Single(edit.Candidates).Entry.Item.Name);
        Assert.Contains("until you confirm", rm.Reply);

        var ch = await Assistant(null).HandleAsync(new AssistantRequest("change my lunch rice to 1 cup", today));
        var c = Assert.Single(Assert.Single(ch.EntryEdits).Candidates);
        Assert.Equal(0.5, c.Entry.Item.Quantity);
        Assert.Equal(1, c.After!.Quantity);
        Assert.Equal(2 * c.Entry.Item.Nutrition.Calories, c.After.Nutrition.Calories, 1);   // scaled from the entry's own snapshot

        var none = await Assistant(null).HandleAsync(new AssistantRequest("remove the cookie", today));   // it was yesterday
        Assert.Empty(Assert.Single(none.EntryEdits).Candidates);
        Assert.Contains("couldn't find", none.Reply);

        var wrongMeal = await Assistant(null).HandleAsync(new AssistantRequest("delete my dinner rice", today));
        Assert.Empty(Assert.Single(wrongMeal.EntryEdits).Candidates);

        Assert.Equal(saves, _store.Saves);                                          // nothing was saved
        Assert.Equal(before, _store.Diary.Select(d => (d.Id, d.Item.Quantity)).ToList());
    }

    [Fact]
    public void Entry_matching_prefers_every_word_then_shared_words()
    {
        DiaryEntryDto E(string name) => new(Guid.NewGuid(), _store.Today, "Lunch", new ItemDto("Food", null, null, name, 1, "cup", null, NutritionDto.Empty), null, null, DateTimeOffset.UnixEpoch);
        var entries = new[] { E("Rice, brown, cooked"), E("Rice, white, cooked"), E("Rice cakes"), E("Chicken breast, roasted") };
        Assert.Equal(["Rice cakes", "Rice, brown, cooked", "Rice, white, cooked"], AssistantService.MatchEntries("my rice", entries).Select(e => e.Item.Name));
        Assert.Equal("Rice, white, cooked", AssistantService.MatchEntries("the white rice", entries).Single().Item.Name);
        Assert.Equal("Chicken breast, roasted", AssistantService.MatchEntries("roasted chicken thigh", entries).Single().Item.Name);
        Assert.Empty(AssistantService.MatchEntries("cookie", entries));
        Assert.Empty(AssistantService.MatchEntries("the", entries));
    }

    [Fact]
    public async Task Log_all_saves_foods_and_your_recipes_together_or_nothing()
    {
        var chili = SavedRecipe("Turkey chili", 420);
        var banana = _store.AddFood("Bananas, raw", 89, 1.1, 23, 0.3, portions: new FoodPortion("medium", 118));

        var entries = await Diary().LogFoodsAsync(new LogFoodsRequest(_store.Today, MealSlot.Lunch,
            [new FoodAmount(banana.Id, null, 1, "medium")], [new RecipeAmount(chili.Id, 2)]));
        Assert.Equal(2, entries.Count);
        Assert.Equal(840, entries.Single(e => e.Item.Kind == "Recipe").Item.Nutrition.Calories, 0);
        Assert.Equal(1, _store.Saves);

        var onlyRecipe = await Diary().LogFoodsAsync(new LogFoodsRequest(_store.Today, MealSlot.Dinner, [], [new RecipeAmount(chili.Id, 1)]));
        Assert.Single(onlyRecipe);

        var before = _store.Diary.Count;
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Diary().LogFoodsAsync(new LogFoodsRequest(_store.Today, MealSlot.Lunch,
            [new FoodAmount(banana.Id, null, 1, "medium")], [new RecipeAmount(Guid.NewGuid(), 1)])));
        Assert.Contains("Recipe 1", ex.Message);
        Assert.Equal(before, _store.Diary.Count);                      // the banana wasn't saved either
        await Assert.ThrowsAsync<ValidationException>(() => Diary().LogFoodsAsync(new LogFoodsRequest(_store.Today, MealSlot.Lunch, [], [new RecipeAmount(chili.Id, 0)])));
        await Assert.ThrowsAsync<ValidationException>(() => Diary().LogFoodsAsync(new LogFoodsRequest(_store.Today, MealSlot.Lunch, [], [])));
    }

    [Fact]
    public async Task A_cup_of_ice_in_Ask_is_calorie_free_water_not_ice_cream()
    {
        _store.AddFood("Ice cream, NFS", 221, 3.6, 25, 11.6, portions: new FoodPortion("cup", 135));
        _store.AddFood("Beverages, water, tap, drinking", 0, 0, 0, 0, portions: new FoodPortion("cup", 237));
        var group = await Foods().MatchAsync("1 cup ice", "ice", 1, "cup", null, 6, default);
        Assert.StartsWith("Beverages, water", group.Matches[0].Food.Name);
        Assert.DoesNotContain(group.Matches, m => m.Food.Name.StartsWith("Ice cream") && m == group.Matches[0]);
        var search = await Foods().SearchRankedAsync("ice", 5, default, useHistory: false);
        Assert.Contains(search, r => r.Food.Name.StartsWith("Ice cream"));          // Add food search still offers it
    }

    private sealed class NoIdeas : IRecipeIdeaGenerator
    {
        public bool IsAvailable => false;
        public Task<IReadOnlyList<RecipeIdea>> GenerateAsync(string request, int count, string? constraints, CancellationToken ct = default) => Task.FromResult<IReadOnlyList<RecipeIdea>>([]);
    }

    private sealed class NoWeb : IWebPageFetcher
    {
        public Task<string> GetHtmlAsync(Uri url, CancellationToken ct = default) => throw new NotSupportedException();
    }

    private AssistantService Assistant(ILanguageInterpreter? lm, IRecipeIdeaGenerator? ideas = null)
    {
        var foods = Foods();
        return new AssistantService(lm ?? new Unavailable(), ideas ?? new NoIdeas(), foods, new Recipes.RecipeService(_store, _store, foods, new NoWeb(), _store),
            new Pantry.PantryService(_store, _store, _store, _store), new GapFillService(_store, _store, _store, _store, _store, _store, foods),
            Diary(), _store, Microsoft.Extensions.Logging.Abstractions.NullLogger<AssistantService>.Instance);
    }

    private sealed class Unavailable : ILanguageInterpreter
    {
        public bool IsAvailable => false;
        public Task<InterpretedRequest> InterpretAsync(string text, DateOnly today, CancellationToken ct = default) => throw new InvalidOperationException();
    }

    // ---- Plan / diary transitions ----------------------------------------------------------------------------

    private async Task<(Food Oats, PlanEntryDto Planned)> PlanOats(DateOnly? date = null)
    {
        var oats = _store.AddFood("Oats", 379, 13, 68, 6.5);
        var planned = await Plan().AddFoodAsync(new AddPlanFoodRequest(date ?? _store.Today, MealSlot.Dinner, oats.Id, 100, null, null));
        return (oats, planned);
    }

    [Fact]
    public async Task Planned_food_never_counts_as_eaten()
    {
        await PlanOats();
        var day = await Diary().GetDayAsync(_store.Today);
        var today = (await Plan().GetWeekAsync(_store.Today)).Days.Single(d => d.IsToday);
        Assert.Equal(0, day.Totals.Calories);
        Assert.Equal(0, today.Eaten.Calories);
        Assert.Equal(379, today.PlannedRemaining.Calories, 0);
    }

    [Fact]
    public async Task Marking_eaten_logs_once_with_a_link_and_a_second_attempt_is_refused()
    {
        var (_, planned) = await PlanOats();
        var logged = await Plan().MarkEatenAsync(planned.Id);
        Assert.Equal(planned.Id, logged.PlanEntryId);
        await Assert.ThrowsAsync<ValidationException>(() => Plan().MarkEatenAsync(planned.Id));
        Assert.Single(_store.Diary);
        Assert.Equal(379, (await Diary().GetDayAsync(_store.Today)).Totals.Calories, 0);
    }

    [Fact]
    public async Task Marking_eaten_with_a_scale_logs_the_scaled_amount()
    {
        var (_, planned) = await PlanOats();
        var logged = await Plan().MarkEatenAsync(planned.Id, 0.5);
        Assert.Equal(50, logged.Item.Grams!.Value, 1);
        Assert.Equal(190, (await Diary().GetDayAsync(_store.Today)).Totals.Calories, 0);
    }

    [Fact]
    public async Task An_eaten_plan_entry_with_no_diary_entry_is_shown_and_counted_as_planned_not_logged()
    {
        // The state found in production: a deleted log left its plan entry marked Eaten (the old delete didn't reopen it).
        var (_, planned) = await PlanOats();
        _store.Plan.Single().MarkEaten();

        var week = await Plan().GetWeekAsync(_store.Today);
        var today = week.Days.Single(d => d.IsToday);
        Assert.Equal(0, today.Eaten.Calories);
        Assert.Equal("Planned", today.Planned.Single().Status);
        Assert.Equal(week.EatenSoFar, (await Diary().GetDayAsync(_store.Today)).Totals.Calories);
        Assert.Equal(PlanStatus.Planned, _store.Plan.Single().Status); // repaired in memory; reads never write
    }

    [Fact]
    public async Task Today_and_Week_agree_after_every_mutation()
    {
        var (oats, planned) = await PlanOats();
        async Task AssertAgree()
        {
            var day = await Diary().GetDayAsync(_store.Today);
            var week = (await Plan().GetWeekAsync(_store.Today)).Days.Single(d => d.IsToday);
            Assert.Equal(day.Totals.Calories, week.Eaten.Calories, 6);
        }
        await AssertAgree();
        var logged = await Plan().MarkEatenAsync(planned.Id);
        await AssertAgree();
        await Diary().UpdateAsync(logged.Id, 2, null, null, null);
        await AssertAgree();
        await Diary().DeleteAsync(logged.Id);
        await AssertAgree();
        Assert.Equal(PlanStatus.Planned, _store.Plan.Single().Status);
        await Plan().MarkSkippedAsync(planned.Id);
        await AssertAgree();
        await Plan().ReopenAsync(planned.Id);
        await Plan().DeleteAsync(planned.Id);
        await AssertAgree();
        await Diary().LogFoodAsync(new LogFoodRequest(_store.Today, MealSlot.Lunch, oats.Id, 50, null, null));
        await AssertAgree();
    }

    [Fact]
    public async Task Skipping_removes_the_meal_from_remaining_and_never_from_the_diary()
    {
        var (_, planned) = await PlanOats();
        await Plan().MarkSkippedAsync(planned.Id);
        var today = (await Plan().GetWeekAsync(_store.Today)).Days.Single(d => d.IsToday);
        Assert.Equal(0, today.PlannedRemaining.Calories);
        Assert.Equal(0, today.Eaten.Calories);
        Assert.Empty(_store.Diary);
    }

    [Fact]
    public async Task Editing_a_logged_meal_changes_totals_but_the_plan_entry_stays_eaten()
    {
        var (_, planned) = await PlanOats();
        var logged = await Plan().MarkEatenAsync(planned.Id);
        await Diary().UpdateAsync(logged.Id, 1.5, null, MealSlot.Lunch, null);
        Assert.Equal(379 * 1.5, (await Diary().GetDayAsync(_store.Today)).Totals.Calories, 0);
        Assert.Equal(PlanStatus.Eaten, _store.Plan.Single().Status);
    }

    [Fact]
    public async Task A_log_from_a_nearby_time_zone_is_allowed_a_day_ahead_but_not_two()
    {
        var (_, tomorrow) = await PlanOats(_store.Today.AddDays(1));
        await Plan().MarkEatenAsync(tomorrow.Id);                         // server is a day behind the device: allowed
        var (_, later) = await PlanOats(_store.Today.AddDays(3));
        await Assert.ThrowsAsync<ValidationException>(() => Plan().MarkEatenAsync(later.Id));
    }

    [Fact]
    public async Task The_week_uses_the_device_date_for_today()
    {
        await PlanOats();
        var week = await Plan().GetWeekAsync(_store.Today, _store.Today.AddDays(1));
        Assert.True(week.Days.Single(d => d.Date == _store.Today.AddDays(1)).IsToday);
    }

    // ---- Idempotent submits ----------------------------------------------------------------------------------

    [Fact]
    public async Task A_repeated_log_all_with_the_same_key_saves_once()
    {
        var egg = _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5);
        var once = new IdempotencyStore();
        var request = new LogFoodsRequest(_store.Today, MealSlot.Breakfast, [new FoodAmount(egg.Id, 100, null, null)]);
        var a = await once.RunAsync(Me, "k1", request, () => Diary().LogFoodsAsync(request));
        var b = await once.RunAsync(Me, "k1", request, () => Diary().LogFoodsAsync(request));
        Assert.Same(a, b);
        Assert.Single(_store.Diary);
    }

    [Fact]
    public async Task A_different_body_or_key_is_a_new_request_and_failures_are_not_remembered()
    {
        var egg = _store.AddFood("Egg, whole, raw", 143, 12.6, 0.7, 9.5);
        var once = new IdempotencyStore();
        var one = new LogFoodsRequest(_store.Today, MealSlot.Breakfast, [new FoodAmount(egg.Id, 100, null, null)]);
        var two = one with { Items = [new FoodAmount(egg.Id, 50, null, null)] };
        await once.RunAsync(Me, "k", one, () => Diary().LogFoodsAsync(one));
        await once.RunAsync(Me, "k", two, () => Diary().LogFoodsAsync(two));
        await once.RunAsync(Me, "other", one, () => Diary().LogFoodsAsync(one));
        Assert.Equal(3, _store.Diary.Count);

        var attempts = 0;
        Task<List<int>> Flaky() => ++attempts == 1 ? throw new InvalidOperationException() : Task.FromResult(new List<int> { 1 });
        await Assert.ThrowsAsync<InvalidOperationException>(() => once.RunAsync(Me, "f", new { }, Flaky));
        Assert.Single(await once.RunAsync(Me, "f", new { }, Flaky));
    }

    [Fact]
    public async Task Idempotency_keys_are_per_user()
    {
        var once = new IdempotencyStore();
        var runs = 0;
        Task<List<int>> Run() { runs++; return Task.FromResult(new List<int> { runs }); }
        var mine = await once.RunAsync(Me, "same", new { a = 1 }, Run);
        var theirs = await once.RunAsync(Guid.NewGuid(), "same", new { a = 1 }, Run);
        Assert.Equal(2, runs);
        Assert.NotSame(mine, theirs);
    }

    [Fact]
    public async Task Without_a_key_nothing_is_deduplicated()
    {
        var once = new IdempotencyStore();
        var n = 0;
        await once.RunAsync<object>(Me, null, new { }, () => Task.FromResult<object>(++n));
        await once.RunAsync<object>(Me, null, new { }, () => Task.FromResult<object>(++n));
        Assert.Equal(2, n);
    }
}

public class OrganMeatRankingTests
{
    [Fact]
    public async Task Plain_chicken_is_never_the_giblets()
    {
        var store = new InMemoryStore();
        store.AddFood("Chicken, capons, giblets, raw", 139, 22, 0, 4.6);
        store.AddFood("Chicken, broilers or fryers, breast, meat only, raw", 120, 22.5, 0, 2.6);
        var top = (await new FoodService(store, [], store).MatchAsync("raw chicken", "raw chicken", null, null, null, 5, default)).Matches[0];
        Assert.DoesNotContain("giblets", top.Food.Name);
    }
}
