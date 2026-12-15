namespace NutriPlan.Domain.Intelligence;

public enum PlantCategory { Vegetable, Fruit, Legume, Nut, Seed, WholeGrain, Herb, Spice, Fungus, Alga }

/// <summary>A plant type from the reviewed list ("blueberry", "kidney bean"). Fungi and algae are kept apart from plants.</summary>
public sealed record PlantType(string Id, string Name, PlantCategory Category)
{
    public bool IsPlant => Category is not (PlantCategory.Fungus or PlantCategory.Alga);
}

/// <summary>How a food was classified for counting. Only <see cref="Unclassified"/> means "we don't know".</summary>
public enum ClassificationStatus
{
    /// <summary>Classified: it has the plant types listed (possibly none, e.g. white bread or salt).</summary>
    Classified,
    /// <summary>No usable classification (not in the list, needs review, a mixed food without its ingredients, a user or branded food).</summary>
    Unclassified,
}

/// <summary>One plant found in one logged entry. Grams null = the amount of that ingredient isn't known.</summary>
public sealed record PlantHit(PlantType Type, decimal? Grams);

/// <summary>A diary entry ready for counting: what it is, when it was eaten, and what plants it contains.</summary>
public sealed record DiaryPlantLine(DateOnly Date, string EntryName, ClassificationStatus Status, IReadOnlyList<PlantHit> Plants);

/// <summary>Counting parameters. Defaults follow the recommended choices in docs/nutritional-intelligence/COUNTING_RULES.md.</summary>
public sealed record DiversityRules
{
    /// <summary>Rule 2.7: an ingredient counts only from this many grams. 0 = any logged amount above zero (an unknown amount still counts).</summary>
    public decimal MinimumGrams { get; init; }
    public static DiversityRules Recommended { get; } = new();
}

/// <summary>A counted plant type and the entries it came from (for "why is this here?").</summary>
/// <param name="KnownGrams">Grams of this plant over the window from portions whose amount is known.</param>
/// <param name="SomeGramsUnknown">True when at least one portion had no known amount (KnownGrams is then a minimum).</param>
public sealed record CountedPlant(PlantType Type, IReadOnlyList<string> From, IReadOnlyList<DateOnly> Days,
    decimal KnownGrams = 0, bool SomeGramsUnknown = false);

public sealed record DiversityResult(
    DateOnly From, DateOnly To,
    IReadOnlyList<CountedPlant> Plants,
    IReadOnlyList<CountedPlant> FungiAndAlgae,
    IReadOnlyDictionary<PlantCategory, int> ByCategory,
    IReadOnlyList<string> Unclassified,
    IReadOnlyList<string> BelowThreshold,
    int DaysLogged)
{
    public int PlantCount => Plants.Count;
    /// <summary>True when anything logged couldn't be classified: the count is then "at least".</summary>
    public bool IsMinimum => Unclassified.Count > 0;
}

/// <summary>
/// Counts distinct plant types eaten in a window (rules 2.1–2.14). Pure and deterministic: the same lines give the same
/// result in any order. Repeats count once; planned meals never reach this (the caller passes diary entries only).
/// </summary>
public static class PlantDiversity
{
    public static DiversityResult Count(IEnumerable<DiaryPlantLine> lines, DateOnly from, DateOnly to, DiversityRules? rules = null)
    {
        if (to < from) throw new ArgumentException("The window ends before it starts.");
        rules ??= DiversityRules.Recommended;
        if (rules.MinimumGrams < 0) throw new ArgumentOutOfRangeException(nameof(rules), "Minimum grams cannot be negative.");

        var inWindow = lines.Where(l => l.Date >= from && l.Date <= to).ToList();
        var found = new Dictionary<string, (PlantType Type, SortedSet<string> From, SortedSet<DateOnly> Days)>();
        var grams = new Dictionary<string, (decimal Known, bool AnyUnknown)>();
        var unclassified = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
        var below = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);

        // Rule 2.7 applies to a plant's total grams within each day across that day's entries.
        foreach (var day in inWindow.GroupBy(l => l.Date))
        {
            foreach (var l in day.Where(l => l.Status == ClassificationStatus.Unclassified)) unclassified.Add(l.EntryName);
            var hits = day.Where(l => l.Status == ClassificationStatus.Classified)
                .SelectMany(l => l.Plants.Select(p => (Line: l, Hit: p)))
                .GroupBy(x => x.Hit.Type.Id);
            foreach (var g in hits)
            {
                var known = g.Where(x => x.Hit.Grams is not null).Sum(x => x.Hit.Grams!.Value);
                var anyUnknown = g.Any(x => x.Hit.Grams is null);
                if (g.All(x => x.Hit.Grams is 0m)) continue;                 // logged with no amount at all
                var counts = rules.MinimumGrams == 0 ? known > 0 || anyUnknown : known >= rules.MinimumGrams;
                var type = g.First().Hit.Type;
                if (!counts) { below.Add(type.Name); continue; }
                if (!found.TryGetValue(type.Id, out var f)) found[type.Id] = f = (type, new(StringComparer.OrdinalIgnoreCase), new());
                foreach (var x in g) f.From.Add(x.Line.EntryName);
                f.Days.Add(day.Key);
                var sofar = grams.GetValueOrDefault(type.Id);
                grams[type.Id] = (sofar.Known + known, sofar.AnyUnknown || anyUnknown);
            }
        }
        foreach (var t in found.Keys) below.Remove(found[t].Type.Name);

        var all = found.Values.OrderBy(v => v.Type.Category).ThenBy(v => v.Type.Name, StringComparer.Ordinal)
            .Select(v => new CountedPlant(v.Type, v.From.ToList(), v.Days.ToList(), grams[v.Type.Id].Known, grams[v.Type.Id].AnyUnknown)).ToList();
        var plants = all.Where(p => p.Type.IsPlant).ToList();
        var byCategory = plants.GroupBy(p => p.Type.Category).ToDictionary(g => g.Key, g => g.Count());
        return new DiversityResult(from, to, plants, all.Where(p => !p.Type.IsPlant).ToList(), byCategory,
            unclassified.ToList(), below.ToList(), inWindow.Select(l => l.Date).Distinct().Count());
    }
}
