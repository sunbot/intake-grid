using Microsoft.EntityFrameworkCore;
using NutriPlan.Infrastructure.Ai;
using NutriPlan.Api.Auth;
using NutriPlan.Application.Accounts;

namespace NutriPlan.Api.Endpoints;

public sealed record SessionDto(string State, string Message, AccountDto? User, string Subject)
{
    // Older servers omit this. Clients can then load targets and plans in parallel with the diary.
    public bool SupportsToday => true;
}
public sealed record CodeRequest(int Hours = 48, DateTimeOffset? AccessExpiresAt = null);
public sealed record RedeemRequest(string? Code)
{
    public override string ToString() => nameof(RedeemRequest);
}
public sealed record InviteRequest(string Email);
public sealed record SetActiveRequest(bool Active);

public static class AccountEndpoints
{
    /// <summary>Mapped outside the /api group's default policy: the session check must answer for signed-in but not invited accounts.</summary>
    public static void MapAccountEndpoints(this WebApplication app)
    {
        var g = app.MapGroup("/api/account").WithTags("Account");

        // Who am I, and do I have access? The subject is the caller's own Firebase user id (shown so the owner can be set up).
        g.MapGet("/session", async (HttpContext http, RequestAccount account, CancellationToken ct) =>
        {
            var result = await account.ResolveAsync(http.User, ct);
            var state = result.State.ToString();
            return new SessionDto(state, result.Allowed ? "Signed in." : AccessDeniedWriter.Message(state),
                result.User is { } u && result.Allowed ? AccountDto.From(u) : null, result.Subject);
        }).RequireAuthorization(AuthSetup.SignedIn);

        g.MapPost("/redeem", async (RedeemRequest r, HttpContext http, AccountService s, CancellationToken ct) =>
        {
            try
            {
                await s.RedeemAsync(AuthSetup.ToVerified(http.User), r.Code, ct);
                return Results.NoContent();
            }
            catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException or { InnerException: Npgsql.PostgresException { SqlState: "23505" } })
            {
                return Results.Conflict(new { title = "Invitation or account changed. Try again to check your registration." });
            }
        }).RequireAuthorization(AuthSetup.SignedIn).RequireRateLimiting("registration");

        var admin = g.MapGroup("").RequireAuthorization(AuthSetup.Owner);
        admin.MapGet("/ai-benchmark", AiBenchmark.Models);
        admin.MapPost("/ai-benchmark", AiBenchmark.RunAsync).RequireRateLimiting("benchmark");
        admin.MapGet("/ai-usage", (AiMeter meter, CancellationToken ct) => meter.ReportAsync(AiMeter.MonthUtc(), ct));
        admin.MapPost("/codes", async (CodeRequest r, HttpContext http, RequestAccount me, AccountService s, CancellationToken ct) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            return await s.CreateCodeAsync(me.User, r.Hours, r.AccessExpiresAt, ct);
        }).RequireRateLimiting("invitation-creation");
        admin.MapGet("/invitations", (RequestAccount me, AccountService s, CancellationToken ct) => s.ListInvitationsAsync(me.User, ct));
        admin.MapPost("/invitations", (InviteRequest r, RequestAccount me, AccountService s, CancellationToken ct) => s.InviteAsync(me.User, r.Email, ct)).RequireRateLimiting("invitation-creation");
        admin.MapDelete("/invitations/{id:guid}", async (Guid id, RequestAccount me, AccountService s, CancellationToken ct) =>
        {
            try { await s.RevokeInvitationAsync(me.User, id, ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { title = "Invitation already changed. Refresh People." }); }
            return Results.NoContent();
        });
        admin.MapGet("/users", (RequestAccount me, AccountService s, CancellationToken ct) => s.ListUsersAsync(me.User, ct));
        admin.MapPost("/users/{id:guid}/active", (Guid id, SetActiveRequest r, RequestAccount me, AccountService s, CancellationToken ct) =>
            s.SetActiveAsync(me.User, id, r.Active, ct));
    }
}
