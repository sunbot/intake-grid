namespace NutriPlan.Application.Common;

/// <summary>
/// Who the AI calls in the current request are for, so usage is recorded and capped per person. Set by the service that
/// handles a person's request (Ask) for the duration of that call; the AI client reads it. Null (owner tools such as the
/// benchmark, background work) is recorded in the shared totals only and has no per-person cap.
/// </summary>
public static class AiCaller
{
    private static readonly AsyncLocal<Guid?> Current_ = new();

    public static Guid? Current => Current_.Value;

    /// <summary>Sets the caller until the returned scope is disposed.</summary>
    public static IDisposable Begin(Guid? user)
    {
        var previous = Current_.Value;
        Current_.Value = user;
        return new Scope(() => Current_.Value = previous);
    }

    private sealed class Scope(Action restore) : IDisposable
    {
        public void Dispose() => restore();
    }
}
