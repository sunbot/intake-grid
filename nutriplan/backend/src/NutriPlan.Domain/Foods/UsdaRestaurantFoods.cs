using System.Text.RegularExpressions;

namespace NutriPlan.Domain.Foods;

/// <summary>What kind of USDA restaurant data a food is, if any.</summary>
public enum UsdaRestaurantKind
{
    None = 0,
    /// <summary>An SR Legacy item named for a chain ("McDONALD'S, BIG MAC"). SR Legacy was frozen in 2018: the menu may have changed.</summary>
    ChainItem = 1,
    /// <summary>A generic USDA restaurant or fast-food food ("Hamburger slider, from fast food", "Restaurant, Chinese, orange
    /// chicken"): an estimate for a typical item, not any one restaurant's.</summary>
    GenericEstimate = 2,
}

/// <summary>
/// Recognises the restaurant foods USDA already publishes (Phase 3.5 R2, <c>docs/RESTAURANT_NUTRITION_STRATEGY.md</c> Tier 1)
/// so they can be labelled honestly and found by chain name. Labels only: no values are changed or added.
/// </summary>
public static partial class UsdaRestaurantFoods
{
    /// <summary>
    /// The chains SR Legacy names, spelled exactly as USDA writes the name's first part → how people write them. From the full
    /// SR Legacy food list (April 2018 release, 7,793 foods). "WEND'YS" is USDA's own typo for Wendy's.
    /// </summary>
    private static readonly (string Usda, string Display)[] Chains =
    [
        ("CARRABBA'S ITALIAN GRILL", "Carrabba's Italian Grill"),
        ("T.G.I. FRIDAY'S", "TGI Fridays"),
        ("LITTLE CAESARS", "Little Caesars"),
        ("CRACKER BARREL", "Cracker Barrel"),
        ("ON THE BORDER", "On The Border"),
        ("OLIVE GARDEN", "Olive Garden"),
        ("BURGER KING", "Burger King"),
        ("CHICK-FIL-A", "Chick-fil-A"),
        ("PAPA JOHN'S", "Papa John's"),
        ("McDONALD'S", "McDonald's"),
        ("APPLEBEE'S", "Applebee's"),
        ("PIZZA HUT", "Pizza Hut"),
        ("TACO BELL", "Taco Bell"),
        ("DOMINO'S", "Domino's"),
        ("POPEYES", "Popeyes"),
        ("DENNY'S", "Denny's"),
        ("WENDY'S", "Wendy's"),
        ("WEND'YS", "Wendy's"),
        ("SUBWAY", "Subway"),
        ("ARBY'S", "Arby's"),
        ("KFC", "KFC"),
    ];

    /// <summary>SR Legacy food groups that hold restaurant foods (food_category.csv).</summary>
    private static readonly HashSet<string> RestaurantCategories = new(StringComparer.OrdinalIgnoreCase) { "Fast Foods", "Restaurant Foods" };

    /// <summary>
    /// How people write a chain that USDA spells so differently that a substring search can't find it → words that do match
    /// USDA's spelling. Whole words or phrases only, case-insensitive.
    /// </summary>
    private static readonly (Regex Pattern, string Replacement)[] ChainAliases =
    [
        (new Regex(@"\b(t\.?\s?g\.?\s?i\.?\s?(friday'?s?|f\b)|tgif)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled), "fridays"),
        (new Regex(@"\bchi(c)?k\s*-?\s*fil\s*-?\s*a\b", RegexOptions.IgnoreCase | RegexOptions.Compiled), "chick-fil-a"),
        (new Regex(@"\bkentucky\s+fried\s+chicken\b", RegexOptions.IgnoreCase | RegexOptions.Compiled), "kfc"),
    ];

    public static UsdaRestaurantKind Classify(Food food)
    {
        if (food.Source is not (FoodSource.UsdaSrLegacy or FoodSource.UsdaSurvey)) return UsdaRestaurantKind.None;
        if (food.Source == FoodSource.UsdaSrLegacy && ChainOf(food.Name) is not null) return UsdaRestaurantKind.ChainItem;
        if (food.Source == FoodSource.UsdaSrLegacy && food.Category is { } c && RestaurantCategories.Contains(c)) return UsdaRestaurantKind.GenericEstimate;
        return RestaurantWords().IsMatch(food.Name) ? UsdaRestaurantKind.GenericEstimate : UsdaRestaurantKind.None;
    }

    /// <summary>The chain a USDA chain item is from, as people write it ("McDonald's"); null for anything else.</summary>
    public static string? Chain(Food food) =>
        food.Source == FoodSource.UsdaSrLegacy ? ChainOf(food.Name) : null;

    private static string? ChainOf(string name)
    {
        foreach (var (usda, display) in Chains)
        {
            // Case-sensitive: USDA writes chains in capitals, and "Subway" or "Popeyes" in ordinary text isn't a chain item.
            if (!name.StartsWith(usda, StringComparison.Ordinal)) continue;
            if (name.Length == usda.Length || name[usda.Length] is ',' or ' ') return display;
        }
        return null;
    }

    /// <summary>A query with chain names rewritten into words USDA's spelling contains ("chick fil a" → "chick-fil-a").</summary>
    public static string WithChainSpellings(string query)
    {
        foreach (var (pattern, replacement) in ChainAliases) query = pattern.Replace(query, replacement);
        return query;
    }

    /// <summary>"from fast food", "fast food / restaurant", "Fast foods, …", "Restaurant, Chinese, …", "restaurant-prepared".
    /// Not "Slim Fast" or "fast roasted".</summary>
    [GeneratedRegex(@"\b(fast[\s-]foods?|restaurants?)\b", RegexOptions.IgnoreCase)]
    private static partial Regex RestaurantWords();
}
