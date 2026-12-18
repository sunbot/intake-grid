using NutriPlan.Application.Abstractions;
using NutriPlan.Application.Assistant;
using NutriPlan.Domain.Diary;

namespace NutriPlan.Application.Tests;

/// <summary>Ask's day words, all worked out from Wednesday 16 December 2026.</summary>
public class DateReferencesTests
{
    private static readonly DateOnly Wed = new(2026, 12, 16);

    private static DateOnly? Back(string text) => DateReferences.Find(text, Wed, forward: false)?.Date;
    private static DateOnly? Ahead(string text) => DateReferences.Find(text, Wed, forward: true)?.Date;
    private static DateOnly Dec(int day) => new(2026, 12, day);

    [Theory]
    [InlineData("last tuesday", 15)]
    [InlineData("last wednesday", 9)]          // today is Wednesday: "last" is a week ago, never today
    [InlineData("last thurs", 10)]
    [InlineData("past monday", 14)]
    [InlineData("next thursday", 17)]
    [InlineData("next wednesday", 23)]         // "next" on the same weekday is a week on
    [InlineData("yesterday", 15)]
    [InlineData("the day before yesterday", 14)]
    [InlineData("the day after tomorrow", 18)]
    [InlineData("2 days ago", 14)]
    [InlineData("two days ago", 14)]
    [InlineData("a couple of days ago", 14)]
    [InlineData("a week ago", 9)]
    [InlineData("in 3 days", 19)]
    [InlineData("in a week's time", 23)]
    [InlineData("dec 3", 3)]
    [InlineData("on December 3rd", 3)]
    [InlineData("3 Dec", 3)]
    [InlineData("the 3rd of december", 3)]
    [InlineData("Dec. 24", 24)]
    public void Day_words_mean_the_same_day_whichever_way_the_sentence_points(string text, int day)
    {
        Assert.Equal(Dec(day), Back(text));
        Assert.Equal(Dec(day), Ahead(text));
    }

    [Fact]
    public void A_bare_weekday_is_the_coming_one_when_planning_and_the_last_one_when_logging()
    {
        Assert.Equal(Dec(22), Ahead("pizza on tuesday"));
        Assert.Equal(Dec(15), Back("pizza on tuesday"));
        Assert.Equal(Wed, Ahead("wednesday"));
        Assert.Equal(Wed, Back("wednesday"));
    }

    [Fact]
    public void A_month_day_is_the_nearest_one_so_the_year_turns_over_on_its_own()
    {
        Assert.Equal(new DateOnly(2027, 1, 2), Back("jan 2"));
        Assert.Equal(new DateOnly(2026, 11, 30), Ahead("nov 30"));
        Assert.Null(Back("feb 30"));
        // Seen from 2 January, 30 December is last week, not next December.
        Assert.Equal(new DateOnly(2026, 12, 30), DateReferences.Find("dec 30", new DateOnly(2027, 1, 2), forward: true)?.Date);
    }

    [Theory]
    [InlineData("last night", -1, MealSlot.Dinner)]
    [InlineData("last night's dinner", -1, MealSlot.Dinner)]
    [InlineData("tonight", 0, MealSlot.Dinner)]
    [InlineData("this morning", 0, MealSlot.Breakfast)]
    [InlineData("yesterday morning", -1, MealSlot.Breakfast)]
    [InlineData("tomorrow evening", 1, MealSlot.Dinner)]
    [InlineData("friday night", 2, MealSlot.Dinner)]
    public void Some_day_words_also_say_the_meal(string text, int offset, MealSlot meal)
    {
        var found = DateReferences.Find(text, Wed, forward: true)!;
        Assert.Equal(Wed.AddDays(offset), found.Date);
        Assert.Equal(meal, found.Meal);
    }

    [Theory]
    [InlineData("sun-dried tomatoes")]
    [InlineData("saturated fat free yogurt")]
    [InlineData("1/2 cup of rice")]
    [InlineData("12/3")]                       // numeric dates clash with fractions and differ by country: left alone
    [InlineData("decaf coffee 3 cups")]
    [InlineData("may i have 2 eggs")]
    [InlineData("mondays")]
    [InlineData("last week")]                  // a range, not a day
    [InlineData("99 days ago")]                // past the limit: not guessed
    [InlineData("0 days ago")]
    [InlineData("in 10 weeks")]
    public void Things_that_are_not_a_day_are_not_read_as_one(string text) => Assert.Null(Back(text));

    [Theory]
    [InlineData("the cookie from yesterday", "the cookie")]
    [InlineData("oatmeal for tomorrow's breakfast", "oatmeal for breakfast")]
    [InlineData("pizza 2 days ago and salad on Dec 3", "pizza and salad")]
    [InlineData("eggs last tuesday", "eggs")]
    public void Day_words_are_taken_out_of_the_food_text(string text, string left) =>
        Assert.Equal(left, DateReferences.Strip(text));

    [Fact]
    public void Tomorrows_breakfast_is_a_plan_for_breakfast_tomorrow()
    {
        var r = RuleBasedInterpreter.Interpret("plan oatmeal for tomorrow's breakfast", Wed);
        Assert.Equal(AssistantIntent.PlanMeal, r.Intent);
        Assert.Equal(Dec(17), r.Date);
        Assert.Equal(MealSlot.Breakfast, r.Meal);
        Assert.Equal("oatmeal", Assert.Single(r.Items).FoodQuery);
    }

    [Fact]
    public void A_possessive_day_mid_sentence_leaves_clean_food_names()
    {
        var r = RuleBasedInterpreter.Interpret("plan oatmeal for tomorrow's breakfast and 2 eggs", Wed);
        Assert.Equal(Dec(17), r.Date);
        Assert.Equal(MealSlot.Breakfast, r.Meal);
        Assert.Equal(["oatmeal", "eggs"], r.Items.Select(i => i.FoodQuery));
    }

    [Fact]
    public void Last_night_is_dinner_yesterday()
    {
        var r = RuleBasedInterpreter.Interpret("I had pizza last night", Wed);
        Assert.Equal(AssistantIntent.LogFood, r.Intent);
        Assert.Equal(Dec(15), r.Date);
        Assert.Equal(MealSlot.Dinner, r.Meal);
        Assert.Equal("pizza", Assert.Single(r.Items).FoodQuery);
    }

    [Fact]
    public void A_named_meal_wins_over_the_one_the_day_words_imply()
    {
        var r = RuleBasedInterpreter.Interpret("I had popcorn as a snack last night", Wed);
        Assert.Equal(MealSlot.Snack, r.Meal);
        Assert.Equal(Dec(15), r.Date);
    }

    [Fact]
    public void Days_ago_keeps_the_amount()
    {
        var r = RuleBasedInterpreter.Interpret("I had 2 eggs for breakfast 3 days ago", Wed);
        Assert.Equal(AssistantIntent.LogFood, r.Intent);
        Assert.Equal(Dec(13), r.Date);
        Assert.Equal(MealSlot.Breakfast, r.Meal);
        var egg = Assert.Single(r.Items);
        Assert.Equal(2, egg.Amount);
        Assert.Contains("egg", egg.FoodQuery);
    }

    [Fact]
    public void Implied_meals_do_not_turn_a_search_into_a_log()
    {
        var r = RuleBasedInterpreter.Interpret("pizza tonight", Wed);
        Assert.Equal(AssistantIntent.FindFood, r.Intent);
        Assert.Equal(Wed, r.Date);
    }

    [Fact]
    public void A_month_day_plan_finds_the_food_meal_and_day()
    {
        var r = RuleBasedInterpreter.Interpret("plan turkey chili for dec 20 dinner", Wed);
        Assert.Equal(AssistantIntent.PlanMeal, r.Intent);
        Assert.Equal(Dec(20), r.Date);
        Assert.Equal(MealSlot.Dinner, r.Meal);
        Assert.Equal("turkey chili", Assert.Single(r.Items).FoodQuery);
    }

    [Theory]
    [InlineData("remove the cookie from last tuesday", AssistantIntent.RemoveEntry, "cookie", 15, null)]
    [InlineData("change yesterday's lunch rice to 1 cup", AssistantIntent.ChangeEntry, "rice", 15, MealSlot.Lunch)]
    [InlineData("delete the chips from 2 days ago", AssistantIntent.RemoveEntry, "chips", 14, null)]
    [InlineData("remove the pizza from last night", AssistantIntent.RemoveEntry, "pizza", 15, null)] // the whole day is searched
    public void Edits_find_the_day_and_the_food(string text, AssistantIntent intent, string target, int day, MealSlot? meal)
    {
        var r = RuleBasedInterpreter.Interpret(text, Wed);
        Assert.Equal(intent, r.Intent);
        Assert.Equal(Dec(day), r.Date);
        Assert.Equal(meal, r.Meal);
        Assert.Equal(target, Assert.Single(r.Items).FoodQuery);
    }

    [Theory]
    [InlineData("pizza on friday", AssistantIntent.PlanMeal, 18)]
    [InlineData("pizza on friday", AssistantIntent.LogFood, 11)]
    [InlineData("remove pizza from friday", AssistantIntent.RemoveEntry, 11)]
    [InlineData("pizza last friday", AssistantIntent.PlanMeal, 11)]   // "last" says it outright
    public void The_date_for_a_model_read_request_follows_its_intent(string text, AssistantIntent intent, int day) =>
        Assert.Equal(Dec(day), RuleBasedInterpreter.DateFor(text, Wed, intent));

    [Fact]
    public void No_day_words_leave_the_models_date_alone() =>
        Assert.Null(RuleBasedInterpreter.DateFor("the weekend", Wed, AssistantIntent.PlanMeal));
}
