using System.Globalization;
using CsvHelper;
using CsvHelper.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using NutriPlan.Domain.Foods;
using NutriPlan.Domain.Nutrients;
using NutriPlan.Infrastructure.Persistence;

namespace NutriPlan.Infrastructure.Usda;

public sealed record FolateBackfillChange(Guid FoodId, string FoodName, string? Category, double FolateDfePer100g);

public sealed record FolateBackfillResult(int Candidates, IReadOnlyList<FolateBackfillChange> Changes, int LeftUnknown, bool Applied);

/// <summary>
/// Gives already-imported USDA Foundation foods the folate (as DFE) their USDA file publishes, by the same rule a fresh
/// import now uses (<see cref="UsdaImporter.FolateDfe"/>). The importer skips foods it has already imported, so without
/// this, foods imported before that rule existed never get folate.
///
/// Safe to re-run: only Foundation foods with no folate value are touched, and only folate is added (no other nutrient,
/// name, portion or id changes). Diary and plan entries keep their saved nutrition. Without <c>apply</c> it only reports.
/// Undo: remove nutrient 1190 from the foods listed in the run's output.
/// </summary>
public sealed class UsdaFolateBackfill(NutriPlanDbContext db, ILogger<UsdaFolateBackfill> logger)
{
    private static readonly CsvConfiguration Csv = new(CultureInfo.InvariantCulture) { HasHeaderRecord = true, MissingFieldFound = null, BadDataFound = null };
    private static readonly int[] FolateIds = [NutrientIds.FolateTotal, NutrientIds.FolicAcid, NutrientIds.FolateFood];

    /// <param name="folder">The extracted Foundation download (food_nutrient.csv).</param>
    public async Task<FolateBackfillResult> RunAsync(string folder, bool apply, CancellationToken ct = default)
    {
        var nutrientCsv = Path.Combine(folder, "food_nutrient.csv");
        if (!File.Exists(Path.Combine(folder, "foundation_food.csv")) || !File.Exists(nutrientCsv))
            throw new FileNotFoundException("Point to the extracted Foundation folder (foundation_food.csv, food_nutrient.csv).");

        var foods = (await db.Foods.Where(f => f.Source == FoodSource.UsdaFoundation && f.SourceId != null).ToListAsync(ct))
            .Where(f => !f.NutrientsPer100g.Has(NutrientIds.Folate)).ToList();
        var wanted = foods.Select(f => long.TryParse(f.SourceId, out var id) ? id : -1).Where(id => id > 0).ToHashSet();

        var published = new Dictionary<long, Dictionary<int, double>>();
        using (var reader = new CsvReader(new StreamReader(nutrientCsv), Csv))
        {
            foreach (var row in reader.GetRecords<UsdaImporter.UsdaFoodNutrientRow>())
            {
                if (row.fdc_id is not { } fdc || row.nutrient_id is not { } nid || row.amount is not { } amount) continue;
                if (!wanted.Contains(fdc) || !FolateIds.Contains(nid)) continue;
                if (!published.TryGetValue(fdc, out var map)) published[fdc] = map = [];
                map[nid] = amount;
            }
        }

        var changes = new List<FolateBackfillChange>();
        foreach (var food in foods)
        {
            if (!long.TryParse(food.SourceId, out var fdc) || !published.TryGetValue(fdc, out var map)) continue;
            if (UsdaImporter.FolateDfe(map, food.Name, food.Category) is not { } dfe) continue;
            changes.Add(new FolateBackfillChange(food.Id, food.Name, food.Category, dfe));
            if (apply)
            {
                var amounts = food.NutrientsPer100g.Amounts.ToDictionary(kv => kv.Key, kv => kv.Value);
                amounts[NutrientIds.Folate] = dfe;
                food.UpdateNutrients(new NutrientProfile(amounts));
            }
        }
        if (apply && changes.Count > 0) await db.SaveChangesAsync(ct);
        logger.LogInformation("Foundation folate backfill: {Changed} of {Candidates} foods without folate {Verb}", changes.Count, foods.Count, apply ? "updated" : "would be updated");
        return new FolateBackfillResult(foods.Count, changes, foods.Count - changes.Count, apply);
    }
}
