using System.Text;
using System.Text.Json;
using NutriPlan.Application.Abstractions;
using NutriPlan.Application.Intelligence;
using NutriPlan.Domain.Diary;
using NutriPlan.Domain.Foods;
using NutriPlan.Domain.Intelligence;
using NutriPlan.Domain.Nutrients;
using NutriPlan.Domain.Recipes;
using NutriPlan.Infrastructure.Reference;

namespace NutriPlan.Infrastructure.Tests;

/// <summary>The shipped reference loads, holds USDA's own values, and refuses malformed data.</summary>
public class NutritionReferenceTests
{
    private static readonly Lazy<EmbeddedNutritionReference> Shipped = new(() => new EmbeddedNutritionReference());

    [Fact]
    public void The_shipped_reference_loads_and_matches_its_manifest()
    {
        var r = Shipped.Value;
        Assert.StartsWith("DRAFT", r.Info.Status);
        Assert.Equal("FoodData_Central_sr_legacy_food_csv_2018-04", r.Info.Datasets["sr_legacy"]);
        using var manifest = JsonDocument.Parse(File.ReadAllText(ReferencePath("manifest.json")));
        var rows = manifest.RootElement.GetProperty("rows");
        Assert.Equal(rows.GetProperty("food_plants").GetInt32(), r.FoodCount);
        Assert.Equal(rows.GetProperty("plant_types").GetInt32(), r.PlantTypes.Count);
        Assert.Equal(rows.GetProperty("markers").GetInt32(), r.MarkerCount);
    }

    [Fact]
    public void Values_keep_their_usda_state_and_provenance()
    {
        var r = Shipped.Value;
        var epa = r.Marker("175167", "epa");                       // Salmon, Atlantic, farmed, cooked (SR Legacy)
        Assert.Equal(ValueState.Measured, epa.State);
        Assert.Equal(0.862m, epa.Amount);
        Assert.Equal(CompositionUnit.Gram, epa.Unit);
        Assert.Equal("FoodData_Central_sr_legacy_food_csv_2018-04", epa.Provenance!.DatasetVersion);
        Assert.Equal("175167", epa.Provenance.RecordId);
        Assert.Equal(ValueState.Imputed, r.Marker("175167", "beta_carotene").State);
        Assert.Equal(ValueState.Unknown, r.Marker("999999999", "epa").State);   // no row: unknown, not zero
        Assert.Null(r.Marker("999999999", "epa").Amount);
    }

    [Fact]
    public void Plant_rows_and_dish_lists_are_readable()
    {
        var r = Shipped.Value;
        var oats = r.Food("169705")!;
        Assert.Equal(PlantDecision.Count, oats.Decision);
        Assert.Equal(PlantCategory.WholeGrain, oats.Plant!.Category);
        Assert.Equal(PlantDecision.NotCounted, r.Food("173468")!.Decision);      // salt
        var oatmeal = r.DishIngredients("2708384");                              // oatmeal made with milk, fat added
        Assert.Equal(4, oatmeal.Count);
        Assert.Contains(oatmeal, i => i.SurveyFdcId is not null && i.Description == "Milk, NFS");
        Assert.Empty(r.DishIngredients("not-a-dish"));
    }

    private static string ReferencePath(string name)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "NutriPlan.Infrastructure", "Reference"))) dir = dir.Parent;
        return Path.Combine(dir!.FullName, "src", "NutriPlan.Infrastructure", "Reference", name);
    }

    private static Func<string, Stream> With(string file, string content) => name =>
        name == file ? new MemoryStream(Encoding.UTF8.GetBytes(content)) : File.OpenRead(ReferencePath(name));

    [Theory]
    [InlineData("plant_types.csv", "id,name,category\nkale,kale,vegetable\nkale,kale,vegetable\n", "duplicate id")]
    [InlineData("plant_types.csv", "id,name,category\nkale,kale,leafy\n", "unknown plant category")]
    [InlineData("plant_types.csv", "name,id,category\n", "expected columns")]
    [InlineData("markers.csv", "fdc_id,dataset,marker,amount_per_100g,unit,state,derivation\n1,SR Legacy,epa,0,g,Measured,A\n", "above zero")]
    [InlineData("markers.csv", "fdc_id,dataset,marker,amount_per_100g,unit,state,derivation\n1,SR Legacy,epa,2,g,AssumedZero,Z\n", "does not fit")]
    [InlineData("markers.csv", "fdc_id,dataset,marker,amount_per_100g,unit,state,derivation\n1,SR Legacy,epa,-1,g,Estimated,x\n", "0 or more")]
    [InlineData("markers.csv", "fdc_id,dataset,marker,amount_per_100g,unit,state,derivation\n1,SR Legacy,epa,1,g,Estimated,x\n1,SR Legacy,epa,1,g,Estimated,x\n", "duplicate value")]
    [InlineData("markers.csv", "fdc_id,dataset,marker,amount_per_100g,unit,state,derivation\n1,SR Legacy,epa,1,IU,Estimated,x\n", "unknown unit")]
    [InlineData("markers.csv", "fdc_id,dataset,marker,amount_per_100g,unit,state,derivation\n1,Branded,epa,1,g,Estimated,x\n", "unknown dataset")]
    [InlineData("food_plants.csv", "fdc_id,dataset,description,usda_category,decision,plant_type,plant_name,plant_category,confidence,rule\n1,SR Legacy,X,Y,count,not-a-type,,,high,r\n", "not in plant_types")]
    [InlineData("food_plants.csv", "fdc_id,dataset,description,usda_category,decision,plant_type,plant_name,plant_category,confidence,rule\n1,SR Legacy,X,Y,maybe,,,,high,r\n", "unknown decision")]
    [InlineData("food_plants.csv", "fdc_id,dataset,description,usda_category,decision,plant_type,plant_name,plant_category,confidence,rule\n1,SR Legacy,X,Y,fungus_algae,kale,,,high,r\n", "fungus_algae must be")]
    [InlineData("food_plants.csv", "fdc_id,dataset,description,usda_category,decision,plant_type,plant_name,plant_category,confidence,rule\n1,SR Legacy,X,Y,not_counted,kale,,,high,r\n", "must not name")]
    [InlineData("dish_ingredients.csv", "dish_fdc_id,ingredient_fdc_id,ingredient_survey_fdc_id,grams,ingredient_usda_category,ingredient_description\n1,2,3,10,,x\n", "names both")]
    [InlineData("manifest.json", "{\"rules_version\":\"x\",\"status\":\"y\",\"datasets\":{\"foundation\":\"f\"}}", "is missing")]
    public void Malformed_reference_data_is_refused(string file, string content, string message)
    {
        var e = Assert.Throws<InvalidDataException>(() => new EmbeddedNutritionReference(With(file, content)));
        Assert.Contains(message, e.Message);
    }
}

/// <summary>
/// Compares the C# week calculation with an independent computation (scripts/nutritional-intelligence/reference_check.py)
/// that reads omega-3 values straight from USDA's raw files and applies the counting rules separately.
/// </summary>
public class IntelligenceReferenceCheckTests
{
    private sealed class Store(DateOnly today) : IDiaryRepository, IFoodRepository, IRecipeRepository, IClock
    {
        public List<DiaryEntry> Diary { get; } = [];
        public List<Food> Foods { get; } = [];
        public DateOnly Today => today;
        public DateTimeOffset Now => new(today.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        public Task<IReadOnlyList<DiaryEntry>> GetRangeAsync(DateOnly from, DateOnly to, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyList<DiaryEntry>>(Diary.Where(e => e.Date >= from && e.Date <= to).ToList());
        public Task<IReadOnlyDictionary<Guid, Food>> GetManyAsync(IEnumerable<Guid> ids, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyDictionary<Guid, Food>>(Foods.Where(f => ids.Contains(f.Id)).ToDictionary(f => f.Id));
        Task<IReadOnlyDictionary<Guid, Recipe>> IRecipeRepository.GetManyAsync(IEnumerable<Guid> ids, CancellationToken ct) =>
            Task.FromResult<IReadOnlyDictionary<Guid, Recipe>>(new Dictionary<Guid, Recipe>());
        public Task<DiaryEntry?> GetAsync(Guid id, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlySet<Guid>> GetLinkedPlanEntryIdsAsync(IReadOnlyCollection<Guid> planEntryIds, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<FrequentItem>> GetFrequentItemsAsync(int days, int limit, CancellationToken ct = default) => throw new NotSupportedException();
        public void Add(DiaryEntry entry) => throw new NotSupportedException();
        public void Remove(DiaryEntry entry) => throw new NotSupportedException();
        Task<Food?> IFoodRepository.GetAsync(Guid id, CancellationToken ct) => throw new NotSupportedException();
        public Task<Food?> FindByBarcodeAsync(string normalizedBarcode, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<Food?> FindBySourceAsync(FoodSource source, string sourceId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<FoodSearchRow>> SearchAsync(string query, int limit, CancellationToken ct = default) => throw new NotSupportedException();
        public void Add(Food food) => throw new NotSupportedException();
        Task<Recipe?> IRecipeRepository.GetAsync(Guid id, CancellationToken ct) => throw new NotSupportedException();
        public Task<Recipe?> FindByExternalIdAsync(RecipeOrigin origin, string externalId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<Recipe>> ListAsync(string? search = null, string? category = null, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<RecipeLink>> LinksAsync(CancellationToken ct = default) => throw new NotSupportedException();
        public void Add(Recipe recipe) => throw new NotSupportedException();
        public void Remove(Recipe recipe) => throw new NotSupportedException();
    }

    [Fact]
    public async Task The_service_matches_the_independent_python_computation()
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "intelligence_reference_check.json")));
        var store = new Store(new DateOnly(2026, 12, 15));
        foreach (var e in doc.RootElement.GetProperty("diary").EnumerateArray())
        {
            var source = e.GetProperty("dataset").GetString() switch
            {
                "SR Legacy" => FoodSource.UsdaSrLegacy, "Foundation" => FoodSource.UsdaFoundation, _ => FoodSource.UsdaSurvey,
            };
            var food = new Food(e.GetProperty("name").GetString()!, source, NutrientProfile.Empty,
                sourceId: e.GetProperty("fdcId").GetString(), category: e.GetProperty("category").GetString());
            store.Foods.Add(food);
            var date = store.Today.AddDays(-e.GetProperty("daysBeforeEnd").GetInt32());
            var item = e.GetProperty("grams").GetString() is { } g
                ? ItemSnapshot.ForFood(food.Id, food.Name, double.Parse(g, System.Globalization.CultureInfo.InvariantCulture), food.NutrientsPer100g)
                : ItemSnapshot.ForVolumeFood(food.Id, food.Name, 0, food.NutrientsPer100g);  // no gram weight
            store.Diary.Add(new DiaryEntry(date, MealSlot.Lunch, item));
        }

        var week = await new IntelligenceService(store, store, store, new EmbeddedNutritionReference(), store).GetWeekAsync(null);
        var x = doc.RootElement.GetProperty("expected");
        Assert.Equal(Strings(x, "plants"), week.Plants.Select(p => p.Id).Order(StringComparer.Ordinal));
        Assert.Equal(Strings(x, "fungiAndAlgae"), week.FungiAndAlgae.Select(p => p.Id).Order(StringComparer.Ordinal));
        Assert.Equal(x.GetProperty("plantCount").GetInt32(), week.PlantCount);
        Assert.Equal(Strings(x, "unclassified"), week.Unclassified);
        Assert.Equal(x.GetProperty("isMinimum").GetBoolean(), week.IsMinimum);
        Assert.Equal(Strings(x, "notWeighed"), week.NotWeighed);
        Assert.Equal(x.GetProperty("daysLogged").GetInt32(), week.DaysLogged);
        foreach (var m in x.GetProperty("markers").EnumerateObject())
        {
            var actual = week.Markers.Single(k => k.Id == m.Name);
            Assert.Equal(Dec(m.Value, "measured"), actual.Measured);
            Assert.Equal(Dec(m.Value, "estimated"), actual.Estimated);
            Assert.Equal(Dec(m.Value, "imputed"), actual.Imputed);
            Assert.Equal(Dec(m.Value, "lowerBound"), actual.LowerBound);
            Assert.Equal(Dec(m.Value, "weighedGrams"), actual.WeighedGrams);
            Assert.Equal(DecOrNull(m.Value, "coverage"), actual.Coverage);
            Assert.Equal(DecOrNull(m.Value, "unknownShare"), actual.UnknownShare);
        }
    }

    private static List<string> Strings(JsonElement e, string name) => e.GetProperty(name).EnumerateArray().Select(v => v.GetString()!).ToList();
    private static decimal Dec(JsonElement e, string name) => decimal.Parse(e.GetProperty(name).GetString()!, System.Globalization.CultureInfo.InvariantCulture);
    private static decimal? DecOrNull(JsonElement e, string name) => e.GetProperty(name).ValueKind == JsonValueKind.Null ? null : Dec(e, name);
}
