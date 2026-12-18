using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NutriPlan.Api.Auth;
using NutriPlan.Api.Endpoints;
using NutriPlan.Application;
using NutriPlan.Application.Common;
using NutriPlan.Infrastructure;
using NutriPlan.Infrastructure.Configuration;
using NutriPlan.Infrastructure.Persistence;
using NutriPlan.Infrastructure.Usda;

var builder = WebApplication.CreateBuilder(args);

// Paprika exports embed every recipe photo; a real library is easily past Kestrel's 30 MB default.
const long MaxUploadBytes = 300L * 1024 * 1024;
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = MaxUploadBytes);
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(o => o.MultipartBodyLengthLimit = MaxUploadBytes);

// Local development: pick up DATABASE_URL etc. from .env.local / .env (e.g. written by `neon deploy`).
// Real environment variables, user-secrets and appsettings take precedence over these files.
builder.Configuration.AddDotEnvFiles();

// Hosts like Render/Railway/Fly pass the port to listen on in $PORT.
if (Environment.GetEnvironmentVariable("PORT") is { Length: > 0 } port)
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddProblemDetails();
builder.AddIntakeGridAuth();
// Fill the Gaps thresholds (snack/meal calorie windows, portion limits, …) can be tuned with GapFill__* settings.
builder.Services.Configure<NutriPlan.Domain.Planning.GapFillPolicy>(builder.Configuration.GetSection("GapFill"));
builder.Services.AddSingleton<NutriPlan.Application.Common.IdempotencyStore>();
builder.Services.AddOpenApi();
builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
    o.SerializerOptions.Converters.Add(new NutrientProfileJsonConverter());
});
// Smaller responses (JSON and the web app's files) matter on mobile data and a slow free-tier link.
builder.Services.AddResponseCompression();
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));

// Routes that call external food databases: a bounded number per minute, so a runaway client can't exhaust the
// USDA key's hourly allowance (1,000 requests/hour) or get the key blocked.
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    // Per signed-in user, so one person's searching can't use up everyone else's allowance.
    o.AddFixedWindowLimiter("benchmark", limit => { limit.PermitLimit = 15; limit.Window = TimeSpan.FromMinutes(1); });
    o.AddFixedWindowLimiter("invitation-creation", limit => { limit.PermitLimit = 60; limit.Window = TimeSpan.FromMinutes(1); });
    o.AddPolicy("registration", ctx => System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
        ctx.User.FindFirst("sub")!.Value,
        _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) }));
    o.AddPolicy("external-food", ctx => System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
        ctx.User.FindFirst("sub")?.Value ?? "anonymous",
        _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    // Ask calls Claude: a bounded number of messages per person per minute (new recipe ideas have their own, tighter
    // quota in AiQuota), so a runaway script or stolen sign-in can't run up the bill.
    o.AddPolicy("assistant", ctx => System.Threading.RateLimiting.RateLimitPartition.GetFixedWindowLimiter(
        ctx.User.FindFirst("sub")?.Value ?? "anonymous",
        _ => new System.Threading.RateLimiting.FixedWindowRateLimiterOptions { PermitLimit = NutriPlan.Application.Assistant.AiQuota.MessagesPerMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    o.OnRejected = async (ctx, ct) => await ctx.HttpContext.Response.WriteAsJsonAsync(new { title = "Too many requests in a short time. Wait a moment and try again.", reason = "RateLimited" }, ct);
});

var app = builder.Build();
app.Logger.LogInformation("Ask interpreter: {Mode}", app.Services.GetRequiredService<NutriPlan.Application.Abstractions.ILanguageInterpreter>().IsAvailable ? "Claude (with built-in rules as fallback)" : "built-in rules only (no Claude key configured)");

// ── CLI: `dotnet run -- import-usda <folder> [<folder> ...]` loads USDA CSV downloads, then exits. ──
if (args.Length > 0 && args[0] == "import-usda")
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>().Database.MigrateAsync();
    var importer = scope.ServiceProvider.GetRequiredService<UsdaImporter>();
    foreach (var folder in args.Skip(1))
    {
        var result = await importer.ImportAsync(folder);
        Console.WriteLine($"{result.Dataset}: read {result.Read}, imported {result.Imported}, skipped {result.Skipped}");
    }
    return;
}

// ── CLI: `dotnet run -- enrich-usda-portions <foundation folder> <sr legacy folder> [--apply]` gives already-imported
// Foundation foods with no portions the measured portions of their linked SR Legacy food. Without --apply it only reports. ──
if (args.Length > 0 && args[0] == "enrich-usda-portions")
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>().Database.MigrateAsync();
    var apply = args.Contains("--apply");
    var result = await scope.ServiceProvider.GetRequiredService<UsdaPortionEnricher>().RunAsync(args.Skip(1).Where(a => a != "--apply"), apply);
    foreach (var c in result.Changes)
        Console.WriteLine($"{c.FoodName}  ←  {c.DonorName} (SR {c.DonorFdcId}, NDB {c.Ndb}): {string.Join("; ", c.Portions.Select(p => $"{p.Description} = {p.GramsPerUnit:0.##} g"))}");
    foreach (var r in result.Rejected) Console.WriteLine($"left without measures: {r}");
    Console.WriteLine($"{result.Changes.Count} of {result.Candidates} linked Foundation foods without portions {(apply ? "updated" : "would be updated (dry run: add --apply to save)")}.");
    return;
}

// ── CLI: `dotnet run -- backfill-foundation-folate <foundation folder> [--apply]` adds folate (DFE) to already-imported
// Foundation foods that have none, by the importer's rule. Without --apply it only reports. ──
if (args.Length > 0 && args[0] == "backfill-foundation-folate")
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>().Database.MigrateAsync();
    var apply = args.Contains("--apply");
    var folder = args.Skip(1).FirstOrDefault(a => a != "--apply") ?? throw new ArgumentException("Give the extracted Foundation folder.");
    var result = await scope.ServiceProvider.GetRequiredService<UsdaFolateBackfill>().RunAsync(folder, apply);
    foreach (var c in result.Changes) Console.WriteLine($"{c.FoodName} [{c.Category}]: folate {c.FolateDfePer100g:0.#} µg DFE per 100 g  (id {c.FoodId})");
    Console.WriteLine($"{result.Changes.Count} of {result.Candidates} Foundation foods without folate {(apply ? "updated" : "would be updated (dry run: add --apply to save)")}; {result.LeftUnknown} left unknown.");
    return;
}

// Apply database migrations on startup, before any request is served: data never sits in a new schema behind old endpoints.
using (var scope = app.Services.CreateScope())
    await scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>().Database.MigrateAsync();

// Time the complete request, including the final status assigned by the exception handler.
app.UseMiddleware<NutriPlan.Api.RequestTimingMiddleware>();
app.UseExceptionHandler(errorApp => errorApp.Run(async context =>
{
    var error = context.Features.Get<IExceptionHandlerFeature>()?.Error;
    var (status, title) = error switch
    {
        NotFoundException or KeyNotFoundException => (StatusCodes.Status404NotFound, "Not found"),
        NotAuthenticatedException => (StatusCodes.Status401Unauthorized, "Sign in to continue."),
        ForbiddenException => (StatusCodes.Status403Forbidden, "You don't have access to that."),
        NutriPlan.Application.Foods.ProviderUnavailableException => (StatusCodes.Status503ServiceUnavailable, "The food database didn't answer. Try again in a moment."),
        ValidationException or ArgumentException => (StatusCodes.Status400BadRequest, "Invalid request"),
        // The unique index that allows a planned meal to be logged only once.
        Microsoft.EntityFrameworkCore.DbUpdateException { InnerException: Npgsql.PostgresException { SqlState: "23505" } } =>
            (StatusCodes.Status409Conflict, "Already saved"),
        _ => (StatusCodes.Status500InternalServerError, "Something went wrong"),
    };
    context.Response.StatusCode = status;
    await Results.Problem(
        title: title,
        detail: status == StatusCodes.Status409Conflict ? "That meal is already logged." : status == 503 ? null : status == 500 && !app.Environment.IsDevelopment() ? null : error?.Message,
        statusCode: status).ExecuteAsync(context);
}));

app.Lifetime.ApplicationStarted.Register(() =>
    app.Logger.LogInformation("Ready {Seconds:0.0} s after the process started (a cold start on free hosting adds the time the host took to boot).",
        (DateTime.Now - System.Diagnostics.Process.GetCurrentProcess().StartTime).TotalSeconds));

app.UseResponseCompression();
app.UseCors();

// Serve the web build of the app (mobile/dist, copied to wwwroot in the Docker image) from the same origin. Static files
// are public (the app's own code, no data) and are served before authentication; any non-API path falls back to
// index.html so the app's own router handles it.
var webApp = Directory.Exists(Path.Combine(app.Environment.ContentRootPath, "wwwroot"));
if (webApp)
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
}

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
if (app.Environment.IsDevelopment()) app.MapOpenApi().AllowAnonymous();

// Public: liveness only. Everything else requires a signed-in, invited, active user (the fallback policy).
app.MapGet("/health", () => Results.Ok(new { status = "ok" })).AllowAnonymous();
if (webApp)
{
    app.MapFallback("/api/{**rest}", () => Results.NotFound(new { title = "Unknown API route" }));
    app.MapFallbackToFile("index.html").AllowAnonymous();
}
app.MapAccountEndpoints();
var api = app.MapGroup("/api");
api.MapFoodEndpoints();
api.MapDiaryEndpoints();
api.MapPlanEndpoints();
api.MapRecipeEndpoints();
api.MapPantryEndpoints();
api.MapInsightEndpoints();
api.MapAssistantEndpoints();

app.Run();

/// <summary>Exposed for WebApplicationFactory in integration tests.</summary>
public partial class Program;
