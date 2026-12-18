using System.Text.RegularExpressions;
using NutriPlan.Domain.Diary;

namespace NutriPlan.Application.Assistant;

/// <summary>
/// Day words in an Ask request ("last Tuesday", "2 days ago", "last night's dinner", "Dec 3"), worked out from the device's
/// date by fixed rules. Whoever understood the rest of the sentence, a date the rules recognise is the one used, so a
/// language model never does the calendar arithmetic. Anything not listed here (numeric dates like 12/3, which clash with
/// fractions; "last week"; "the other day") is left alone rather than guessed.
/// </summary>
public static partial class DateReferences
{
    /// <summary>The day, and the meal the words themselves name ("last night" = dinner), if any.</summary>
    public sealed record Found(DateOnly Date, MealSlot? Meal);

    /// <summary>Longest span that "N days ago" / "in N days" accept, so a slip of the tongue can't land years away.</summary>
    public const int MaxDays = 60;
    public const int MaxWeeks = 8;

    private static readonly string[] Weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    private static readonly string[] Months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

    /// <summary>
    /// The first date reference, most specific kind first. <paramref name="forward"/> decides a bare weekday or month-day:
    /// the coming one when planning, the most recent when logging. "last"/"next" say it outright.
    /// </summary>
    public static Found? Find(string text, DateOnly today, bool forward)
    {
        var lower = text.ToLowerInvariant();

        if (Relative().Match(lower) is { Success: true } r)
        {
            var (offset, meal) = r.Groups["w"].Value switch
            {
                "day before yesterday" => (-2, (MealSlot?)null),
                "day after tomorrow" => (2, null),
                "last night" => (-1, MealSlot.Dinner),
                "yesterday" => (-1, null),
                "tomorrow" => (1, null),
                "tonight" => (0, MealSlot.Dinner),
                "this morning" => (0, MealSlot.Breakfast),
                "this evening" => (0, MealSlot.Dinner),
                _ => (0, null), // today, this afternoon
            };
            return new Found(today.AddDays(offset), PartMeal(r) ?? meal);
        }

        if (Ago().Match(lower) is { Success: true } a && Span(a) is { } back) return new Found(today.AddDays(-back), null);
        if (InTime().Match(lower) is { Success: true } i && Span(i) is { } later) return new Found(today.AddDays(later), null);

        if (MonthDay().Match(lower) is { Success: true } md)
        {
            var month = Array.FindIndex(Months, m => md.Groups["m"].Value.StartsWith(m)) + 1;
            var day = int.Parse(md.Groups["d"].Value);
            // The occurrence nearest today (a tie goes the way the sentence points). Feb 30 is no date at all.
            var nearest = new[] { today.Year - 1, today.Year, today.Year + 1 }
                .Where(y => month >= 1 && day >= 1 && day <= DateTime.DaysInMonth(y, month))
                .Select(y => new DateOnly(y, month, day))
                .OrderBy(d => Math.Abs(d.DayNumber - today.DayNumber))
                .ThenBy(d => forward ? (d >= today ? 0 : 1) : (d <= today ? 0 : 1))
                .Cast<DateOnly?>()
                .FirstOrDefault();
            if (nearest is { } date) return new Found(date, null);
        }

        if (Weekday().Match(lower) is { Success: true } w)
        {
            var target = Array.FindIndex(Weekdays, d => d.StartsWith(w.Groups["day"].Value[..3]));
            if (target < 0) return null;
            var ahead = (target - (int)today.DayOfWeek + 7) % 7;
            var q = w.Groups["q"].Value;
            var offset = q is "last" or "past" ? (ahead == 0 ? -7 : ahead - 7)
                : q == "next" ? (ahead == 0 ? 7 : ahead)
                : forward ? ahead
                : ahead == 0 ? 0 : ahead - 7;
            return new Found(today.AddDays(offset), PartMeal(w));
        }

        return null;
    }

    /// <summary>The text without its date words (and a "from"/"on" left hanging): "the cookie from yesterday" → "the cookie".</summary>
    public static string Strip(string text)
    {
        var x = Relative().Replace(text, " ");
        x = Ago().Replace(x, " ");
        x = InTime().Replace(x, " ");
        x = MonthDay().Replace(x, " ");
        x = Weekday().Replace(x, " ");
        x = Dangling().Replace(x, " ");
        return Spaces().Replace(x, " ").Trim();
    }

    private static MealSlot? PartMeal(Match m) => m.Groups["part"].Value switch
    {
        "morning" => MealSlot.Breakfast,
        "evening" or "night" => MealSlot.Dinner,
        _ => null,
    };

    private static int? Span(Match m)
    {
        var w = m.Groups["n"].Value;
        int? n = int.TryParse(w, out var d) ? d : w switch
        {
            "a" or "an" or "one" => 1,
            "two" => 2, "three" => 3, "four" => 4, "five" => 5, "six" => 6, "seven" => 7, "eight" => 8, "nine" => 9, "ten" => 10,
            _ when w.Contains("couple") => 2,
            _ => null,
        };
        if (n is not { } count || count < 1) return null;
        var weeks = m.Groups["u"].Value.StartsWith("week");
        if (weeks ? count > MaxWeeks : count > MaxDays) return null;
        return weeks ? count * 7 : count;
    }

    private const string Possessive = @"(?:'s|’s)?";
    private const string Part = @"(?:\s+(?<part>morning|afternoon|evening|night)\b)?";
    private const string Count = @"(?<n>\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten|(?:a\s+)?couple(?:\s+of)?)";

    [GeneratedRegex(@"\b(?<w>day before yesterday|day after tomorrow|last night|yesterday|tomorrow|today|tonight|this (?:morning|afternoon|evening))" + Possessive + @"\b" + Part, RegexOptions.IgnoreCase)]
    private static partial Regex Relative();

    [GeneratedRegex(@"\b" + Count + @"\s+(?<u>days?|weeks?)\s+ago\b", RegexOptions.IgnoreCase)]
    private static partial Regex Ago();

    [GeneratedRegex(@"\bin\s+" + Count + @"\s+(?<u>days?|weeks?)(?:['’]?\s+time)?\b", RegexOptions.IgnoreCase)]
    private static partial Regex InTime();

    private const string MonthNames = @"(?<m>january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)";

    /// <summary>"dec 3", "December 3rd", "3 Dec", "the 3rd of December". Month first needs the day straight after it.</summary>
    [GeneratedRegex(@"\b(?:(?:on\s+)?" + MonthNames + @"\.?\s+(?<d>\d{1,2})(?:st|nd|rd|th)?|(?:on\s+)?(?:the\s+)?(?<d>\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?" + MonthNames + @")\b" + Possessive, RegexOptions.IgnoreCase)]
    private static partial Regex MonthDay();

    /// <summary>Full day names anywhere ("friday dinner"); short ones only after on/this/for/next/last, so "sun-dried" isn't Sunday.</summary>
    [GeneratedRegex(@"\b(?:(?:(?<q>on|this|for|next|last|past) )(?<day>mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)|(?:(?<q>on|this|for|next|last|past) )?(?<day>monday|tuesday|wednesday|thursday|friday|saturday|sunday))" + Possessive + @"\b" + Part, RegexOptions.IgnoreCase)]
    private static partial Regex Weekday();

    [GeneratedRegex(@"\b(?:on|from|for|of)\b(?=\s*(?:,|\band\b|[.!?]|$))", RegexOptions.IgnoreCase)]
    private static partial Regex Dangling();

    [GeneratedRegex(@"\s{2,}")]
    private static partial Regex Spaces();
}
