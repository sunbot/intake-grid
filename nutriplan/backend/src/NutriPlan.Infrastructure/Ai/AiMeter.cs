using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using NutriPlan.Application.Common;
using NutriPlan.Infrastructure.Persistence;

namespace NutriPlan.Infrastructure.Ai;

public enum AiFeature { Interpretation, Recipes, Benchmark }

public sealed record UsageRow(string Feature, string Model, long Calls, long Failures, long ElapsedMs,
    long InputTokens, long OutputTokens, decimal EstimatedUsd, long Unpriced);

public sealed record UsageReport(DateOnly Month, decimal? MonthlyLimitUsd, IReadOnlyList<UsageRow> Rows)
{
    public decimal EstimatedUsd => Rows.Sum(r => r.EstimatedUsd);
    public bool Paused => MonthlyLimitUsd is { } cap && (EstimatedUsd >= cap || Rows.Any(r => r.Unpriced > 0 && AiMeter.Estimate(r.Model, 0, 0) is null));
}

public sealed class AiMeter(IServiceScopeFactory scopes, IOptions<ClaudeOptions> options, ILogger<AiMeter> logger)
{
    public static DateOnly MonthUtc()
    {
        var now = DateTime.UtcNow;
        return new DateOnly(now.Year, now.Month, 1);
    }

    // Standard Claude API rates per million tokens. The app sends short, uncached, text-only requests.
    public static decimal? Estimate(string model, long input, long output)
    {
        decimal? rate = model switch
        {
            "claude-haiku-5-5" when input <= 100_000 => 0.10m,
            "claude-sonnet-5-5" => 2m,
            "claude-opus-5-5" => 4m,
            _ => null,
        };
        return rate * (input + 5m * output) / 1_000_000m;
    }

    public async Task<UsageReport> ReportAsync(DateOnly month, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>();
        var rows = await db.Database.SqlQuery<UsageRow>($"""
            SELECT feature, model, calls, failures, elapsed_ms, input_tokens, output_tokens, estimated_usd, unpriced
            FROM ai_usage WHERE month = {month} ORDER BY feature, model
            """).ToListAsync(ct);
        return new(month, options.Value.MonthlyLimitUsd, rows);
    }

    public async Task CheckAsync(DateOnly month, string model, CancellationToken ct)
    {
        if (options.Value.MonthlyLimitUsd is null) return;
        if (Estimate(model, 0, 0) is null || (await ReportAsync(month, ct)).Paused)
            throw new SafeDiagnosticException("Cloud AI is paused by the monthly budget. Check AI usage in owner settings.");
    }

    public async Task RecordAsync(DateOnly month, AiFeature feature, string model, long elapsedMs,
        bool success, long? input, long? output)
    {
        // A response can still be billable after a disconnect, refusal or JSON error.
        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>();
            var cost = input.HasValue && output.HasValue ? Estimate(model, input.Value, output.Value) : null;
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO ai_usage (month, feature, model, calls, failures, elapsed_ms, input_tokens, output_tokens, estimated_usd, unpriced)
                VALUES ({month}, {feature.ToString()}, {model}, 1, {(success ? 0 : 1)}, {elapsedMs},
                        {input ?? 0}, {output ?? 0}, {cost ?? 0m}, {(cost is null ? 1 : 0)})
                ON CONFLICT (month, feature, model) DO UPDATE SET
                    calls = ai_usage.calls + 1, failures = ai_usage.failures + EXCLUDED.failures,
                    elapsed_ms = ai_usage.elapsed_ms + EXCLUDED.elapsed_ms,
                    input_tokens = ai_usage.input_tokens + EXCLUDED.input_tokens,
                    output_tokens = ai_usage.output_tokens + EXCLUDED.output_tokens,
                    estimated_usd = ai_usage.estimated_usd + EXCLUDED.estimated_usd,
                    unpriced = ai_usage.unpriced + EXCLUDED.unpriced
                """, timeout.Token);
        }
        catch (Exception ex)
        {
            logger.LogWarning("AI usage could not be recorded ({ErrorType})", ex.GetType().Name);
        }
    }
}
