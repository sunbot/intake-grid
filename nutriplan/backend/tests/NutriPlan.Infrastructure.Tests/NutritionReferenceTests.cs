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

    /// <summary>The shipped files with one replaced. By default the manifest's digest for that file is recomputed, so each test
    /// reaches the specific check it is about; <paramref name="keepChecksums"/> keeps the shipped digest (the edit must be caught).</summary>
    private static Func<string, Stream> With(string file, string content, bool keepChecksums = false) => name =>
    {
        if (name == file) return new MemoryStream(Encoding.UTF8.GetBytes(content));
        if (name == "manifest.json" && !keepChecksums && file != "manifest.json")
        {
            var json = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(ReferencePath(name)))!.AsObject();
            json["sha256"]![file] = Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(content)));
            return new MemoryStream(Encoding.UTF8.GetBytes(json.ToJsonString()));
        }
        return File.OpenRead(ReferencePath(name));
    };

    /// <summary>The shipped manifest edited by <paramref name="edit"/>; every other file as shipped.</summary>
    private static Func<string, Stream> WithManifest(Action<System.Text.Json.Nodes.JsonObject> edit, string? file = null, string? content = null) => name =>
    {
        if (name == file) return new MemoryStream(Encoding.UTF8.GetBytes(content!));
        if (name != "manifest.json") return File.OpenRead(ReferencePath(name));
        var json = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(ReferencePath(name)))!.AsObject();
        edit(json);
        return new MemoryStream(Encoding.UTF8.GetBytes(json.ToJsonString()));
    };

    [Theory]
    [InlineData("markers.csv")]
    [InlineData("food_plants.csv")]
    public void A_file_without_a_digest_is_refused_even_when_its_row_count_matches(string file)
    {
        // Review of #108: with the markers.csv digest removed, salmon EPA edited from 0.862 to 0.962 loaded.
        var markers = File.ReadAllText(ReferencePath("markers.csv"));
        var edited = markers.Replace(",epa,0.862,", ",epa,0.962,");
        Assert.NotEqual(markers, edited);
        var e = Assert.Throws<InvalidDataException>(() => new EmbeddedNutritionReference(
            WithManifest(j => j["sha256"]!.AsObject().Remove(file), "markers.csv", edited)));
        Assert.Equal($"manifest.json: sha256 for {file} is missing or malformed.", e.Message);
        var noDigests = Assert.Throws<InvalidDataException>(() => new EmbeddedNutritionReference(WithManifest(j => j.Remove("sha256"))));
        Assert.Equal("manifest.json: 'sha256' is missing.", noDigests.Message);
    }

    [Fact]
    public void A_same_length_edit_is_caught_by_the_digest()
    {
        var edited = File.ReadAllText(ReferencePath("markers.csv")).Replace(",epa,0.862,", ",epa,0.962,");
        var e = Assert.Throws<InvalidDataException>(() => new EmbeddedNutritionReference(With("markers.csv", edited, keepChecksums: true)));
        Assert.Equal("markers.csv: contents don't match manifest.json (truncated, edited, or from another build).", e.Message);
    }

    /// <summary>The shipped dish_ingredients.csv without the oats row of dish 2708384 (weights 240, 5, 0.4 and 40 g).</summary>
    private static string WithoutOats()
    {
        var lines = File.ReadAllLines(ReferencePath("dish_ingredients.csv"));
        var oats = lines.Single(l => l.StartsWith("2708384,173904,"));
        return string.Join("\n", lines.Where(l => l != oats)) + "\n";
    }

    [Fact]
    public void A_dish_missing_one_ingredient_row_fails_before_its_weights_are_renormalised()
    {
        var byCount = Assert.Throws<InvalidDataException>(() => new EmbeddedNutritionReference(With("dish_ingredients.csv", WithoutOats())));
        Assert.Contains("dish_ingredients.csv: 18583 rows, but manifest.json says 18584", byCount.Message);
        var byHash = Assert.Throws<InvalidDataException>(() => new EmbeddedNutritionReference(With("dish_ingredients.csv", WithoutOats(), keepChecksums: true)));
        Assert.Contains("dish_ingredients.csv: contents don't match manifest.json", byHash.Message);
    }

    [Theory]
    [InlineData("plant_types.csv", "id,name,category\n")]
    [InlineData("food_plants.csv", "fdc_id,dataset,description,usda_category,decision,plant_type,plant_name,plant_category,confidence,rule\n")]
    [InlineData("dish_ingredients.csv", "dish_fdc_id,ingredient_fdc_id,ingredient_survey_fdc_id,grams,ingredient_usda_category,ingredient_description\n")]
    [InlineData("markers.csv", "fdc_id,dataset,marker,amount_per_100g,unit,state,derivation\n")]
    public void A_header_only_file_is_refused_and_named(string file, string headerOnly)
    {
        var e = Assert.Throws<InvalidDataException>(() => new EmbeddedNutritionReference(With(file, headerOnly)));
        Assert.StartsWith(file, e.Message.Replace("food_plants.csv", "food_plants.csv"));
    }

    [Theory]
    [InlineData("manifest.json")]
    [InlineData("markers.csv")]
    public void A_missing_resource_is_named(string file)
    {
        var e = Assert.Throws<InvalidDataException>(() => new EmbeddedNutritionReference(name =>
            name == file ? throw new FileNotFoundException(name) : File.OpenRead(ReferencePath(name))));
        Assert.Equal($"Reference file {file} is missing from the build.", e.Message);
    }

    [Fact]
    public void The_shipped_files_match_their_checksums_and_categories_agree()
    {
        using var manifest = JsonDocument.Parse(File.ReadAllText(ReferencePath("manifest.json")));
        Assert.Equal(4, manifest.RootElement.GetProperty("sha256").EnumerateObject().Count());
        var r = Shipped.Value;                                                   // loads with checksums on
        Assert.Equal(PlantCategory.Herb, r.Food("169997")!.Plant!.Category);    // cilantro: one category everywhere
        Assert.Equal(PlantCategory.Legume, r.Food("170070")!.Plant!.Category);  // winged bean
    }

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
    [InlineData("food_plants.csv", "fdc_id,dataset,description,usda_category,decision,plant_type,plant_name,plant_category,confidence,rule\n1,SR Legacy,X,Y,count,cilantro,cilantro,vegetable,high,r\n", "is Herb in plant_types.csv")]
    [InlineData("markers.csv", "fdc_id,dataset,marker,amount_per_100g,unit,state,derivation\n1,SR Legacy,epa,1,g,Guessed,x\n", "does not fit")]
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
        public List<Recipe> Recipes { get; } = [];
        public DateOnly Today => today;
        public DateTimeOffset Now => new(today.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        public Task<IReadOnlyList<DiaryEntry>> GetRangeAsync(DateOnly from, DateOnly to, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyList<DiaryEntry>>(Diary.Where(e => e.Date >= from && e.Date <= to).ToList());
        public Task<IReadOnlyDictionary<Guid, Food>> GetManyAsync(IEnumerable<Guid> ids, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyDictionary<Guid, Food>>(Foods.Where(f => ids.Contains(f.Id)).ToDictionary(f => f.Id));
        Task<IReadOnlyDictionary<Guid, Recipe>> IRecipeRepository.GetManyAsync(IEnumerable<Guid> ids, CancellationToken ct) =>
            Task.FromResult<IReadOnlyDictionary<Guid, Recipe>>(Recipes.Where(r => ids.Contains(r.Id)).ToDictionary(r => r.Id));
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
        var root = doc.RootElement;
        var end = DateOnly.Parse(root.GetProperty("end").GetString()!, System.Globalization.CultureInfo.InvariantCulture);
        var store = new Store(end);
        var inv = System.Globalization.CultureInfo.InvariantCulture;

        var foods = new Dictionary<string, Food>();
        foreach (var f in root.GetProperty("foods").EnumerateObject())
        {
            var source = f.Value.GetProperty("dataset").GetString() == "Foundation" ? FoodSource.UsdaFoundation : FoodSource.UsdaSrLegacy;
            foods[f.Name] = new Food(f.Value.GetProperty("name").GetString()!, source, NutrientProfile.Empty, sourceId: f.Name,
                category: f.Value.GetProperty("category").GetString());
        }
        foreach (var f in root.GetProperty("survey").EnumerateObject())
            foods[f.Name] = new Food(f.Value.GetProperty("name").GetString()!, FoodSource.UsdaSurvey, NutrientProfile.Empty, sourceId: f.Name,
                category: f.Value.GetProperty("category").GetString());
        store.Foods.AddRange(foods.Values);

        // Recipes, built in dependency order (a line may use another recipe).
        var recipeJson = root.GetProperty("recipes").EnumerateObject().ToDictionary(p => p.Name, p => p.Value);
        var recipes = new Dictionary<string, Recipe>();
        Recipe Build(string id)
        {
            if (recipes.TryGetValue(id, out var done)) return done;
            var j = recipeJson[id];
            var r = new Recipe(j.GetProperty("name").GetString()!, j.GetProperty("servings").GetDouble());
            var lines = new List<RecipeIngredient>();
            var pos = 1;
            foreach (var l in j.GetProperty("lines").EnumerateArray())
            {
                var line = new RecipeIngredient { Position = pos++, Status = IngredientMatchStatus.Confirmed };
                if (l.TryGetProperty("food", out var fid)) { var f = foods[fid.GetString()!]; line.FoodText = f.Name; line.UseFood(f.Id, f.Name, l.GetProperty("grams").GetDouble()); }
                else if (l.TryGetProperty("recipe", out var rid)) { var sub = Build(rid.GetString()!); line.FoodText = sub.Name; line.UseRecipe(sub.Id, sub.Name, l.GetProperty("servings").GetDouble(), null); }
                else if (l.TryGetProperty("unmatched", out var u)) { line.FoodText = u.GetString()!; line.Status = IngredientMatchStatus.Unmatched; }
                else { line.FoodText = l.GetProperty("ignored").GetString()!; line.Status = IngredientMatchStatus.Ignored; }
                lines.Add(line);
            }
            r.ReplaceIngredients(lines);
            return recipes[id] = r;
        }
        foreach (var id in recipeJson.Keys) Build(id);
        store.Recipes.AddRange(recipes.Values);

        var reference = new EmbeddedNutritionReference();
        var weeks = root.GetProperty("weeks").EnumerateArray().ToList();
        Assert.Equal(["mixed", "complete"], weeks.Select(w => w.GetProperty("name").GetString()));
        foreach (var wk in weeks)       // the same foods and recipes, a fresh diary per week
        {
            store.Diary.Clear();
            foreach (var e in wk.GetProperty("diary").EnumerateArray())
            {
                var date = end.AddDays(-e.GetProperty("daysBeforeEnd").GetInt32());
                var id = e.GetProperty("id").GetString()!;
                var amount = e.GetProperty("amount").GetString();
                ItemSnapshot item;
                if (e.GetProperty("kind").GetString() == "recipe")
                {
                    var r = recipes[id];
                    var servings = double.Parse(amount!, inv);
                    item = new ItemSnapshot(ItemKind.Recipe, null, r.Id, r.Name, servings, "serving", null, NutrientProfile.Empty) { Servings = servings };
                }
                else
                {
                    var f = foods[id];
                    item = amount is null ? ItemSnapshot.ForVolumeFood(f.Id, f.Name, 0, f.NutrientsPer100g)   // no gram weight
                        : ItemSnapshot.ForFood(f.Id, f.Name, double.Parse(amount, inv), f.NutrientsPer100g);
                }
                store.Diary.Add(new DiaryEntry(date, MealSlot.Lunch, item));
            }

            var week = await new IntelligenceService(store, store, store, reference, store).GetWeekAsync(end);
            var x = wk.GetProperty("expected");
            var expectedPlants = x.GetProperty("plants").EnumerateArray().ToList();
            Assert.Equal(expectedPlants.Select(p => p.GetProperty("id").GetString()), week.Plants.Select(p => p.Id).Order(StringComparer.Ordinal));
            foreach (var p in expectedPlants)
            {
                var actual = week.Plants.Single(a => a.Id == p.GetProperty("id").GetString());
                Assert.Equal(Dec(p, "grams"), Six(actual.Grams));                                   // grams per plant, before any totals
                Assert.Equal(p.GetProperty("someGramsUnknown").GetBoolean(), actual.SomeGramsUnknown);
                Assert.Equal(p.GetProperty("days").GetInt32(), actual.Days.Count);
            }
            Assert.Equal(Strings(x, "fungiAndAlgae"), week.FungiAndAlgae.Select(p => p.Id).Order(StringComparer.Ordinal));
            Assert.Equal(x.GetProperty("plantCount").GetInt32(), week.PlantCount);
            Assert.Equal(Strings(x, "unclassified"), week.Unclassified);
            Assert.Equal(x.GetProperty("isMinimum").GetBoolean(), week.IsMinimum);
            Assert.Equal(Strings(x, "notWeighed"), week.NotWeighed);
            Assert.Equal(x.GetProperty("daysLogged").GetInt32(), week.DaysLogged);
            foreach (var m in x.GetProperty("markers").EnumerateObject())
            {
                var actual = week.Markers.Single(k => k.Id == m.Name);
                Assert.Equal(m.Value.GetProperty("status").GetString(), actual.Status);
                Assert.Equal(Dec(m.Value, "measured"), Six(actual.Measured));
                Assert.Equal(Dec(m.Value, "estimated"), Six(actual.Estimated));
                Assert.Equal(Dec(m.Value, "imputed"), Six(actual.Imputed));
                Assert.Equal(Dec(m.Value, "unspecified"), Six(actual.Unspecified));
                Assert.Equal(Dec(m.Value, "lowerBound"), Six(actual.LowerBound));
                Assert.Equal(Dec(m.Value, "weighedGrams"), Six(actual.WeighedGrams));
                Assert.Equal(Dec(m.Value, "reliableGrams"), Six(actual.ReliableGrams));
                Assert.Equal(DecOrNull(m.Value, "coverage"), actual.Coverage);
                Assert.Equal(DecOrNull(m.Value, "unknownShare"), actual.UnknownShare);
            }
        }
    }

    private static List<string> Strings(JsonElement e, string name) => e.GetProperty(name).EnumerateArray().Select(v => v.GetString()!).ToList();
    /// <summary>The fixture's six-place convention (reference_check.py q6), applied here only: the API returns exact amounts,
    /// and a quotient such as a dish share has more digits than the two languages agree on. A positive value is never rounded to 0.</summary>
    private static decimal Six(decimal v)
    {
        var r = Math.Round(v, 6, MidpointRounding.AwayFromZero);
        return r == 0 && v != 0 ? v : r;
    }

    private static decimal Dec(JsonElement e, string name) => decimal.Parse(e.GetProperty(name).GetString()!, System.Globalization.CultureInfo.InvariantCulture);
    private static decimal? DecOrNull(JsonElement e, string name) => e.GetProperty(name).ValueKind == JsonValueKind.Null ? null : Dec(e, name);
}
