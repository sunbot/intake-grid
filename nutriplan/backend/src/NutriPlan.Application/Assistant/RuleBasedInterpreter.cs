using System.Text.RegularExpressions;
using NutriPlan.Application.Abstractions;
using NutriPlan.Domain.Diary;
using NutriPlan.Domain.Parsing;

namespace NutriPlan.Application.Assistant;

/// <summary>
/// Free, offline understanding of chat/voice text using keywords and <see cref="QuantityTextParser"/>.
/// Good for "2 eggs and toast for breakfast" or "half a pound of chicken breast"; the language model
/// handles messier phrasing when it's configured.
/// </summary>
public static partial class RuleBasedInterpreter
{
    public static InterpretedRequest Interpret(string text, DateOnly today)
    {
        var t = text.Trim();
        var lower = t.ToLowerInvariant();

        if (WhatCanIMake().IsMatch(lower))
            return new InterpretedRequest(AssistantIntent.WhatCanIMake, [], null, null, null, null, null);

        if (FillGaps().IsMatch(lower))
            return new InterpretedRequest(AssistantIntent.FillGaps, [], null, DateReferences.Find(lower, today, forward: true)?.Date, null, null, null);

        // "remove the cookie from yesterday", "change my lunch rice to 1 cup": a logged entry, found and previewed, never
        // changed until confirmed.
        if (RemoveVerb().Match(lower) is { Success: true } rm)
        {
            var what = EntryTarget(t[rm.Length..]);
            return new InterpretedRequest(AssistantIntent.RemoveEntry, SplitTargets(what).Select(w => new InterpretedItem(w, null, null, null, null, null)).ToList(),
                EntryMeal(lower), DateReferences.Find(lower, today, forward: false)?.Date, null, null, null);
        }
        if (ChangeVerb().Match(lower) is { Success: true } ch && ToAmount().Match(t, ch.Length) is { Success: true } to)
        {
            var what = EntryTarget(t[ch.Length..to.Index]);
            var amount = QuantityTextParser.Parse(to.Groups[1].Value + " x");
            return new InterpretedRequest(AssistantIntent.ChangeEntry, [new InterpretedItem(what, amount.Amount, amount.Unit, null, null, null)],
                EntryMeal(lower), DateReferences.Find(lower, today, forward: false)?.Date, null, null, null);
        }

        if (RecipeWords().IsMatch(lower))
        {
            var count = CountWord().Match(lower) is { Success: true } m ? int.Parse(m.Groups[1].Value) : (int?)null;
            var query = RecipeFiller().Replace(lower, " ");
            query = MultiSpace().Replace(query, " ").Trim();
            // "margarita pizza" is the common misspelling of margherita; a margarita drink is left alone.
            query = MargaritaPizza().Replace(query, "margherita $1");
            return new InterpretedRequest(AssistantIntent.FindRecipes, [], null, null, query.Length == 0 ? t : query, count, null);
        }

        var wantsPlan = PlanWords().IsMatch(lower);
        // "Friday": the coming Friday when planning, the last one when logging ("I had pizza on Friday").
        var found = DateReferences.Find(lower, today, Forward(lower, wantsPlan));
        var date = found?.Date;
        // Meal words are read with the day words taken out, so "for tomorrow's breakfast" is breakfast. Only a meal the
        // person named makes it a log; one the day words imply ("last night" = dinner) just fills the meal in.
        var named = MealFrom(DateReferences.Strip(lower));
        var meal = named ?? found?.Meal;
        var isLog = LogVerbs().IsMatch(lower) || named is not null;
        // Anything for a future day is a plan: you can't have eaten it yet.
        var isPlan = wantsPlan || date > today;

        var cleaned = PlanWords().Replace(t, " ");
        // Day words first, so "for tomorrow's breakfast" becomes "for breakfast" and the meal words then go too.
        cleaned = DateReferences.Strip(cleaned);
        cleaned = ExplicitMeal().Replace(cleaned, " ");
        cleaned = MultiSpace().Replace(cleaned, " ").Trim();

        var items = QuantityTextParser.SplitItems(cleaned)
            .Select(QuantityTextParser.Parse)
            .Where(p => p.FoodText.Length > 0)
            .Select(p => new InterpretedItem(p.FoodText, p.Amount, p.Unit, p.Preparation, null, CookedStateFrom(p.FoodText + " " + p.Preparation)))
            .ToList();

        var intent = isPlan ? AssistantIntent.PlanMeal : isLog ? AssistantIntent.LogFood : AssistantIntent.FindFood;
        return new InterpretedRequest(intent, items, meal, date, null, null, null);
    }

    /// <summary>
    /// A meal only when the person named one as a meal: "for lunch", "at dinner", "breakfast: …" or a meal word ending the
    /// sentence. A meal word inside a food ("breakfast burrito") isn't a meal reference. Otherwise null, and the app picks
    /// a predictable default from the time of day that you can change.
    /// </summary>
    public static MealSlot? MealFrom(string lower)
    {
        var m = ExplicitMeal().Match(lower);
        if (!m.Success) return null;
        return m.Groups["meal"].Value.TrimEnd('s') switch
        {
            "breakfast" => MealSlot.Breakfast,
            "lunch" => MealSlot.Lunch,
            "dinner" or "supper" => MealSlot.Dinner,
            "snack" => MealSlot.Snack,
            _ => null,
        };
    }

    /// <summary>A bare weekday or month-day points forward unless the sentence says it was eaten ("I had…").</summary>
    private static bool Forward(string lower, bool wantsPlan) =>
        wantsPlan || !LogVerbs().IsMatch(lower) && !lower.Contains("had") && !lower.Contains("ate");

    /// <summary>
    /// The date the rules read from the words, for a request someone else (the language model) understood: plans look
    /// forward, logs and edits back, anything else as the rules would. Null when there are no day words.
    /// </summary>
    public static DateOnly? DateFor(string text, DateOnly today, AssistantIntent intent)
    {
        var lower = text.Trim().ToLowerInvariant();
        var forward = intent switch
        {
            AssistantIntent.PlanMeal => true,
            AssistantIntent.LogFood or AssistantIntent.ChangeEntry or AssistantIntent.RemoveEntry => false,
            _ => Forward(lower, PlanWords().IsMatch(lower)),
        };
        return DateReferences.Find(lower, today, forward)?.Date;
    }

    private static string? CookedStateFrom(string text)
    {
        var l = text.ToLowerInvariant();
        if (l.Contains("raw") || l.Contains("uncooked")) return "raw";
        if (CookedWords().IsMatch(l)) return "cooked";
        return null;
    }

    [GeneratedRegex(@"what (can|could|should) i (make|cook)|with what i have|from my pantry|in my pantry")]
    private static partial Regex WhatCanIMake();

    [GeneratedRegex(@"\b(fill|round out|close)\b.*\b(gap|gaps|day|macros|calories)\b|what (should|could|can) i (eat|have)|hit my (protein|macros|calories|goal)|still need|left (for|to eat)")]
    private static partial Regex FillGaps();

    [GeneratedRegex(@"\brecipes?\b|\bideas?\b|\bmeal prep\b|\bsomething to (make|cook)\b")]
    private static partial Regex RecipeWords();

    [GeneratedRegex(@"\b(\d+)\b")]
    private static partial Regex CountWord();

    [GeneratedRegex(@"\b(show|give|find|me|some|list|of|a|an|the|recipes?|ideas?|i|can|could|make|please|for|would|really|like|love|want|need|to|get|\d+)\b")]
    private static partial Regex RecipeFiller();

    [GeneratedRegex(@"\bmargarita (pizzas?)\b")]
    private static partial Regex MargaritaPizza();

    [GeneratedRegex(@"^(i\s+(had|ate|drank|just)|log|add|track|ate|had)\b")]
    private static partial Regex LogVerbs();

    [GeneratedRegex(@"\b(?:for|at|during|as|after|before)\s+(?:my\s+|the\s+|a\s+)?(?<meal>breakfast|lunch|dinner|supper|snacks?)\b|^\s*(?<meal>breakfast|lunch|dinner|supper|snacks?)\s*[:,-]\s*|\s(?<meal>breakfast|lunch|dinner|supper|snacks?)\s*[.!]?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex ExplicitMeal();

    [GeneratedRegex(@"\b(cooked|grilled|roasted|baked|fried|boiled|steamed|broiled|scrambled|sauteed|poached)\b")]
    private static partial Regex CookedWords();

    [GeneratedRegex(@"\s{2,}")]
    private static partial Regex MultiSpace();

    [GeneratedRegex(@"^(plan|schedule|let'?s have|i'?ll have|i want to have)\b|\b(to|on|in) (my|the) (meal )?plan\b|\bmeal plan\b|\bplan (for|to have)\b", RegexOptions.IgnoreCase)]
    private static partial Regex PlanWords();

    /// <summary>What to find, without meal/day words: "my lunch rice" → "rice", "the cookie from yesterday" → "cookie".</summary>
    private static string EntryTarget(string text)
    {
        var x = AnyMeal().Replace(text, " ");
        x = DateReferences.Strip(x);
        x = EntryFiller().Replace(x, " ");
        return MultiSpace().Replace(x, " ").Trim(' ', '.', ',', '!', '?');
    }

    /// <summary>For an edit, a meal named anywhere is where to look: "my lunch rice".</summary>
    private static MealSlot? EntryMeal(string lower) => AnyMeal().Match(lower) is { Success: true } m
        ? m.Value.TrimEnd('s') switch { "breakfast" => MealSlot.Breakfast, "lunch" => MealSlot.Lunch, "snack" => MealSlot.Snack, _ => MealSlot.Dinner }
        : null;

    [GeneratedRegex(@"\b(?:breakfast|lunch|dinner|supper|snacks?)\b", RegexOptions.IgnoreCase)]
    private static partial Regex AnyMeal();

    private static IEnumerable<string> SplitTargets(string what) =>
        AndSplit().Split(what).Select(w => w.Trim()).Where(w => w.Length > 0);

    [GeneratedRegex(@"^\s*(?:please\s+)?(?:remove|delete|take\s+(?:off|out)|erase|scratch|get\s+rid\s+of)\b", RegexOptions.IgnoreCase)]
    private static partial Regex RemoveVerb();

    [GeneratedRegex(@"^\s*(?:please\s+)?(?:change|update|edit|make|set|fix)\b", RegexOptions.IgnoreCase)]
    private static partial Regex ChangeVerb();

    /// <summary>" to 1 cup" / " to 2" at the end: the new amount.</summary>
    [GeneratedRegex(@"\s+(?:to|into)\s+((?:\d+(?:[.,]\d+)?|\d+/\d+|a|an|one|two|three|four|half(?:\s+a)?)(?:\s+[a-z ]+?)?)\s*(?:instead)?\s*[.!]?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex ToAmount();

    [GeneratedRegex(@"\b(?:my|the|that|this|some|of|from|for|in|at|on|entry|entries|logged|i\s+(?:had|ate|logged))\b", RegexOptions.IgnoreCase)]
    private static partial Regex EntryFiller();

    [GeneratedRegex(@"\s*(?:,|\band\b)\s*", RegexOptions.IgnoreCase)]
    private static partial Regex AndSplit();
}
