using Microsoft.EntityFrameworkCore;
using NutriPlan.Infrastructure.Persistence;
using NutriPlan.Infrastructure.Ai;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Npgsql;

namespace NutriPlan.Api.Tests;

/// <summary>Runs only when NUTRIPLAN_TEST_DB is set to a Postgres connection string with CREATEDB rights.</summary>
public sealed class PostgresFactAttribute : FactAttribute
{
    public PostgresFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("NUTRIPLAN_TEST_DB")))
            Skip = "Set NUTRIPLAN_TEST_DB to run API tests against Postgres.";
    }
}

/// <summary>
/// The real API, signing in with tokens minted here by a locally generated RSA key that stands in for Google's Firebase
/// keys. No network and no real Google credentials: the API is given this key instead of fetching Google's.
/// </summary>
public sealed class ApiFixture : IAsyncLifetime
{
    public const string ProjectId = "intake-grid-test";
    public const string OwnerSubject = "owner-firebase-uid";
    public static string Issuer => $"https://securetoken.google.com/{ProjectId}";

    public RsaSecurityKey Key { get; } = new(RSA.Create(2048)) { KeyId = "test-key" };
    public RsaSecurityKey OtherKey { get; } = new(RSA.Create(2048)) { KeyId = "test-key" };
    public WebApplicationFactory<Program>? Factory { get; private set; }
    private string _database = "";
    private string _baseCs = "";

    public async Task InitializeAsync()
    {
        _baseCs = Environment.GetEnvironmentVariable("NUTRIPLAN_TEST_DB") ?? "";
        if (_baseCs.Length == 0) return;
        _database = $"nutriplan_api_test_{Guid.NewGuid():N}";
        await using (var conn = new NpgsqlConnection(_baseCs))
        {
            await conn.OpenAsync();
            await new NpgsqlCommand($"CREATE DATABASE {_database}", conn).ExecuteNonQueryAsync();
        }
        var cs = new NpgsqlConnectionStringBuilder(_baseCs) { Database = _database }.ConnectionString;
        // Real environment variables beat any local .env file, so the tests can never reach a real database.
        Environment.SetEnvironmentVariable("DATABASE_URL_UNPOOLED", cs);
        Environment.SetEnvironmentVariable("Auth__FirebaseProjectId", ProjectId);
        Environment.SetEnvironmentVariable("Auth__OwnerSubject", OwnerSubject);

        var config = new OpenIdConnectConfiguration { Issuer = Issuer };
        config.SigningKeys.Add(Key);
        Factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseEnvironment("Testing");
            b.ConfigureTestServices(s => s.PostConfigure<ClaudeOptions>(o => o.ApiKey = null));
            // Never ask GitHub from tests: a fixed newest build.
            b.ConfigureTestServices(s => s.AddSingleton<NutriPlan.Application.Abstractions.IAndroidReleaseSource>(new FixedRelease()));
            b.ConfigureTestServices(s => s.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, o =>
            {
                o.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(config);
            }));
        });
        _ = Factory.Server; // start (and migrate) now
    }

    public async Task DisposeAsync()
    {
        if (Factory is not null) await Factory.DisposeAsync();
        if (_database.Length == 0) return;
        NpgsqlConnection.ClearAllPools();
        await using var conn = new NpgsqlConnection(_baseCs);
        await conn.OpenAsync();
        await new NpgsqlCommand($"DROP DATABASE IF EXISTS {_database} WITH (FORCE)", conn).ExecuteNonQueryAsync();
    }

    public string Token(string sub, string? email = null, bool emailVerified = true, string provider = "google.com",
        string? issuer = null, string? audience = null, TimeSpan? expiresIn = null, SecurityKey? key = null)
    {
        var now = DateTime.UtcNow;
        var expires = now + (expiresIn ?? TimeSpan.FromMinutes(30));
        var claims = new Dictionary<string, object>
        {
            ["sub"] = sub,
            ["name"] = sub,
            ["firebase"] = new Dictionary<string, object> { ["sign_in_provider"] = provider },
        };
        if (email is not null) { claims["email"] = email; claims["email_verified"] = emailVerified; }
        return new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = issuer ?? Issuer,
            Audience = audience ?? ProjectId,
            IssuedAt = expires.AddHours(-1),
            NotBefore = expires.AddHours(-1),
            Expires = expires,
            Claims = claims,
            SigningCredentials = new SigningCredentials(key ?? Key, SecurityAlgorithms.RsaSha256),
        });
    }

    public HttpClient Client(string? token)
    {
        var c = Factory!.CreateClient();
        if (token is not null) c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return c;
    }
}

public sealed class AuthAndIsolationTests(ApiFixture api) : IClassFixture<ApiFixture>
{
    private static readonly DateOnly Day = new(2026, 11, 20);

    [PostgresFact]
    public async Task Benchmark_requires_owner_confirmation_and_a_known_example_and_model()
    {
        const string url = "/api/account/ai-benchmark";
        var request = new { index = 0, text = "I had 2 eggs", model = "claude-haiku-5-5", confirmPaid = true };
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Client(null).PostAsJsonAsync(url, request)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await NewMember()).PostAsJsonAsync(url, request)).StatusCode);
        var client = Owner();
        foreach (var bad in new[] { request with { index = -1 }, request with { index = 150 },
            request with { text = "unlisted" }, request with { confirmPaid = false } })
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(url, bad)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await NewMember()).GetAsync(url)).StatusCode);
        Assert.Empty((await client.GetFromJsonAsync<string[]>(url))!);
        // No API key in tests. Never fall back to rules and count it as a Claude result.
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync(url, request)).StatusCode);
    }

    [PostgresFact]
    public async Task Only_owner_can_read_aggregate_ai_usage()
    {
        var meter = api.Factory!.Services.GetRequiredService<AiMeter>();
        var month = AiMeter.MonthUtc();
        await meter.RecordAsync(month, AiFeature.Interpretation, "claude-haiku-5-5", 320, true, 2000, 300);
        await meter.RecordAsync(month, AiFeature.Interpretation, "claude-haiku-5-5", 180, false, 1000, 100);
        const string url = "/api/account/ai-usage";
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Client(null).GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await NewMember()).GetAsync(url)).StatusCode);
        var report = await Owner().GetFromJsonAsync<UsageReport>(url);
        var row = Assert.Single(report!.Rows, r => r.Feature == "Interpretation");
        Assert.Equal(2, row.Calls);
        Assert.Equal(1, row.Failures);
        Assert.Equal(500, row.ElapsedMs);
        Assert.Equal(0.0005m, row.EstimatedUsd);
        Assert.Empty((await meter.ReportAsync(month.AddMonths(1), default)).Rows);
    }

    [PostgresFact]
    public async Task Ai_use_is_recorded_per_person_and_capped_daily()
    {
        await Owner().GetAsync("/api/account/session");
        Guid ownerId;
        string ownerName;
        await using (var scope = api.Factory!.Services.CreateAsyncScope())
        {
            var owner = await scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>().Users
                .FirstAsync(u => u.Role == NutriPlan.Domain.Users.UserRole.Owner);
            (ownerId, ownerName) = (owner.Id, owner.DisplayName);
        }
        var meter = api.Factory!.Services.GetRequiredService<AiMeter>();
        var month = AiMeter.MonthUtc();
        var someoneElse = Guid.NewGuid();
        using (NutriPlan.Application.Common.AiCaller.Begin(ownerId))
        {
            await meter.CheckAsync(month, AiFeature.Recipes, "claude-opus-5-5", default);
            // 30,000 output tokens on the top model is about $0.60: over the $0.50 daily allowance.
            await meter.RecordAsync(month, AiFeature.Recipes, "claude-opus-5-5", 900, true, 0, 30_000);
            var ex = await Assert.ThrowsAsync<NutriPlan.Application.Common.SafeDiagnosticException>(
                () => meter.CheckAsync(month, AiFeature.Interpretation, "claude-haiku-5-5", default));
            Assert.Contains("today's AI allowance", ex.Message);
            await meter.CheckAsync(month, AiFeature.Benchmark, "claude-opus-5-5", default);   // owner tools aren't capped
        }
        using (NutriPlan.Application.Common.AiCaller.Begin(someoneElse))
        {
            await meter.CheckAsync(month, AiFeature.Recipes, "claude-opus-5-5", default);     // others aren't affected
            await meter.RecordAsync(month, AiFeature.Recipes, "claude-opus-5-5", 900, true, 1000, 100);
        }
        await meter.RecordAsync(month, AiFeature.Recipes, "claude-opus-5-5", 900, true, 1000, 100);   // no caller: not per person

        var report = await Owner().GetFromJsonAsync<UsageReport>("/api/account/ai-usage");
        Assert.Equal(0.50m, report!.DailyUserLimitUsd);
        var mine = Assert.Single(report.People, p => p.UserId == ownerId);
        Assert.Equal(ownerName, mine.Name);
        Assert.Equal(1, mine.Calls);
        Assert.Equal(0.6m, mine.EstimatedUsd);
        Assert.Equal(0.6m, mine.TodayUsd);
        Assert.Equal("Removed account", Assert.Single(report.People, p => p.UserId == someoneElse).Name);
        Assert.Equal(2, report.People.Count);
        Assert.Equal(3, Assert.Single(report.Rows, r => r.Feature == "Recipes").Calls);
    }

    private HttpClient Owner() => api.Client(api.Token(ApiFixture.OwnerSubject, "owner@example.com"));

    [PostgresFact]
    public async Task Signed_in_people_see_the_newest_android_build()
    {
        var r = await Owner().GetAsync("/api/app/android");
        r.EnsureSuccessStatusCode();
        using var doc = System.Text.Json.JsonDocument.Parse(await r.Content.ReadAsStringAsync());
        var latest = doc.RootElement.GetProperty("latest");
        Assert.Equal("1.1.0", latest.GetProperty("versionName").GetString());
        Assert.Equal(64, latest.GetProperty("versionCode").GetInt32());
        Assert.Equal(FixedRelease.Info.ApkUrl, latest.GetProperty("apkUrl").GetString());
        Assert.Equal("Version the Android app (#124)", latest.GetProperty("notes")[0].GetString());
    }

    private const string Codes = "/api/account/codes";
    private const string Redeem = "/api/account/redeem";

    private async Task<JsonObject> CreateCode() => await Json(await Owner().PostAsJsonAsync(Codes, new { }));

    [PostgresFact]
    public async Task Concurrent_redemption_registers_only_the_winner_and_lost_response_is_retryable()
    {
        var created = await CreateCode();
        var body = new { code = (string)created["code"]! };
        var clients = new[] { "first", "second" }.Select(uid => api.Client(api.Token(uid, $"{uid}@example.com"))).ToArray();
        var responses = await Task.WhenAll(clients.Select(c => c.PostAsJsonAsync(Redeem, body)));
        Assert.Single(responses, r => r.IsSuccessStatusCode);
        var winner = Array.FindIndex(responses, r => r.IsSuccessStatusCode);
        var loser = clients[1 - winner];
        Assert.Equal("NotInvited", await Reason(await loser.GetAsync("/api/targets")));
        Assert.Contains("already been redeemed", await (await loser.PostAsJsonAsync(Redeem, body)).Content.ReadAsStringAsync());
        (await clients[winner].PostAsJsonAsync(Redeem, body)).EnsureSuccessStatusCode();
        (await clients[winner].GetAsync("/api/targets")).EnsureSuccessStatusCode();
        var history = await Owner().GetStringAsync("/api/account/invitations");
        Assert.DoesNotContain(body.code, history);
        Assert.Contains("Redeemed", history);
        // Settings shows who joined with each invitation, and when: only the winner, matched to the members list by id.
        var redeemed = JsonNode.Parse(history)!.AsArray().Single(i => (string?)i!["id"] == (string?)created["invitation"]!["id"])!;
        var members = JsonNode.Parse(await Owner().GetStringAsync("/api/account/users"))!.AsArray();
        var joined = members.Single(u => (string?)u!["id"] == (string?)redeemed["acceptedBy"])!;
        Assert.Equal(winner == 0 ? "first@example.com" : "second@example.com", (string?)joined["email"]);
        Assert.NotNull((string?)redeemed["acceptedAt"]);
    }

    [PostgresFact]
    public async Task Invalid_revoked_expired_and_unverified_codes_never_grant_access()
    {
        var client = api.Client(api.Token("invalid-code", "invalid@example.com"));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync(Codes, new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Client(null).PostAsJsonAsync(Redeem, new { })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Owner().PostAsJsonAsync(Codes, new { hours = 0 })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Redeem, new { code = new string('A', 32) })).StatusCode);
        var revoked = await CreateCode();
        (await Owner().DeleteAsync($"/api/account/invitations/{revoked["invitation"]!["id"]}")).EnsureSuccessStatusCode();
        Assert.Contains("revoked", await (await client.PostAsJsonAsync(Redeem, new { code = (string?)revoked["code"] })).Content.ReadAsStringAsync());

        var fresh = await CreateCode();
        var body = new { code = (string?)fresh["code"] };
        var unverified = api.Client(api.Token("no-verification", "unverified@example.com", emailVerified: false));
        Assert.Equal(HttpStatusCode.BadRequest, (await unverified.PostAsJsonAsync(Redeem, body)).StatusCode);
        using var scope = api.Factory!.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>();
        var id = fresh["invitation"]!["id"]!.GetValue<Guid>();
        Assert.Equal(1, await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE invitations SET expires_at = now() WHERE id = {id} AND accepted_by IS NULL"));
        Assert.Contains("expired", await (await client.PostAsJsonAsync(Redeem, body)).Content.ReadAsStringAsync());
        Assert.Equal("NotInvited", await Reason(await client.GetAsync("/api/targets")));
    }

    [PostgresFact]
    public async Task Account_deadline_blocks_existing_token_and_retry_cannot_extend_access()
    {
        var created = await Json(await Owner().PostAsJsonAsync(Codes, new { accessExpiresAt = DateTimeOffset.UtcNow.AddDays(7) }));
        var client = api.Client(api.Token("deadline", "deadline@example.com"));
        var body = new { code = (string?)created["code"] };
        (await client.PostAsJsonAsync(Redeem, body)).EnsureSuccessStatusCode();
        var user = (await Json(await client.GetAsync("/api/account/session")))["user"]!;
        Assert.NotNull(user["accessExpiresAt"]);
        var id = user["id"]!.GetValue<Guid>();
        using var scope = api.Factory!.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>();
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE app_users SET access_expires_at = now() WHERE id = {id}");
        await client.PostAsJsonAsync(Redeem, body);
        Assert.Equal("Expired", await Reason(await client.PostAsJsonAsync("/api/assistant", new { })));
        Assert.Equal("Expired", await Reason(await client.GetAsync("/api/targets")));
    }

    [PostgresFact]
    public async Task A_failed_identity_write_rolls_back_registration_and_the_same_invitation_recovers()
    {
        var client = api.Client(api.Token("interrupted", "interrupted@example.com"));
        var created = await CreateCode();
        var body = new { code = (string?)created["code"] };
        using var scope = api.Factory!.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>();
        // A deferred error forces rollback at commit, after all three writes have run.
        await db.Database.ExecuteSqlRawAsync("""
            CREATE FUNCTION fail_registration() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'test interruption'; END $$;
            CREATE CONSTRAINT TRIGGER interrupt_registration AFTER INSERT ON external_identities
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.subject = 'interrupted')
            EXECUTE FUNCTION fail_registration();
            """);
        try
        {
            Assert.Equal(HttpStatusCode.InternalServerError, (await client.PostAsJsonAsync(Redeem, body)).StatusCode);
            Assert.False(await db.Users.AnyAsync(u => u.Email == "interrupted@example.com"));
            Assert.Equal("NotInvited", await Reason(await client.GetAsync("/api/targets")));
        }
        finally
        {
            await db.Database.ExecuteSqlRawAsync("DROP TRIGGER interrupt_registration ON external_identities; DROP FUNCTION fail_registration();");
        }
        (await client.PostAsJsonAsync(Redeem, body)).EnsureSuccessStatusCode();
        var returning = api.Client(api.Token("interrupted", "changed@example.com"));
        (await returning.GetAsync("/api/targets")).EnsureSuccessStatusCode();
        var session = await Json(await returning.GetAsync("/api/account/session"));
        (await Owner().PostAsJsonAsync($"/api/account/users/{session["user"]!["id"]}/active", new { active = false })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Redeem, body)).StatusCode);
        Assert.Equal("Revoked", await Reason(await client.PostAsJsonAsync("/api/assistant", new { })));
    }

    [PostgresFact]
    public async Task Redemption_attempts_are_limited_by_verified_subject()
    {
        var client = api.Client(api.Token("throttle", "throttle@example.com"));
        for (int i = 0; i < 10; i++)
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(Redeem, new { code = "short" })).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.PostAsJsonAsync(Redeem, new { code = "short" })).StatusCode);
    }

    [PostgresFact]
    public async Task Code_is_shown_once_hashed_and_defaults_to_48_hours()
    {
        var response = await Owner().PostAsJsonAsync(Codes, new { });
        Assert.True(response.Headers.CacheControl?.NoStore);
        var created = await Json(response);
        var code = created["code"]!.GetValue<string>();
        Assert.Equal(32, code.Length);
        var id = created["invitation"]!["id"]!.GetValue<Guid>();
        using var scope = api.Factory!.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<NutriPlanDbContext>();
        var invitation = await db.Invitations.SingleAsync(i => i.Id == id);
        Assert.Equal(Convert.ToHexString(SHA256.HashData(System.Text.Encoding.ASCII.GetBytes(code))), invitation.TokenHash);
        Assert.InRange((invitation.ExpiresAt - invitation.CreatedAt).TotalHours, 47.99, 48.01);
        Assert.Null(invitation.AccessExpiresAt);
        var other = await CreateCode();
        Assert.NotEqual(code, other["code"]!.GetValue<string>());
    }

    [PostgresFact]
    public async Task One_uid_racing_two_codes_leaves_the_unused_code_redeemable()
    {
        var first = await CreateCode();
        var second = await CreateCode();
        var client = api.Client(api.Token("double", "double@example.com"));
        var bodies = new[] { first, second }.Select(c => new { code = (string?)c["code"] }).ToArray();
        var results = await Task.WhenAll(bodies.Select(b => client.PostAsJsonAsync(Redeem, b)));
        Assert.Single(results, r => r.IsSuccessStatusCode);
        var other = api.Client(api.Token("unused", "unused@example.com"));
        (await other.PostAsJsonAsync(Redeem, bodies[Array.FindIndex(results, r => !r.IsSuccessStatusCode)])).EnsureSuccessStatusCode();
    }

    [PostgresFact]
    public async Task Withdrawal_and_redemption_cannot_both_commit()
    {
        var created = await CreateCode();
        var client = api.Client(api.Token("withdrawal", "withdrawal@example.com"));
        var results = await Task.WhenAll(
            Owner().DeleteAsync($"/api/account/invitations/{created["invitation"]!["id"]}"),
            client.PostAsJsonAsync(Redeem, new { code = (string?)created["code"] }));
        Assert.Single(results, r => r.IsSuccessStatusCode);
        Assert.Equal(results[1].IsSuccessStatusCode, (await client.GetAsync("/api/targets")).IsSuccessStatusCode);
    }

    [PostgresFact]
    public async Task Legacy_invite_and_returning_member_remain_authorized()
    {
        (await Owner().PostAsJsonAsync("/api/account/invitations", new { email = "legacy@example.com" })).EnsureSuccessStatusCode();
        var member = api.Client(api.Token("legacy-member", "LEGACY@example.com"));
        (await member.GetAsync("/api/targets")).EnsureSuccessStatusCode();
        (await api.Client(api.Token("legacy-member", "updated@example.com")).GetAsync("/api/targets")).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PostAsJsonAsync(Codes, new { })).StatusCode);
    }

    private async Task<HttpClient> NewMember()
    {
        var id = Guid.NewGuid().ToString("N")[..10];
        var email = $"member-{id}@example.com";
        var invite = await CreateCode();
        var member = api.Client(api.Token($"uid-{id}", email.ToUpperInvariant()));
        (await member.PostAsJsonAsync(Redeem, new { code = (string?)invite["code"] })).EnsureSuccessStatusCode();
        var session = await member.GetFromJsonAsync<JsonObject>("/api/account/session");
        Assert.Equal("Active", (string?)session!["state"]);
        return member;
    }

    private static async Task<JsonObject> Json(HttpResponseMessage r)
    {
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode}: {await r.Content.ReadAsStringAsync()}");
        return (await r.Content.ReadFromJsonAsync<JsonObject>())!;
    }

    private static async Task<string?> Reason(HttpResponseMessage r) => (string?)(await r.Content.ReadFromJsonAsync<JsonObject>())?["reason"];

    // ── Authentication ───────────────────────────────────────────────────────────────────────────────

    [PostgresFact]
    public async Task Health_is_public_but_every_api_route_needs_a_token()
    {
        var anon = api.Client(null);
        Assert.Equal(HttpStatusCode.OK, (await anon.GetAsync("/health")).StatusCode);
        foreach (var path in new[] { "/api/diary/2026-11-20", "/api/recipes", "/api/pantry", "/api/targets", "/api/status", "/api/app/android", "/api/account/session", "/api/account/users" })
        {
            var r = await anon.GetAsync(path);
            Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
            Assert.Equal("SignInRequired", await Reason(r));
        }
    }

    [PostgresFact]
    public async Task Bad_tokens_are_rejected()
    {
        var bad = new[]
        {
            api.Token(ApiFixture.OwnerSubject, key: api.OtherKey),                      // signed by someone else
            api.Token(ApiFixture.OwnerSubject, issuer: "https://securetoken.google.com/other-project"),
            api.Token(ApiFixture.OwnerSubject, audience: "other-project"),
            api.Token(ApiFixture.OwnerSubject, provider: "anonymous"),                 // not a Google sign-in
            "not-a-jwt",
            UnsignedToken(),
        };
        foreach (var token in bad)
            Assert.Equal(HttpStatusCode.Unauthorized, (await api.Client(token).GetAsync("/api/targets")).StatusCode);

        var expired = await api.Client(api.Token(ApiFixture.OwnerSubject, expiresIn: TimeSpan.FromMinutes(-10))).GetAsync("/api/targets");
        Assert.Equal(HttpStatusCode.Unauthorized, expired.StatusCode);
        Assert.Equal("SessionExpired", await Reason(expired));
    }

    private static string UnsignedToken()
    {
        static string B64(string s) => Base64UrlEncoder.Encode(s);
        var exp = DateTimeOffset.UtcNow.AddMinutes(30).ToUnixTimeSeconds();
        return $"{B64("{\"alg\":\"none\",\"typ\":\"JWT\"}")}.{B64($"{{\"sub\":\"{ApiFixture.OwnerSubject}\",\"iss\":\"{ApiFixture.Issuer}\",\"aud\":\"{ApiFixture.ProjectId}\",\"exp\":{exp},\"firebase\":{{\"sign_in_provider\":\"google.com\"}}}}")}.";
    }

    [PostgresFact]
    public async Task A_valid_token_without_an_invitation_gets_no_access_and_cannot_claim_existing_data()
    {
        var stranger = api.Client(api.Token("stranger-uid", "stranger@example.com"));
        var r = await stranger.GetAsync("/api/targets");
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Equal("NotInvited", await Reason(r));

        var session = await Json(await stranger.GetAsync("/api/account/session"));
        Assert.Equal("NotInvited", (string?)session["state"]);
        Assert.Equal("stranger-uid", (string?)session["subject"]);
        Assert.Null(session["user"]);
    }

    [PostgresFact]
    public async Task Plant_variety_is_per_owner_needs_the_current_app_and_rejects_bad_dates()
    {
        var (a, b) = (await NewMember(), await NewMember());
        (await a.PostAsJsonAsync("/api/diary/quick", new { date = Day, meal = "Breakfast", name = "Granola of A", calories = 100 })).EnsureSuccessStatusCode();
        var url = $"/api/insights/intelligence?date={Day:yyyy-MM-dd}&today={Day:yyyy-MM-dd}";

        var aWeek = await Json(await a.GetAsync(url + "&schema=2"));
        Assert.Equal(1, (int)aWeek["daysLogged"]!);
        Assert.Contains("Granola of A", aWeek["unclassified"]!.AsArray().Select(n => (string?)n));
        var bWeek = await Json(await b.GetAsync(url + "&schema=2"));                  // B sees nothing of A's diary
        Assert.Equal(0, (int)bWeek["daysLogged"]!);
        Assert.Empty(bWeek["unclassified"]!.AsArray());
        Assert.DoesNotContain("granola", bWeek.ToJsonString());

        // An app that doesn't ask for the current schema is told to update, never shown totals it would misread.
        var old = await a.GetAsync(url);
        Assert.Equal((HttpStatusCode)426, old.StatusCode);
        Assert.StartsWith("Update Intake Grid", (string?)(await old.Content.ReadFromJsonAsync<JsonObject>())!["detail"]);

        Assert.Equal(HttpStatusCode.BadRequest, (await a.GetAsync("/api/insights/intelligence?date=not-a-date&schema=2")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Client(null).GetAsync(url + "&schema=2")).StatusCode);
        var again = (await Json(await a.GetAsync($"/api/diary/{Day:yyyy-MM-dd}"))).ToJsonString();
        Assert.Contains("Granola of A", again);                                           // reading the week changed no diary data
    }

    [PostgresFact]
    public async Task A_member_cannot_nest_see_or_learn_about_another_members_recipe()
    {
        var a = await NewMember();
        var b = await NewMember();
        var sauce = await Json(await a.PostAsJsonAsync("/api/recipes", new { name = "A's sauce", servings = 2, ingredients = new[] { "1 cup tomatoes" } }));
        var sauceId = (string)sauce["summary"]!["id"]!;
        var bowl = await Json(await b.PostAsJsonAsync("/api/recipes", new { name = "B's bowl", servings = 1, ingredients = new[] { "1 serving sauce" } }));
        var bowlId = (string)bowl["summary"]!["id"]!;

        // B can't use A's recipe as an ingredient: to B it doesn't exist (404, not 403, so nothing leaks).
        var nest = await b.PutAsJsonAsync($"/api/recipes/{bowlId}/ingredients/0", new { recipeId = sauceId, servings = 1 });
        Assert.Equal(HttpStatusCode.NotFound, nest.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/recipes/{sauceId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync("/api/diary/recipe", new { date = Day, meal = "Lunch", recipeId = sauceId, servings = 1 })).StatusCode);
        // Ask's "Log all" with recipes: another member's recipe is refused like an unknown one, and nothing is saved.
        var batch = await b.PostAsJsonAsync("/api/diary/foods", new { date = Day, meal = "Lunch", items = Array.Empty<object>(), recipes = new[] { new { recipeId = sauceId, servings = 1 } } });
        Assert.Equal(HttpStatusCode.BadRequest, batch.StatusCode);
        Assert.Contains("not found", await batch.Content.ReadAsStringAsync());
        Assert.Empty((await Json(await b.GetAsync($"/api/diary/{Day:yyyy-MM-dd}")))["meals"]!.AsArray().SelectMany(m => m!["entries"]!.AsArray()));

        // A nests their own recipe; B's recipe list and A's "Used in" stay separate.
        var aBowl = await Json(await a.PostAsJsonAsync("/api/recipes", new { name = "A's bowl", servings = 1, ingredients = new[] { "1 serving sauce" } }));
        var aBowlId = (string)aBowl["summary"]!["id"]!;
        var nested = await Json(await a.PutAsJsonAsync($"/api/recipes/{aBowlId}/ingredients/0", new { recipeId = sauceId, servings = 1 }));
        Assert.Equal(sauceId, (string?)nested["ingredients"]![0]!["recipeId"]);
        var usedIn = (await Json(await a.GetAsync($"/api/recipes/{sauceId}")))["usedIn"]!.AsArray();
        Assert.Equal(["A's bowl"], usedIn.Select(u => (string)u!["name"]!));
        var bList = await b.GetFromJsonAsync<JsonArray>("/api/recipes");
        Assert.DoesNotContain(bList!, r => (string?)r!["id"] == sauceId || (string?)r!["id"] == aBowlId);
        // And B can't delete A's sauce (404), while A is told it's in use.
        Assert.Equal(HttpStatusCode.NotFound, (await b.DeleteAsync($"/api/recipes/{sauceId}")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.DeleteAsync($"/api/recipes/{sauceId}")).StatusCode);
    }

    [PostgresFact]
    public async Task Grocery_removals_belong_to_one_member_and_another_cannot_restore_or_see_them()
    {
        var a = await NewMember();
        var b = await NewMember();
        var recipe = await Json(await a.PostAsJsonAsync("/api/recipes", new { name = "A's stew", servings = 1, ingredients = new[] { "1 cup mystery stock" } }));
        (await a.PostAsJsonAsync("/api/plan/recipe", new { date = Day, meal = "Dinner", recipeId = (string)recipe["summary"]!["id"]!, servings = 1 })).EnsureSuccessStatusCode();
        var list = await Json(await a.GetAsync($"/api/plan/grocery?from={Day:yyyy-MM-dd}&to={Day:yyyy-MM-dd}"));
        var item = list["aisles"]!.AsArray().SelectMany(x => x!["items"]!.AsArray()).First()!;
        var key = (string)item["key"]!;

        Assert.Equal(HttpStatusCode.NoContent, (await a.PostAsJsonAsync("/api/plan/grocery/exclusions", new { key, name = (string)item["name"]! })).StatusCode);
        // B restoring "all" only touches B's own removals; B never sees A's.
        Assert.Equal(HttpStatusCode.NoContent, (await b.DeleteAsync("/api/plan/grocery/exclusions")).StatusCode);
        var bList = await Json(await b.GetAsync($"/api/plan/grocery?from={Day:yyyy-MM-dd}&to={Day:yyyy-MM-dd}"));
        Assert.Empty(bList["hiddenItems"]!.AsArray());
        Assert.Equal(0, (int)bList["itemCount"]!);

        var after = await Json(await a.GetAsync($"/api/plan/grocery?from={Day:yyyy-MM-dd}&to={Day:yyyy-MM-dd}"));
        Assert.Equal(key, (string?)after["hiddenItems"]!.AsArray().Single()!["key"]);
        Assert.DoesNotContain(after["aisles"]!.AsArray().SelectMany(x => x!["items"]!.AsArray()), i => (string?)i!["key"] == key);
        // Hiding the same key twice is harmless; a bad key is refused.
        Assert.Equal(HttpStatusCode.NoContent, (await a.PostAsJsonAsync("/api/plan/grocery/exclusions", new { key, name = "again" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsJsonAsync("/api/plan/grocery/exclusions", new { key = "nonsense", name = "x" })).StatusCode);
    }

    [PostgresFact]
    public async Task The_configured_owner_claims_the_existing_data_and_can_administer()
    {
        var session = await Json(await Owner().GetAsync("/api/account/session"));
        Assert.Equal("Active", (string?)session["state"]);
        Assert.Equal("Owner", (string?)session["user"]!["role"]);
        Assert.Equal("00000000-0000-4000-8000-0000000000a1", (string?)session["user"]!["id"]); // the migrated data's owner
        Assert.Equal(HttpStatusCode.OK, (await Owner().GetAsync("/api/account/users")).StatusCode);
    }

    [PostgresFact]
    public async Task An_unverified_email_cannot_use_an_invitation()
    {
        (await Owner().PostAsJsonAsync("/api/account/invitations", new { email = "unverified@example.com" })).EnsureSuccessStatusCode();
        var r = await api.Client(api.Token("unverified-uid", "unverified@example.com", emailVerified: false)).GetAsync("/api/targets");
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Equal("EmailNotVerified", await Reason(r));
    }

    [PostgresFact]
    public async Task Members_cannot_administer_and_a_revoked_member_loses_access()
    {
        var member = await NewMember();
        var r = await member.PostAsJsonAsync("/api/account/invitations", new { email = "friend@example.com" });
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Equal("OwnerOnly", await Reason(r));
        Assert.Equal(HttpStatusCode.Forbidden, (await member.GetAsync("/api/account/users")).StatusCode);

        var me = await Json(await member.GetAsync("/api/account/session"));
        var id = (string)me["user"]!["id"]!;
        var owner = await Json(await Owner().GetAsync("/api/account/session"));
        var ownerId = (string)owner["user"]!["id"]!;
        // A member can't turn anyone off (the owner included), create codes or revoke invitations.
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PostAsJsonAsync($"/api/account/users/{ownerId}/active", new { active = false })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PostAsJsonAsync(Codes, new { })).StatusCode);
        var code = await CreateCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await member.DeleteAsync($"/api/account/invitations/{code["invitation"]!["id"]}")).StatusCode);
        // The owner can't lock themselves out.
        Assert.Equal(HttpStatusCode.BadRequest, (await Owner().PostAsJsonAsync($"/api/account/users/{ownerId}/active", new { active = false })).StatusCode);
        (await Owner().GetAsync("/api/targets")).EnsureSuccessStatusCode();
        (await Owner().PostAsJsonAsync($"/api/account/users/{id}/active", new { active = false })).EnsureSuccessStatusCode();
        var after = await member.GetAsync("/api/targets");
        Assert.Equal(HttpStatusCode.Forbidden, after.StatusCode);
        Assert.Equal("Revoked", await Reason(after));
    }

    [PostgresFact]
    public async Task A_revoked_invitation_cannot_be_used()
    {
        var invite = await Json(await Owner().PostAsJsonAsync("/api/account/invitations", new { email = "revoked-invite@example.com" }));
        (await Owner().DeleteAsync($"/api/account/invitations/{invite["id"]}")).EnsureSuccessStatusCode();
        var r = await api.Client(api.Token("revoked-invite-uid", "revoked-invite@example.com")).GetAsync("/api/targets");
        Assert.Equal("NotInvited", await Reason(r));
    }

    // ── Isolation between two users ───────────────────────────────────────────────────────────────────

    [PostgresFact]
    public async Task Clear_meal_requires_auth_and_rejects_mixed_owners_without_partial_deletion()
    {
        var a = await NewMember();
        var b = await NewMember();
        var aEntry = await Json(await a.PostAsJsonAsync("/api/diary/quick", new { date = Day, meal = "Breakfast", name = "A breakfast", calories = 100 }));
        var bEntry = await Json(await b.PostAsJsonAsync("/api/diary/quick", new { date = Day, meal = "Breakfast", name = "B breakfast", calories = 200 }));
        var request = new { date = Day, meal = "Breakfast", entryIds = new[] { (string)bEntry["id"]!, (string)aEntry["id"]! } };

        Assert.Equal(HttpStatusCode.Unauthorized, (await api.Client(null).PostAsJsonAsync("/api/diary/clear-meal", request)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await b.PostAsJsonAsync("/api/diary/clear-meal", request)).StatusCode);
        Assert.Contains("A breakfast", await a.GetStringAsync($"/api/diary/{Day:yyyy-MM-dd}"));
        Assert.Contains("B breakfast", await b.GetStringAsync($"/api/diary/{Day:yyyy-MM-dd}"));
        Assert.Equal(HttpStatusCode.NoContent, (await b.PostAsJsonAsync("/api/diary/clear-meal", new { date = Day, meal = "Breakfast", entryIds = new[] { (string)bEntry["id"]! } })).StatusCode);
        Assert.Contains("A breakfast", await a.GetStringAsync($"/api/diary/{Day:yyyy-MM-dd}"));
        Assert.DoesNotContain("B breakfast", await b.GetStringAsync($"/api/diary/{Day:yyyy-MM-dd}"));
    }

    [PostgresFact]
    public async Task One_user_cannot_see_or_change_another_users_data()
    {
        var a = await NewMember();
        var b = await NewMember();

        // A's private label food, diary entry, plan entry, pantry item, recipe and targets.
        var food = await Json(await a.PostAsJsonAsync("/api/foods", new
        {
            name = "Zqxv private granola", brand = (string?)null, barcode = "0099887766554", servingGrams = 50.0, servingDescription = "1 bowl",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 200, ["1003"] = 6 },
        }));
        var foodId = (string)food["id"]!;
        var entry = await Json(await a.PostAsJsonAsync("/api/diary/food", new { date = Day, meal = "Breakfast", foodId, grams = 50.0 }));
        var plan = await Json(await a.PostAsJsonAsync("/api/plan/food", new { date = Day.AddDays(1), meal = "Lunch", foodId, grams = 50.0 }));
        var pantry = await Json(await a.PostAsJsonAsync("/api/pantry", new { name = "A's oats", foodId, grams = 500.0 }));
        var recipe = await Json(await a.PostAsJsonAsync("/api/recipes", new { name = "A's secret porridge", servings = 2.0, ingredients = new[] { "50 g oats" } }));
        var recipeId = (string)recipe["summary"]!["id"]!;
        (await a.PutAsJsonAsync("/api/targets", new { calories = 1777.0 })).EnsureSuccessStatusCode();

        // The optional Today response follows the same ownership rules, including the selected date's plan.
        Assert.True((bool)(await Json(await a.GetAsync("/api/account/session")))["supportsToday"]!);
        var path = $"/api/diary/{Day.AddDays(1):yyyy-MM-dd}?includeToday=true";
        var selected = await Json(await a.GetAsync(path));
        Assert.Equal(1777.0, (double)selected["targets"]!["calories"]!);
        Assert.Equal((string)plan["id"]!, (string)Assert.Single(selected["planned"]!.AsArray())!["id"]!);
        var other = await Json(await b.GetAsync(path));
        Assert.Empty(other["planned"]!.AsArray());
        Assert.NotEqual(1777.0, (double)other["targets"]!["calories"]!);

        // B sees none of it.
        var day = await Json(await b.GetAsync($"/api/diary/{Day:yyyy-MM-dd}"));
        Assert.Null(day["targets"]);
        Assert.Null(day["planned"]);
        Assert.DoesNotContain("Zqxv", day.ToJsonString());
        Assert.DoesNotContain("Zqxv", await b.GetStringAsync("/api/foods/search?q=Zqxv%20granola"));
        Assert.DoesNotContain("Zqxv", await b.GetStringAsync("/api/diary/quick-log"));
        Assert.DoesNotContain("A's oats", await b.GetStringAsync("/api/pantry"));
        Assert.DoesNotContain("secret porridge", await b.GetStringAsync("/api/recipes"));
        Assert.DoesNotContain("Zqxv", await b.GetStringAsync($"/api/plan/week?date={Day:yyyy-MM-dd}"));
        Assert.NotEqual(1777.0, (double)(await Json(await b.GetAsync("/api/targets")))["calories"]!);
        Assert.Equal(1777.0, (double)(await Json(await a.GetAsync("/api/targets")))["calories"]!);

        // Direct-ID attacks: reads, writes and deletes of A's ids all answer "not found" and change nothing.
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/foods/{foodId}/quantity?amount=1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync("/api/diary/food", new { date = Day, meal = "Lunch", foodId, grams = 10.0 })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/foods/{foodId}/verify", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PatchAsJsonAsync($"/api/diary/{entry["id"]}", new { scale = 3.0 })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.DeleteAsync($"/api/diary/{entry["id"]}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync($"/api/diary/{entry["id"]}/relog", new { date = Day })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.DeleteAsync($"/api/plan/{plan["id"]}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync($"/api/plan/{plan["id"]}/eaten", new { scale = 1.0 })).StatusCode);
        // Attaching a log to A's planned meal would take its "logged once" slot and block A: refused.
        var bFood = await Json(await b.PostAsJsonAsync("/api/foods", new
        {
            name = "B's yogurt", brand = (string?)null, barcode = (string?)null, servingGrams = 100.0, servingDescription = "1 cup",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 90 },
        }));
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync("/api/diary/food", new { date = Day, meal = "Lunch", foodId = (string)bFood["id"]!, grams = 100.0, planEntryId = (string)plan["id"]! })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PutAsJsonAsync($"/api/pantry/{pantry["id"]}", new { name = "stolen" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.DeleteAsync($"/api/pantry/{pantry["id"]}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/recipes/{recipeId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/recipes/{recipeId}/photo")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync($"/api/recipes/{recipeId}/favorite", new { favorite = true })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.DeleteAsync($"/api/recipes/{recipeId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync("/api/diary/recipe", new { date = Day, meal = "Dinner", recipeId, servings = 1.0 })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync("/api/plan/recipe", new { date = Day, meal = "Dinner", recipeId, servings = 1.0 })).StatusCode);

        // A's data is untouched.
        var aDay = (await Json(await a.GetAsync($"/api/diary/{Day:yyyy-MM-dd}"))).ToJsonString();
        Assert.Contains("Zqxv", aDay);
        Assert.Contains("A's oats", await a.GetStringAsync("/api/pantry"));
        Assert.Contains("secret porridge", await a.GetStringAsync("/api/recipes"));
        Assert.Equal(HttpStatusCode.OK, (await a.GetAsync($"/api/recipes/{recipeId}")).StatusCode);

        // A can still log the planned meal.
        Assert.Equal(HttpStatusCode.OK, (await a.PostAsJsonAsync($"/api/plan/{plan["id"]}/eaten", new { scale = 1.0 })).StatusCode);
        Assert.DoesNotContain("B's yogurt", await a.GetStringAsync("/api/foods/search?q=yogurt"));

        // A's own frequent foods and times-logged count only A's history.
        Assert.Contains("Zqxv", await a.GetStringAsync("/api/diary/quick-log"));
    }

    [PostgresFact]
    public async Task Fill_the_gaps_only_uses_the_callers_own_pantry_foods_and_history()
    {
        var a = await NewMember();
        var b = await NewMember();
        var food = await Json(await a.PostAsJsonAsync("/api/foods", new
        {
            name = "Zqxv pantry yogurt", brand = (string?)null, barcode = (string?)null, servingGrams = 170.0, servingDescription = "1 container",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 100, ["1003"] = 17 },
        }));
        (await a.PostAsJsonAsync("/api/pantry", new { name = "Zqxv pantry yogurt", foodId = (string)food["id"]!, grams = 340.0 })).EnsureSuccessStatusCode();
        (await a.PostAsJsonAsync("/api/diary/food", new { date = Day.AddDays(-1), meal = "Snack", foodId = (string)food["id"]!, grams = 170.0 })).EnsureSuccessStatusCode();

        // A's own pantry feeds A's Pantry mode; the endpoint accepts the mode and meal.
        var mine = await Json(await a.GetAsync($"/api/plan/gaps?date={Day:yyyy-MM-dd}&mode=Pantry&meal=Snack"));
        Assert.Equal("Pantry", (string?)mine["mode"]);
        foreach (var item in mine["suggestions"]!.AsArray().SelectMany(s => s!["items"]!.AsArray()))
            Assert.StartsWith("Zqxv", (string)item!["name"]!);

        // B never sees any of it: not in suggestions, not in swaps or ideas, not in any mode.
        foreach (var mode in new[] { "BestMatch", "Pantry", "QuickSnack", "Meal", "SavedRecipes" })
        {
            var theirs = await Json(await b.GetAsync($"/api/plan/gaps?date={Day:yyyy-MM-dd}&mode={mode}"));
            Assert.DoesNotContain("Zqxv", theirs.ToJsonString());
        }
    }

    [PostgresFact]
    public async Task Amount_edits_and_food_measures_are_scoped_to_the_signed_in_user()
    {
        var a = await NewMember();
        var b = await NewMember();
        var food = await Json(await a.PostAsJsonAsync("/api/foods", new
        {
            name = "Qwzx private bar", brand = (string?)null, barcode = (string?)null, servingGrams = 40.0, servingDescription = "1 bar",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 180, ["1003"] = 10 },
        }));
        var foodId = (string)food["id"]!;
        var entry = await Json(await a.PostAsJsonAsync("/api/diary/food", new { date = Day, meal = "Snack", foodId, grams = 40.0 }));
        var secondEntry = await Json(await a.PostAsJsonAsync("/api/diary/food", new { date = Day, meal = "Lunch", foodId, grams = 20.0 }));
        var plan = await Json(await a.PostAsJsonAsync("/api/plan/food", new { date = Day.AddDays(1), meal = "Snack", foodId, grams = 40.0 }));

        // The owner sees the food's measures and can change an amount in them.
        var mine = await Json(await a.GetAsync($"/api/foods/{foodId}"));
        Assert.Contains(mine["measures"]!.AsArray(), m => (string?)m!["unit"] == "g");
        var changed = await Json(await a.PatchAsJsonAsync($"/api/diary/{entry["id"]}", new { amount = 1.5, unit = "oz" }));
        Assert.Equal("oz", (string?)changed["item"]!["unit"]);
        var moveResponse = await a.PostAsJsonAsync("/api/diary/move", new
        {
            date = Day, entryIds = new[] { (string)entry["id"]!, (string)secondEntry["id"]! }, meal = "Dinner",
        });
        Assert.True(moveResponse.IsSuccessStatusCode, await moveResponse.Content.ReadAsStringAsync());
        var moved = (await moveResponse.Content.ReadFromJsonAsync<JsonArray>())!;
        Assert.All(moved.AsArray(), e =>
        {
            Assert.Equal("Dinner", (string?)e!["meal"]);
            Assert.Equal(Day.ToString("yyyy-MM-dd"), (string?)e["date"]);
        });
        var callerEntry = await Json(await a.PostAsJsonAsync("/api/diary/food", new { date = Day, meal = "Lunch", foodId, grams = 10.0 }));
        var otherFood = await Json(await b.PostAsJsonAsync("/api/foods", new
        {
            name = "Qwzx other member bar", brand = (string?)null, barcode = (string?)null, servingGrams = 40.0, servingDescription = "1 bar",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 150 },
        }));
        var otherEntry = await Json(await b.PostAsJsonAsync("/api/diary/food", new
        {
            date = Day, meal = "Breakfast", foodId = (string)otherFood["id"]!, grams = 40.0,
        }));
        Assert.Equal(HttpStatusCode.NotFound, (await a.PostAsJsonAsync("/api/diary/move", new
        {
            date = Day, entryIds = new[] { (string)callerEntry["id"]!, (string)otherEntry["id"]! }, meal = "Snack",
        })).StatusCode);
        var afterMixedOwnerMove = await Json(await a.GetAsync($"/api/diary/{Day:yyyy-MM-dd}"));
        var callerEntryAfter = afterMixedOwnerMove["meals"]!.AsArray()
            .SelectMany(m => m!["entries"]!.AsArray())
            .Single(e => (string?)e!["id"] == (string)callerEntry["id"]!)!;
        Assert.Equal("Lunch", (string?)callerEntryAfter!["meal"]);

        // Another user can neither read the food nor change the entry or the planned item.
        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/foods/{foodId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PatchAsJsonAsync($"/api/diary/{entry["id"]}", new { amount = 99.0, unit = "g" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync("/api/diary/move", new
        {
            date = Day, entryIds = new[] { (string)entry["id"]! }, meal = "Breakfast",
        })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync($"/api/plan/{plan["id"]}/amount", new { amount = 99.0, unit = "g" })).StatusCode);
        // Delete selected: another user's entry is not found (nothing deleted), and a mixed-owner set deletes nothing either.
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsJsonAsync("/api/diary/delete", new { date = Day, entryIds = new[] { (string)entry["id"]! } })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await a.PostAsJsonAsync("/api/diary/delete", new
        {
            date = Day, entryIds = new[] { (string)callerEntry["id"]!, (string)otherEntry["id"]! },
        })).StatusCode);
        var otherDay = await Json(await b.GetAsync($"/api/diary/{Day:yyyy-MM-dd}"));
        Assert.Contains(otherDay["meals"]!.AsArray().SelectMany(m => m!["entries"]!.AsArray()), e => (string?)e!["id"] == (string)otherEntry["id"]!);
        Assert.Equal(HttpStatusCode.NoContent, (await a.PostAsJsonAsync("/api/diary/delete", new { date = Day, entryIds = new[] { (string)callerEntry["id"]! } })).StatusCode);
        var stillDay = await Json(await a.GetAsync($"/api/diary/{Day:yyyy-MM-dd}"));
        Assert.Contains("\"unit\":\"oz\"", stillDay.ToJsonString());
        // Count entries, not text: the day's meal sections also carry their own "meal" label.
        var dinnerEntries = stillDay["meals"]!.AsArray().SelectMany(m => m!["entries"]!.AsArray()).Count(e => (string?)e!["meal"] == "Dinner");
        Assert.Equal(2, dinnerEntries);
    }

    [PostgresFact]
    public async Task Rematch_all_preview_saves_nothing_and_only_touches_your_own_recipes()
    {
        var a = await NewMember();
        var b = await NewMember();
        var recipe = await Json(await a.PostAsJsonAsync("/api/recipes", new { name = "Qzwv bowl", servings = 1, ingredients = new[] { "100 g qzwvberry" } }));
        var id = (string)recipe["summary"]!["id"]!;
        Assert.Equal("Unmatched", (string?)recipe["ingredients"]![0]!["status"]);
        // The food now exists (as an improved matcher would now find it).
        await a.PostAsJsonAsync("/api/foods", new
        {
            name = "Qzwvberry", brand = (string?)null, barcode = (string?)null, servingGrams = 100.0, servingDescription = "100 g",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 250 },
        });

        // Another member's re-match neither sees nor changes this recipe.
        var other = await Json(await b.PostAsync("/api/recipes/rematch-all?apply=true", null));
        Assert.DoesNotContain(other["changed"]!.AsArray(), c => (string?)c!["id"] == id);

        var preview = await Json(await a.PostAsync("/api/recipes/rematch-all", null));
        Assert.False((bool)preview["applied"]!);
        var change = preview["changed"]!.AsArray().Single(c => (string?)c!["id"] == id)!;
        Assert.Equal(250, (double)change["kcalPerServingAfter"]!);
        var stillUnmatched = await Json(await a.GetAsync($"/api/recipes/{id}"));
        Assert.Equal("Unmatched", (string?)stillUnmatched["ingredients"]![0]!["status"]);   // preview wrote nothing

        var applied = await Json(await a.PostAsync("/api/recipes/rematch-all?apply=true", null));
        Assert.True((bool)applied["applied"]!);
        var now = await Json(await a.GetAsync($"/api/recipes/{id}"));
        Assert.Equal("AutoMatched", (string?)now["ingredients"]![0]!["status"]);
        Assert.Equal(250, (double)now["summary"]!["perServing"]!["calories"]!);
    }

    [PostgresFact]
    public async Task Recipe_search_json_says_why_a_recipe_matched_and_lists_name_matches_first()
    {
        var a = await NewMember();
        await a.PostAsJsonAsync("/api/recipes", new { name = "Qzx chipotle chili", servings = 4, ingredients = new[] { "1 lb ground beef", "1 tbsp apple cider vinegar" } });
        await a.PostAsJsonAsync("/api/recipes", new { name = "Qzx apple crumble", servings = 4, ingredients = new[] { "4 apples" } });
        var list = (await a.GetFromJsonAsync<JsonArray>("/api/recipes?search=Apple"))!.Where(r => ((string)r!["name"]!).StartsWith("Qzx")).ToList();
        Assert.Equal(["Qzx apple crumble", "Qzx chipotle chili"], list.Select(r => (string)r!["name"]!));
        Assert.Null(list[0]!["matchedOn"]);
        Assert.Equal("Ingredient", (string?)list[1]!["matchedOn"]);
        Assert.Equal("1 tbsp apple cider vinegar", (string?)list[1]!["matchedText"]);
    }

    [PostgresFact]
    public async Task Copying_a_meal_copies_only_your_own_entries_to_your_own_day()
    {
        var a = await NewMember();
        var b = await NewMember();
        var food = await Json(await a.PostAsJsonAsync("/api/foods", new
        {
            name = "Qzc oats", brand = (string?)null, barcode = (string?)null, servingGrams = 40.0, servingDescription = "1 cup",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 150 },
        }));
        await a.PostAsJsonAsync("/api/diary/food", new { date = Day, meal = "Breakfast", foodId = (string)food["id"]!, grams = 40.0 });
        var tomorrow = Day.AddDays(1);

        // Another member copying the same date's breakfast gets nothing of A's.
        var theirs = (await (await b.PostAsJsonAsync("/api/diary/copy", new { from = Day, to = tomorrow, meal = "Breakfast", toMeal = "Lunch" })).Content.ReadFromJsonAsync<JsonArray>())!;
        Assert.Empty(theirs);
        var mine = (await (await a.PostAsJsonAsync("/api/diary/copy", new { from = Day, to = tomorrow, meal = "Breakfast", toMeal = "Lunch" })).Content.ReadFromJsonAsync<JsonArray>())!;
        var copy = Assert.Single(mine)!;
        Assert.Equal("Lunch", (string?)copy["meal"]);
        Assert.Equal(tomorrow.ToString("yyyy-MM-dd"), (string?)copy["date"]);
        Assert.Equal(150, (double)copy["item"]!["nutrition"]!["calories"]!);
        var bTomorrow = await Json(await b.GetAsync($"/api/diary/{tomorrow:yyyy-MM-dd}"));
        Assert.Empty(bTomorrow["meals"]!.AsArray().SelectMany(m => m!["entries"]!.AsArray()));
    }

    [PostgresFact]
    public async Task Saving_a_meal_as_a_recipe_uses_only_your_own_diary()
    {
        var a = await NewMember();
        var b = await NewMember();
        var food = await Json(await a.PostAsJsonAsync("/api/foods", new
        {
            name = "Qzr granola", brand = (string?)null, barcode = (string?)null, servingGrams = 50.0, servingDescription = "1/2 cup",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 220, ["1003"] = 6 },
        }));
        await a.PostAsJsonAsync("/api/diary/food", new { date = Day, meal = "Breakfast", foodId = (string)food["id"]!, grams = 50.0 });

        Assert.Equal(HttpStatusCode.BadRequest, (await b.PostAsJsonAsync("/api/recipes/from-meal", new { date = Day, meal = "Breakfast", name = "Stolen" })).StatusCode);
        var saved = await Json(await a.PostAsJsonAsync("/api/recipes/from-meal", new { date = Day, meal = "Breakfast", name = "Qzr breakfast" }));
        Assert.Equal("Qzr breakfast", (string?)saved["summary"]!["name"]);
        Assert.Equal(220, (double)saved["summary"]!["perServing"]!["calories"]!);
        Assert.Equal("Confirmed", (string?)saved["ingredients"]![0]!["status"]);
        Assert.DoesNotContain((await b.GetFromJsonAsync<JsonArray>("/api/recipes"))!, r => (string?)r!["name"] == "Qzr breakfast");
    }

    [PostgresFact]
    public async Task Splitting_a_logged_recipe_works_only_on_your_own_entry()
    {
        var a = await NewMember();
        var b = await NewMember();
        var food = await Json(await a.PostAsJsonAsync("/api/foods", new
        {
            name = "Qzs rice", brand = (string?)null, barcode = (string?)null, servingGrams = 100.0, servingDescription = "100 g",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 130 },
        }));
        var recipe = await Json(await a.PostAsJsonAsync("/api/recipes", new { name = "Qzs bowl", servings = 2, ingredients = new[] { "200 g qzs rice" } }));
        var rid = (string)recipe["summary"]!["id"]!;
        await a.PutAsJsonAsync($"/api/recipes/{rid}/ingredients/0", new { foodId = (string)food["id"]!, grams = 200.0 });
        var entry = await Json(await a.PostAsJsonAsync("/api/diary/recipe", new { date = Day, meal = "Dinner", recipeId = rid, servings = 1.0 }));
        var id = (string)entry["id"]!;

        Assert.Equal(HttpStatusCode.NotFound, (await b.GetAsync($"/api/diary/{id}/ingredients")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"/api/diary/{id}/split", null)).StatusCode);
        var preview = await Json(await a.GetAsync($"/api/diary/{id}/ingredients"));
        Assert.Equal(100, (double)preview["lines"]![0]!["grams"]!);
        var made = (await (await a.PostAsync($"/api/diary/{id}/split", null)).Content.ReadFromJsonAsync<JsonArray>())!;
        Assert.Equal(130, (double)Assert.Single(made)!["item"]!["nutrition"]!["calories"]!);
        var day = await Json(await a.GetAsync($"/api/diary/{Day:yyyy-MM-dd}"));
        Assert.DoesNotContain(day["meals"]!.AsArray().SelectMany(m => m!["entries"]!.AsArray()), e => (string?)e!["id"] == id);
    }

    [PostgresFact]
    public async Task Ask_rejects_long_messages_and_limits_each_person_per_minute()
    {
        var a = await NewMember();
        var b = await NewMember();
        var tooLong = new { text = new string('a', 1001), date = Day };
        for (int i = 0; i < 20; i++)
        {
            var r = await a.PostAsJsonAsync("/api/assistant", tooLong);
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);   // checked before any AI call
            if (i == 0) Assert.Contains("too long", await r.Content.ReadAsStringAsync());
        }
        Assert.Equal(HttpStatusCode.TooManyRequests, (await a.PostAsJsonAsync("/api/assistant", tooLong)).StatusCode);
        // Per person: someone else isn't affected.
        Assert.Equal(HttpStatusCode.BadRequest, (await b.PostAsJsonAsync("/api/assistant", tooLong)).StatusCode);
    }

    [PostgresFact]
    public async Task Ask_finds_only_your_own_entries_to_change_or_remove()
    {
        var a = await NewMember();
        var b = await NewMember();
        var food = await Json(await a.PostAsJsonAsync("/api/foods", new
        {
            name = "Qzt cookie", brand = (string?)null, barcode = (string?)null, servingGrams = 30.0, servingDescription = "1 cookie",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 150 },
        }));
        await a.PostAsJsonAsync("/api/diary/foods", new { date = Day, meal = "Snack", items = new[] { new { foodId = (string)food["id"]!, grams = 30.0 } } });

        var theirs = await Json(await b.PostAsJsonAsync("/api/assistant", new { text = "remove the qzt cookie", date = Day }));
        Assert.Empty(theirs["entryEdits"]![0]!["candidates"]!.AsArray());
        var mine = await Json(await a.PostAsJsonAsync("/api/assistant", new { text = "remove the qzt cookie", date = Day }));
        Assert.Single(mine["entryEdits"]![0]!["candidates"]!.AsArray());
        var day = await Json(await a.GetAsync($"/api/diary/{Day:yyyy-MM-dd}"));
        Assert.Single(day["meals"]!.AsArray().SelectMany(m => m!["entries"]!.AsArray()));   // asking removed nothing
    }

    [PostgresFact]
    public async Task Reading_label_text_needs_sign_in_returns_flagged_values_and_saves_nothing()
    {
        var anonymous = api.Client(null);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync("/api/foods/label/read", new { text = "Calories 100" })).StatusCode);
        var a = await NewMember();
        var r = await Json(await a.PostAsJsonAsync("/api/foods/label/read", new { text = "Serving size 1 bar (40g)\nCalories 190\nTotal Fat 7g 9%\nSodium 1500mg 7%\nProtein 10g" }));
        Assert.Equal(40, (double)r["servingGrams"]!);
        var sodium = r["values"]!.AsArray().Single(v => (int)v!["nutrientId"]! == 1093)!;
        Assert.Equal(1500, (double)sodium["amount"]!);
        Assert.NotNull((string?)sodium["check"]);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsJsonAsync("/api/foods/label/read", new { text = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsJsonAsync("/api/foods/label/read", new { text = new string('x', 20_001) })).StatusCode);
        Assert.DoesNotContain((await a.GetFromJsonAsync<JsonArray>("/api/foods/search?q=bar"))!, f => ((string?)f!["name"] ?? "").Contains("Serving"));

        // Saved after checking: a photo-read food says so; a typed one, or an unknown "from", says nothing.
        object Body(string name, string? from) => new { name, servingGrams = 40.0, nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 190 }, from };
        var photo = await Json(await a.PostAsJsonAsync("/api/foods", Body("Zqxv photo bar", "photo")));
        Assert.Equal("photo", (string?)photo["enteredFrom"]);
        Assert.Equal("photo", (string?)(await Json(await a.GetAsync($"/api/foods/{photo["id"]}")))["enteredFrom"]);
        Assert.Null((string?)(await Json(await a.PostAsJsonAsync("/api/foods", Body("Zqxv typed bar", null))))["enteredFrom"]);
        Assert.Null((string?)(await Json(await a.PostAsJsonAsync("/api/foods", Body("Zqxv odd bar", "fdc:123"))))["enteredFrom"]);

        // A drink labelled only in mL is saved per 100 mL and logged in mL: 1 can (355 mL) of 9 kcal.
        var can = await Json(await a.PostAsJsonAsync("/api/foods", new
        {
            name = "Zqxv sparkling juice", servingGrams = 355.0, servingDescription = "1 Can", servingUnit = "ml",
            nutrientsPerServing = new Dictionary<string, double> { ["1008"] = 9, ["1005"] = 2 }, from = "photo",
        }));
        Assert.Equal("ml", (string?)can["baseUnit"]);
        Assert.Equal(2.5, (double)can["per100g"]!["calories"]!, 1);
        Assert.Contains(can["portions"]!.AsArray(), p => (string?)p!["description"] == "1 Can" && (double)p["grams"]! == 355);
    }

    [PostgresFact]
    public async Task A_new_member_starts_with_default_targets_not_the_owners()
    {
        (await Owner().PutAsJsonAsync("/api/targets", new { calories = 1666.0 })).EnsureSuccessStatusCode();
        var member = await NewMember();
        Assert.NotEqual(1666.0, (double)(await Json(await member.GetAsync("/api/targets")))["calories"]!);
    }
}

internal sealed class FixedRelease : NutriPlan.Application.Abstractions.IAndroidReleaseSource
{
    public static readonly NutriPlan.Application.Abstractions.AndroidReleaseInfo Info = new("1.1.0", 64, "f834fbc5ed6d2e00e2f5adf39f42bc39ef5f4b25",
        "android-v1.1.0-build64", "https://github.com/sunbot/intake-grid/releases/download/android-v1.1.0-build64/IntakeGrid.apk",
        "https://github.com/sunbot/intake-grid/releases/tag/android-v1.1.0-build64", DateTimeOffset.Parse("2026-12-19T12:00:00Z"), ["Version the Android app (#124)"]);
    public Task<NutriPlan.Application.Abstractions.AndroidReleaseInfo?> LatestAsync(CancellationToken ct = default) =>
        Task.FromResult<NutriPlan.Application.Abstractions.AndroidReleaseInfo?>(Info);
}
