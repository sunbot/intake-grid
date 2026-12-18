using NutriPlan.Application.Abstractions;
using NutriPlan.Application.Assistant;
using NutriPlan.Application.Common;

namespace NutriPlan.Infrastructure.Ai;

/// <summary>Checks the person's new-idea quota (<see cref="AiQuota"/>) before the paid call; Ask then says no ideas were made and why.</summary>
public sealed class QuotaRecipeIdeaGenerator(ClaudeRecipeIdeaGenerator inner, AiQuota quota, ICurrentUser user) : IRecipeIdeaGenerator
{
    public bool IsAvailable => inner.IsAvailable;

    public Task<IReadOnlyList<RecipeIdea>> GenerateAsync(string request, int count, string? constraints, CancellationToken ct = default)
    {
        if (!quota.TryTakeIdeas(user.Id))
            throw new SafeDiagnosticException("You've asked for a lot of new ideas recently. Try again in a few minutes, or tomorrow if you've had 30 today.");
        return inner.GenerateAsync(request, count, constraints, ct);
    }
}
