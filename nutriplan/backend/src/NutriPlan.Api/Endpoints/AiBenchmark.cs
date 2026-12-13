using System.Text.Json;
using Microsoft.Extensions.Options;
using NutriPlan.Application.Common;
using NutriPlan.Infrastructure.Ai;

namespace NutriPlan.Api.Endpoints;

public sealed record BenchmarkRequest(int? Index, string? Model, bool ConfirmPaid, string? Text);

// Only curated examples may reach the model. No diary, search, recipes or save services on this path.
internal static class AiBenchmark
{
    private static readonly Lazy<string[]> Cases = new(() =>
    {
        using var stream = typeof(AiBenchmark).Assembly.GetManifestResourceStream("BenchmarkCases")!;
        using var data = JsonDocument.Parse(stream);
        return data.RootElement.EnumerateArray().Select(c => c.GetProperty("text").GetString()!).ToArray();
    });

    public static string[] Models(IOptions<ClaudeOptions> options) => options.Value.IsConfigured
        ? new[] { "claude-haiku-5-5", "claude-sonnet-5-5", options.Value.InterpreterModel }.Distinct().ToArray()
        : [];

    public static async Task<IResult> RunAsync(BenchmarkRequest request, ClaudeInterpreter claude,
        IOptions<ClaudeOptions> options, CancellationToken ct)
    {
        if (!request.ConfirmPaid || request.Index is not int i ||
            i < 0 || i >= Cases.Value.Length || request.Text != Cases.Value[i])
            return Results.BadRequest(new { title = "Select a benchmark example and confirm the paid model." });

        if (!claude.IsAvailable) return Results.Problem(statusCode: 409, title: "Cloud AI is not configured.");
        if (request.Model is not string model || !Models(options).Contains(model))
            return Results.BadRequest(new { title = "Select an available benchmark model." });
        try
        {
            var parsed = await claude.BenchmarkAsync(Cases.Value[i], new DateOnly(2026, 12, 9), model, ct);
            return Results.Ok(new { model, parsed });
        }
        catch (SafeDiagnosticException ex)
        {
            return Results.Problem(statusCode: 409, title: ex.Message);
        }
    }
}
