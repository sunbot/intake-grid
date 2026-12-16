using NutriPlan.Application.Abstractions;
using NutriPlan.Domain.Intelligence;
using NutriPlan.Domain.Recipes;

namespace NutriPlan.Application.Intelligence;

/// <param name="Grams">Known grams of this plant over the window (a minimum when <paramref name="SomeGramsUnknown"/>).</param>
public sealed record CountedPlantDto(string Id, string Name, string Category, IReadOnlyList<string> From, IReadOnlyList<DateOnly> Days,
    decimal Grams = 0, bool SomeGramsUnknown = false);

public sealed record MarkerWarningDto(string Code, string Message, decimal Grams);

/// <summary>
/// A marker over the window. <see cref="Measured"/> and <see cref="Estimated"/> are USDA's own values (estimated = calculated or
/// recipe-derived by USDA); <see cref="Imputed"/> was copied by USDA from a similar food. <see cref="LowerBound"/> is
/// measured + estimated. Shares are of the weighed grams; <see cref="NotWeighed"/> lists entries with no gram weight.
/// </summary>
/// <param name="Status">
/// Decided on the server from exact grams: "nothingLogged" (no diary entries), "unknown" (food logged, but none of it has a
/// reliable value, or nothing had a gram weight), "partial" (<see cref="LowerBound"/> is a minimum), "complete".
/// </param>
/// <param name="Reasons">Why a total isn't complete: unknown, assumed-zero, imputed, unspecified, below-detection, not-weighed.</param>
/// <param name="Unspecified">Amount from USDA values that don't say how they were obtained: kept apart, never added.</param>
public sealed record MarkerSummaryDto(string Id, string Name, string Unit,
    decimal Measured, decimal Estimated, decimal Imputed, decimal LowerBound,
    decimal? Coverage, decimal? LowConfidenceShare, decimal? UnknownShare, decimal WeighedGrams,
    IReadOnlyList<MarkerWarningDto> Warnings, IReadOnlyList<string> Sources,
    string Status = "complete", IReadOnlyList<string>? Reasons = null, decimal Unspecified = 0, decimal ReliableGrams = 0);

public sealed record IntelligenceWeekDto(
    DateOnly From, DateOnly To,
    string Status, string RulesVersion, IReadOnlyDictionary<string, string> Datasets,
    int PlantCount, bool IsMinimum,
    IReadOnlyList<CountedPlantDto> Plants, IReadOnlyList<CountedPlantDto> FungiAndAlgae,
    IReadOnlyDictionary<string, int> ByCategory,
    IReadOnlyList<string> Unclassified, IReadOnlyList<string> BelowThreshold, int DaysLogged,
    IReadOnlyList<MarkerSummaryDto> Markers, IReadOnlyList<string> NotWeighed);

/// <summary>
/// Plant variety and omega-3 over the last 7 days of the diary. Draft: built on a mapping not yet reviewed by a qualified
/// nutrition professional, so it reports counts and amounts only, with no targets or health claims.
/// </summary>
public sealed class IntelligenceService(
    IDiaryRepository diary, IFoodRepository foodsRepo, IRecipeRepository recipesRepo, INutritionReference reference, IClock clock)
{
    public const int WindowDays = 7;

    /// <param name="date">The window's last day (default: today).</param>
    /// <param name="clientToday">The app's own date, used when <paramref name="date"/> is not given.</param>
    public async Task<IntelligenceWeekDto> GetWeekAsync(DateOnly? date, DateOnly? clientToday = null, CancellationToken ct = default)
    {
        var to = date ?? clientToday ?? clock.Today;
        var from = to.AddDays(-(WindowDays - 1));
        var entries = await diary.GetRangeAsync(from, to, ct);

        var recipes = await LoadRecipesAsync(entries.Select(e => e.Item.RecipeId), ct);
        var foodIds = entries.Select(e => e.Item.FoodId)
            .Concat(recipes.Values.SelectMany(r => r.Ingredients.Select(i => i.FoodId)))
            .OfType<Guid>().Distinct().ToList();
        var foods = await foodsRepo.GetManyAsync(foodIds, ct);

        var calc = new IntelligenceCalculator(reference, foods, recipes);
        var analyses = entries.OrderBy(e => e.Date).ThenBy(e => e.LoggedAt).Select(e => calc.Analyse(e.Date, e.Item, ct)).ToList();
        var diversity = PlantDiversity.Count(analyses.SelectMany(a => a.PlantLines), from, to);
        var notWeighedCount = analyses.Sum(a => a.NotWeighed.Count);

        var markers = IntelligenceCalculator.Markers.Select(m =>
        {
            var total = MarkerTotal.Of(m.Unit, analyses.SelectMany(a => a.Markers[m.Id]));
            var reasons = total.Warnings.Select(w => w.Code).ToList();
            if (notWeighedCount > 0) reasons.Add("not-weighed");
            var status = entries.Count == 0 ? "nothingLogged" : total.Completeness switch
            {
                MarkerCompleteness.Empty or MarkerCompleteness.Unknown => "unknown",
                MarkerCompleteness.Partial => "partial",
                _ => notWeighedCount > 0 ? "partial" : "complete",
            };
            return new MarkerSummaryDto(m.Id, m.Name, UnitLabel(m.Unit),
                Amount(total.MeasuredAmount), Amount(total.EstimatedAmount), Amount(total.ImputedAmount), Amount(total.LowerBound),
                Share(total.Coverage), Share(total.LowConfidenceShare), Share(total.UnknownShare), Amount(total.TotalGrams),
                total.Warnings.Select(w => new MarkerWarningDto(w.Code, w.Message, Amount(w.Grams))).ToList(),
                total.Sources.Select(s => s.DatasetVersion).Distinct().Order(StringComparer.Ordinal).ToList(),
                status, reasons, Amount(total.UnspecifiedAmount), Amount(total.ReliableGrams));
        }).ToList();

        var info = reference.Info;
        return new IntelligenceWeekDto(from, to, info.Status, info.RulesVersion, info.Datasets,
            diversity.PlantCount, diversity.IsMinimum,
            diversity.Plants.Select(Dto).ToList(), diversity.FungiAndAlgae.Select(Dto).ToList(),
            diversity.ByCategory.ToDictionary(kv => CategoryName(kv.Key), kv => kv.Value),
            diversity.Unclassified, diversity.BelowThreshold,
            entries.Select(e => e.Date).Distinct().Count(),            // every logged day counts, even if nothing in it resolved
            markers, analyses.SelectMany(a => a.NotWeighed).Distinct(StringComparer.OrdinalIgnoreCase).Order(StringComparer.OrdinalIgnoreCase).ToList());
    }

    /// <summary>Loads the logged recipes and every recipe nested in them (bounded by the calculator's depth guard).</summary>
    private async Task<IReadOnlyDictionary<Guid, Recipe>> LoadRecipesAsync(IEnumerable<Guid?> ids, CancellationToken ct)
    {
        var all = new Dictionary<Guid, Recipe>();
        var next = ids.OfType<Guid>().Distinct().ToList();
        for (var depth = 0; next.Count > 0 && depth <= IntelligenceCalculator.MaxRecipeDepth; depth++)
        {
            var loaded = await recipesRepo.GetManyAsync(next, ct);
            foreach (var (id, r) in loaded) all[id] = r;
            next = loaded.Values.SelectMany(r => r.Ingredients.Select(i => i.RecipeId)).OfType<Guid>()
                .Where(id => !all.ContainsKey(id)).Distinct().ToList();
        }
        return all;
    }

    private static CountedPlantDto Dto(CountedPlant p) =>
        new(p.Type.Id, p.Type.Name, CategoryName(p.Type.Category), p.From, p.Days, Amount(p.KnownGrams), p.SomeGramsUnknown);

    public static string CategoryName(PlantCategory c) => c switch
    {
        PlantCategory.WholeGrain => "wholeGrain",
        _ => c.ToString().ToLowerInvariant(),
    };

    private static string UnitLabel(CompositionUnit u) => u switch
    {
        CompositionUnit.Gram => "g",
        CompositionUnit.Milligram => "mg",
        _ => "µg",
    };

    /// <summary>
    /// Amounts are returned exactly as calculated (decimal sums of USDA values × grams), never rounded: rounding a lower bound
    /// up would overstate it (0.0000005 g must not become 0.000001 g). Rounding down for display is the app's job.
    /// </summary>
    public static decimal Amount(decimal v) => v;

    /// <summary>Response schema the endpoint serves; the app asks for it with <c>schema=2</c> (server-decided marker status).</summary>
    public const int Schema = 2;

    /// <summary>Shares keep 6 places and never round a gap up to 1 or a positive share down to 0.</summary>
    public static decimal? Share(decimal? v)
    {
        if (v is not { } s) return null;
        var r = Math.Round(s, 6, MidpointRounding.AwayFromZero);
        return (r == 1 && s != 1) || (r == 0 && s != 0) ? s : r;
    }
}
