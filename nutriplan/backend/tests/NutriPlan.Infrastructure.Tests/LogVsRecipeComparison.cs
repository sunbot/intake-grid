using System.Globalization;
using System.Text;
using Microsoft.EntityFrameworkCore;
using NutriPlan.Application.Foods;
using NutriPlan.Application.Recipes;
using NutriPlan.Domain.Recipes;
using NutriPlan.Infrastructure.Persistence;

namespace NutriPlan.Infrastructure.Tests;

/// <summary>
/// Audit tool: each line is matched twice against real USDA data, as a recipe ingredient (RecipeService) and as a food
/// you log or plan (FoodService.MatchAsync, the top result), so differences between the two paths show up line by line.
/// Runs only with NUTRIPLAN_AUDIT_DB; reads NUTRIPLAN_COMPARE_LINES (one ingredient per line); writes NUTRIPLAN_AUDIT_OUT.
/// </summary>
public class LogVsRecipeComparison
{
    private sealed class NoWeb : Application.Abstractions.IWebPageFetcher
    {
        public Task<string> GetHtmlAsync(Uri url, CancellationToken ct = default) => throw new NotSupportedException();
    }

    [AuditDbFact]
    public async Task Compare_recipe_and_logging_matches()
    {
        var cs = Environment.GetEnvironmentVariable(AuditDbFactAttribute.Variable)!;
        var input = Environment.GetEnvironmentVariable("NUTRIPLAN_COMPARE_LINES") ?? throw new InvalidOperationException("Set NUTRIPLAN_COMPARE_LINES");
        var output = Environment.GetEnvironmentVariable("NUTRIPLAN_AUDIT_OUT") ?? Path.Combine(Path.GetTempPath(), "compare.md");
        await using var db = new NutriPlanDbContext(new DbContextOptionsBuilder<NutriPlanDbContext>().UseNpgsql(cs).UseSnakeCaseNamingConvention().Options,
            new TestUser(Domain.Users.AppUser.LegacyOwnerId));
        await using var tx = await db.Database.BeginTransactionAsync();
        var foods = new FoodRepository(db);
        var foodService = new FoodService(foods, [], db);
        var recipes = new RecipeService(new RecipeRepository(db), foods, foodService, new NoWeb(), db);
        string N(double? v, string f = "0") => v is null ? "–" : v.Value.ToString(f, CultureInfo.InvariantCulture);
        var sb = new StringBuilder("| Line | Recipe match | g | kcal | P | Logging match | g | kcal | P |\n|---|---|---|---|---|---|---|---|---|\n");
        var lines = (await File.ReadAllLinesAsync(input)).Select(l => l.Trim()).Where(l => l.Length > 0 && !l.StartsWith('#')).ToList();
        var recipe = new Recipe("Compare", 1);
        recipe.SetIngredientLines(lines);
        await recipes.MatchIngredientsAsync(recipe, onlyUnmatched: false, default);
        var map = await foods.GetManyAsync(recipe.Ingredients.Where(i => i.FoodId is not null).Select(i => i.FoodId!.Value));
        double rp = 0, lp = 0;
        foreach (var i in recipe.Ingredients)
        {
            var f = i.FoodId is { } id ? map.GetValueOrDefault(id) : null;
            var rn = f is not null && i.Grams is { } g ? f.NutrientsFor(g) : null;
            var log = await foodService.MatchAsync(i.RawText, i.FoodText, i.Amount, i.Unit, null, 6, default);
            var top = log.Matches.FirstOrDefault();
            var lg = top?.Quantity.Grams;
            var lf = top is null ? null : await foods.GetAsync(top.Food.Id);
            var ln = lf is not null && lg is { } g2 ? lf.NutrientsFor(g2) : null;
            rp += rn?.Protein ?? 0; lp += ln?.Protein ?? 0;
            sb.AppendLine($"| {i.RawText} | {(f is null ? $"UNMATCHED ({i.ResolutionNote})" : f.Name)} | {N(i.Grams)} | {N(rn?.Calories)} | {N(rn?.Protein, "0.#")} | {top?.Food.Name ?? "none"} | {N(lg)} | {N(ln?.Calories)} | {N(ln?.Protein, "0.#")} |");
        }
        sb.AppendLine($"\n**Protein total:** recipe {rp:0.#} g · logging {lp:0.#} g");
        await tx.RollbackAsync();
        await File.WriteAllTextAsync(output, sb.ToString());
    }
}
