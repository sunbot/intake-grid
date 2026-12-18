using System.Collections.Concurrent;

namespace NutriPlan.Application.Assistant;

/// <summary>
/// Short-term abuse limits for Ask, so a script can't fire calls in a burst. Ordinary messages are limited per minute at
/// the endpoint (rate limiter "assistant"); new recipe ideas, which use the most expensive model, also per minute here.
/// In memory on purpose (losing a one-minute count on restart changes nothing). The durable limits are in the database:
/// the per-person daily allowance (<c>Claude:DailyUserLimitUsd</c>, $0.50) and the monthly budget (<c>Claude:MonthlyLimitUsd</c>).
/// </summary>
public sealed class AiQuota(TimeProvider? time = null)
{
    /// <summary>Longest message Ask accepts. A minute of speech is about 900 characters.</summary>
    public const int MaxMessageLength = 1000;
    /// <summary>Messages per person per minute (endpoint rate limit).</summary>
    public const int MessagesPerMinute = 20;
    public const int IdeasPerMinute = 5;

    private readonly TimeProvider _time = time ?? TimeProvider.System;
    private readonly ConcurrentDictionary<Guid, List<DateTimeOffset>> _ideas = new();

    /// <summary>Counts one request for new ideas and returns true, or returns false (counting nothing) when over a limit.</summary>
    public bool TryTakeIdeas(Guid user)
    {
        var now = _time.GetUtcNow();
        var times = _ideas.GetOrAdd(user, _ => []);
        lock (times)
        {
            times.RemoveAll(t => now - t >= TimeSpan.FromMinutes(1));
            if (times.Count >= IdeasPerMinute) return false;
            times.Add(now);
            return true;
        }
    }
}
