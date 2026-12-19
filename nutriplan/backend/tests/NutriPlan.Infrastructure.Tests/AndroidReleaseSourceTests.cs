using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using NutriPlan.Infrastructure.External;

namespace NutriPlan.Infrastructure.Tests;

/// <summary>The app's update check: reading the newest Android release manifest (mocked, no network).</summary>
public class AndroidReleaseSourceTests
{
    private const string Url = "https://github.com/sunbot/intake-grid/releases/download/android-latest/version.json";
    private const string Prefix = "https://github.com/sunbot/intake-grid/releases/";
    private const string Sha = "f834fbc5ed6d2e00e2f5adf39f42bc39ef5f4b25";

    private static string Manifest(string? versionName = "1.1.0", object? versionCode = null, string tag = "android-v1.1.0-build64",
        string? apkUrl = null, string? releaseUrl = null, string notes = """["Version the Android app (#124)","Ask fixes (#123)"]""") =>
        $$"""
        {"versionName":{{(versionName is null ? "null" : $"\"{versionName}\"")}},"versionCode":{{versionCode ?? 64}},"commit":"{{Sha}}","tag":"{{tag}}",
         "apkUrl":"{{apkUrl ?? $"{Prefix}download/{tag}/IntakeGrid.apk"}}","releaseUrl":"{{releaseUrl ?? $"{Prefix}tag/{tag}"}}",
         "publishedAt":"2026-12-19T12:00:00.000Z","notes":{{notes}}}
        """;

    private static byte[] B(string s) => Encoding.UTF8.GetBytes(s);

    [Fact]
    public void A_well_formed_manifest_is_read_in_full()
    {
        var r = AndroidReleaseSource.Parse(B(Manifest()), Prefix);
        Assert.NotNull(r);
        Assert.Equal("1.1.0", r.VersionName);
        Assert.Equal(64, r.VersionCode);
        Assert.Equal(Sha, r.Commit);
        Assert.Equal($"{Prefix}download/android-v1.1.0-build64/IntakeGrid.apk", r.ApkUrl);
        Assert.Equal(new DateTimeOffset(2026, 12, 19, 12, 0, 0, TimeSpan.Zero), r.PublishedAt);
        Assert.Equal(["Version the Android app (#124)", "Ask fixes (#123)"], r.Notes);
    }

    [Theory]
    [InlineData("v1.1.0", 64, null)]
    [InlineData("1.1", 64, null)]
    [InlineData(null, 64, null)]
    [InlineData("1.1.0", 0, null)]
    [InlineData("1.1.0", "\"64\"", null)]
    [InlineData("1.1.0", 64, "https://evil.example/IntakeGrid.apk")]
    [InlineData("1.1.0", 64, "https://github.com/someone-else/repo/releases/download/android-v1.1.0-build64/IntakeGrid.apk")]
    [InlineData("1.1.0", 64, "https://github.com/sunbot/intake-grid/releases/download/android-latest/IntakeGrid.apk")]
    public void A_manifest_out_of_shape_or_linking_elsewhere_is_ignored(string? versionName, object versionCode, string? apkUrl)
    {
        Assert.Null(AndroidReleaseSource.Parse(B(Manifest(versionName, versionCode, apkUrl: apkUrl)), Prefix));
    }

    [Fact]
    public void Junk_is_ignored_and_notes_are_bounded()
    {
        Assert.Null(AndroidReleaseSource.Parse(B("not json"), Prefix));
        Assert.Null(AndroidReleaseSource.Parse(B("[1,2]"), Prefix));
        Assert.Null(AndroidReleaseSource.Parse(B(Manifest(tag: "../../evil")), Prefix));
        var many = "[" + string.Join(",", Enumerable.Range(1, 50).Select(i => $"\"Change {i}\"")) + ",42,\"   \",\"" + new string('x', 500) + "\"]";
        var r = AndroidReleaseSource.Parse(B(Manifest(notes: many)), Prefix)!;
        Assert.Equal(30, r.Notes.Count);
        var longOne = AndroidReleaseSource.Parse(B(Manifest(notes: "[\"" + new string('x', 500) + "\"]")), Prefix)!;
        Assert.Equal(300, longOne.Notes[0].Length);
    }

    [Theory]
    [InlineData(Url, Prefix)]
    [InlineData("http://github.com/sunbot/intake-grid/releases/download/android-latest/version.json", null)]
    [InlineData("https://example.com/sunbot/intake-grid/releases/download/android-latest/version.json", null)]
    [InlineData("https://github.com:8443/sunbot/intake-grid/releases/download/android-latest/version.json", null)]
    [InlineData("https://github.com/sunbot/intake-grid/blob/master/version.json", null)]
    [InlineData("not a url", null)]
    public void Only_a_github_release_address_is_used(string url, string? prefix)
    {
        Assert.Equal(prefix, AndroidReleaseSource.ReleasesPrefix(url));
    }

    [Fact]
    public async Task Cached_for_ten_minutes_and_a_failure_keeps_the_last_good_answer()
    {
        var clock = new StepTime();
        var calls = 0;
        var answer = (HttpStatusCode.OK, Manifest());
        var source = Source(_ => { calls++; return answer; }, clock);

        Assert.Equal(64, (await source.LatestAsync())!.VersionCode);
        await source.LatestAsync();
        Assert.Equal(1, calls);

        clock.Advance(AndroidReleaseSource.Fresh);
        answer = (HttpStatusCode.ServiceUnavailable, "");
        Assert.Equal(64, (await source.LatestAsync())!.VersionCode);   // stale but true beats nothing
        Assert.Equal(2, calls);

        clock.Advance(AndroidReleaseSource.RetryAfterFailure);
        answer = (HttpStatusCode.OK, Manifest("1.2.0", 70, "android-v1.2.0-build70"));
        Assert.Equal("1.2.0", (await source.LatestAsync())!.VersionName);
        Assert.Equal(3, calls);
    }

    [Fact]
    public async Task Nothing_readable_means_no_answer_rather_than_a_guess()
    {
        Assert.Null(await Source(_ => (HttpStatusCode.NotFound, ""), new StepTime()).LatestAsync());
        Assert.Null(await Source(_ => (HttpStatusCode.OK, "{\"versionName\":\"1.1.0\"}"), new StepTime()).LatestAsync());
        Assert.Null(await Source(_ => (HttpStatusCode.OK, new string(' ', 70_000)), new StepTime()).LatestAsync());
        Assert.Null(await Source(_ => throw new HttpRequestException("offline"), new StepTime()).LatestAsync());
        var calls = 0;
        Assert.Null(await Source(_ => { calls++; return (HttpStatusCode.OK, Manifest()); }, new StepTime(), "https://example.com/x/y/releases/v.json").LatestAsync());
        Assert.Equal(0, calls);   // a bad configured address is never requested
    }

    private static AndroidReleaseSource Source(Func<HttpRequestMessage, (HttpStatusCode, string)> respond, TimeProvider clock, string url = Url) =>
        new(new Factory(respond), Options.Create(new AndroidReleaseOptions { ManifestUrl = url }), clock, NullLogger<AndroidReleaseSource>.Instance);

    private sealed class Factory(Func<HttpRequestMessage, (HttpStatusCode, string)> respond) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new Stub(respond));
    }

    private sealed class Stub(Func<HttpRequestMessage, (HttpStatusCode, string)> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var (code, body) = respond(r);
            return Task.FromResult(new HttpResponseMessage(code) { Content = new StringContent(body) });
        }
    }

    private sealed class StepTime : TimeProvider
    {
        private DateTimeOffset now = new(2026, 12, 19, 12, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => now;
        public void Advance(TimeSpan by) => now += by;
    }
}
