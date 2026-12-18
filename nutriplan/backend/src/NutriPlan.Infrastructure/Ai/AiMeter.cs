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

/// <summary>One person's AI use this month and today (UTC), for the owner's report.</summary>
public sealed record PersonUsage(Guid UserId, string Name, long Calls, decimal EstimatedUsd, decimal TodayUsd);

public sealed record UsageReport(DateOnly Month, decimal? MonthlyLimitUsd, IReadOnlyList<UsageRow> Rows)
{
    public decimal? DailyUserLimitUsd { get; init; }
    public IReadOnlyList<PersonUsage> People { get; init; } = [];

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
        var next = month.AddMonths(1);
        var today = Today();
        var people = await db.Database.SqlQuery<PersonUsage>($"""
            SELECT d.user_id, COALESCE(u.display_name, 'Removed account') AS name, SUM(d.calls)::bigint AS calls,
                   SUM(d.estimated_usd) AS estimated_usd, COALESCE(SUM(d.estimated_usd) FILTER (WHERE d.day = {today}), 0) AS today_usd
            FROM ai_usage_daily d LEFT JOIN app_users u ON u.id = d.user_id
            WHERE d.day >= {month} AND d.day < {next}
            GROUP BY d.user_id, u.display_name ORDER BY estimated_usd DESC
            """).ToListAsync(ct);
        return new(month, options.Value.MonthlyLimitUsd, rows) { DailyUserLimitUsd = options.Value.DailyUserLimitUsd, People = people };
    }

    public static DateOnly Today() => DateOnly.FromDateTime(DateTime.UtcNow);

    /// <summary>A person's estimated AI spend today (UTC).</summary>
    public async Task<decimal> SpentTodayAsync(Guid user, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>();
        var today = Today();
        return await db.Database.SqlQuery<decimal>($"""
            SELECT COALESCE(SUM(estimated_usd), 0) AS "Value" FROM ai_usage_daily WHERE day = {today} AND user_id = {user}
            """).SingleAsync(ct);
    }

    public async Task CheckAsync(DateOnly month, AiFeature feature, string model, CancellationToken ct)
    {
        // Per person first: the caller of this request (none for owner tools like the benchmark).
        if (feature != AiFeature.Benchmark && AiCaller.Current is { } user && options.Value.DailyUserLimitUsd is { } daily
            && await SpentTodayAsync(user, ct) >= daily)
            throw new SafeDiagnosticException("You've used today's AI allowance, so the built-in rules are used until tomorrow (UTC).");
        if (options.Value.MonthlyLimitUsd is null) return;
        if (Estimate(model, 0, 0) is null || (await ReportAsync(month, ct)).Paused)
            throw new SafeDiagnosticException("Cloud AI is paused by the monthly budget. Check AI usage in owner settings.");
    }

    private static DateOnly _pruned;

    public async Task RecordAsync(DateOnly month, AiFeature feature, string model, long elapsedMs,
        bool success, long? input, long? output)
    {
        var caller = feature == AiFeature.Benchmark ? null : AiCaller.Current;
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
            if (caller is { } user)
            {
                var today = Today();
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO ai_usage_daily (day, user_id, feature, calls, estimated_usd)
                    VALUES ({today}, {user}, {feature.ToString()}, 1, {cost ?? 0m})
                    ON CONFLICT (day, user_id, feature) DO UPDATE SET
                        calls = ai_usage_daily.calls + 1, estimated_usd = ai_usage_daily.estimated_usd + EXCLUDED.estimated_usd
                    """, timeout.Token);
                // Keep 90 days: pruned once a day per server.
                if (_pruned != today)
                {
                    _pruned = today;
                    var cutoff = today.AddDays(-90);
                    await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ai_usage_daily WHERE day < {cutoff}", timeout.Token);
                }
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning("AI usage could not be recorded ({ErrorType})", ex.GetType().Name);
        }
    }
}
