using System.Collections.Concurrent;

namespace NutriPlan.Application.Assistant;

/// <summary>
/// Abuse limits for Ask, so one account (or a stolen sign-in) can't run up the Claude bill. Ordinary messages are limited
/// per minute at the endpoint (rate limiter "assistant"); new recipe ideas, which use the most expensive model, are also
/// limited here per person per minute and per day. In memory: it resets when the server restarts and assumes one
/// instance (like <c>IdempotencyStore</c>); the monthly budget (<c>Claude:MonthlyLimitUsd</c>) is the durable cap.
/// </summary>
public sealed class AiQuota(TimeProvider? time = null)
{
    /// <summary>Longest message Ask accepts. A minute of speech is about 900 characters.</summary>
    public const int MaxMessageLength = 1000;
    /// <summary>Messages per person per minute (endpoint rate limit).</summary>
    public const int MessagesPerMinute = 20;
    public const int IdeasPerMinute = 5;
    public const int IdeasPerDay = 30;

    private readonly TimeProvider _time = time ?? TimeProvider.System;
    private readonly ConcurrentDictionary<Guid, List<DateTimeOffset>> _ideas = new();

    /// <summary>Counts one request for new ideas and returns true, or returns false (counting nothing) when over a limit.</summary>
    public bool TryTakeIdeas(Guid user)
    {
        var now = _time.GetUtcNow();
        var times = _ideas.GetOrAdd(user, _ => []);
        lock (times)
        {
            times.RemoveAll(t => now - t >= TimeSpan.FromDays(1));
            if (times.Count >= IdeasPerDay || times.Count(t => now - t < TimeSpan.FromMinutes(1)) >= IdeasPerMinute) return false;
            times.Add(now);
            return true;
        }
    }
}
