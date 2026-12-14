using NutriPlan.Application.Abstractions;
using NutriPlan.Domain.Diary;

namespace NutriPlan.Application.Assistant;

/// <summary>One food as the phone's on-device model understood it. Text only; the server never trusts or stores it.</summary>
public sealed record DeviceParseItem(string? FoodQuery, double? Amount, string? Unit, string? Preparation, string? Brand, string? CookedState);

/// <summary>
/// What the phone's own AI (Gemini Nano) understood from the text, sent alongside it. It is untrusted input: it is
/// validated and capped here, and every number still comes from the food database. Anything off and it is ignored.
/// </summary>
public sealed record DeviceParse(
    string? Intent, IReadOnlyList<DeviceParseItem>? Items, string? Meal, string? Date, string? RecipeQuery, int? RecipeCount);

public static class DeviceParseValidator
{
    private const int MaxItems = 12;

    /// <summary>The parse as an <see cref="InterpretedRequest"/>, or null when it is missing, unusable or says "Unknown".</summary>
    public static InterpretedRequest? Validate(DeviceParse? p)
    {
        if (p is null || string.IsNullOrWhiteSpace(p.Intent)) return null;
        if (!char.IsLetter(p.Intent.Trim()[0]) || !Enum.TryParse<AssistantIntent>(p.Intent.Trim(), ignoreCase: true, out var intent)
            || !Enum.IsDefined(intent) || intent == AssistantIntent.Unknown) return null;

        var items = new List<InterpretedItem>();
        foreach (var i in (p.Items ?? []).Take(MaxItems))
        {
            var food = Clean(i.FoodQuery, 100);
            if (food is null) continue;
            var amount = i.Amount is { } a && double.IsFinite(a) && a > 0 && a <= 100_000 ? a : (double?)null;
            var cooked = i.CookedState?.Trim().ToLowerInvariant() is "raw" or "cooked" ? i.CookedState.Trim().ToLowerInvariant() : null;
            items.Add(new InterpretedItem(food, amount, Clean(i.Unit, 30), Clean(i.Preparation, 60), Clean(i.Brand, 60), cooked));
        }

        string? recipeQuery = null;
        int? recipeCount = null;
        switch (intent)
        {
            case AssistantIntent.LogFood or AssistantIntent.FindFood or AssistantIntent.PlanMeal
                or AssistantIntent.ChangeEntry or AssistantIntent.RemoveEntry:
                if (items.Count == 0) return null;
                break;
            case AssistantIntent.FindRecipes:
                recipeQuery = Clean(p.RecipeQuery, 200);
                if (recipeQuery is null) return null;
                recipeCount = p.RecipeCount is >= 1 and <= 8 ? p.RecipeCount : null;
                items.Clear();
                break;
            default: // WhatCanIMake, FillGaps: no items needed
                items.Clear();
                break;
        }

        MealSlot? meal = p.Meal is { Length: > 0 } && char.IsLetter(p.Meal.Trim().FirstOrDefault()) && Enum.TryParse<MealSlot>(p.Meal?.Trim(), ignoreCase: true, out var m) && Enum.IsDefined(m) ? m : null;
        DateOnly? date = DateOnly.TryParseExact(p.Date?.Trim(), "yyyy-MM-dd", out var d) ? d : null;
        return new InterpretedRequest(intent, items, meal, date, recipeQuery, recipeCount, null);
    }

    private static string? Clean(string? s, int max)
    {
        var t = s?.Trim();
        if (string.IsNullOrEmpty(t)) return null;
        return t.Length > max ? t[..max] : t;
    }
}
