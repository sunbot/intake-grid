#:property PublishAot=false
#:project ../backend/src/NutriPlan.Application/NutriPlan.Application.csproj
// From nutriplan/, run "dotnet run scripts/benchmark-rules.cs" after changing cases or parser rules.
// This reference lets a test APK compare Nano with the real C# parser even on an older server.
using System.Text.Json;
using System.Text.Json.Serialization;
using NutriPlan.Application.Assistant;

const string dir = "mobile/src/features/benchmark/";
var options = new JsonSerializerOptions(JsonSerializerDefaults.Web) {
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    Converters = { new JsonStringEnumConverter() }
};
using var cases = JsonDocument.Parse(File.ReadAllText(dir + "cases.json"));
var rows = cases.RootElement.EnumerateArray().Select(c => {
    var text = c.GetProperty("text").GetString()!;
    var parsed = RuleBasedInterpreter.Interpret(text, new DateOnly(2026, 12, 9));
    return "  " + JsonSerializer.Serialize(new { text, parsed }, options);
});
File.WriteAllText(dir + "rules.json", "[\n" + string.Join(",\n", rows) + "\n]\n");
