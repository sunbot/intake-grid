using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using NutriPlan.Application.Abstractions;

namespace NutriPlan.Infrastructure.External;

public sealed class AndroidReleaseOptions
{
    public const string Section = "AndroidRelease";
    /// <summary>
    /// The newest build's manifest, which the APK workflow publishes with every release. Must be an https address on
    /// github.com; anything else turns the update check off.
    /// </summary>
    public string ManifestUrl { get; set; } = "https://github.com/sunbot/intake-grid/releases/download/android-latest/version.json";
}

/// <summary>
/// Reads the newest Android release manifest (written by <c>scripts/android-release.mjs</c>) and keeps it for 10 minutes,
/// so every phone asking "am I up to date?" costs GitHub one request per 10 minutes at most. A failed read keeps the last
/// good answer (or none) and is retried after a minute. Nothing in the manifest is trusted beyond what it is: links must
/// point at this repository's releases, and sizes are bounded.
/// </summary>
public sealed partial class AndroidReleaseSource(IHttpClientFactory http, IOptions<AndroidReleaseOptions> options, TimeProvider time,
    ILogger<AndroidReleaseSource> logger) : IAndroidReleaseSource
{
    public const string HttpClientName = "android-release";
    public static readonly TimeSpan Fresh = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan RetryAfterFailure = TimeSpan.FromMinutes(1);
    private const int MaxBytes = 64 * 1024;
    private const int MaxNotes = 30;
    private const int MaxNoteLength = 300;

    private readonly SemaphoreSlim gate = new(1, 1);
    private AndroidReleaseInfo? last;
    private DateTimeOffset nextRead = DateTimeOffset.MinValue;

    public async Task<AndroidReleaseInfo?> LatestAsync(CancellationToken ct = default)
    {
        if (time.GetUtcNow() < nextRead) return last;
        await gate.WaitAsync(ct);
        try
        {
            if (time.GetUtcNow() < nextRead) return last;   // someone else just read it
            var url = options.Value.ManifestUrl;
            var prefix = ReleasesPrefix(url);
            if (prefix is null)
            {
                logger.LogWarning("AndroidRelease:ManifestUrl is not an https address on github.com; the app's update check is off");
                nextRead = DateTimeOffset.MaxValue;
                return last = null;
            }
            var read = await ReadAsync(url, prefix, ct);
            if (read is not null) last = read;
            nextRead = time.GetUtcNow() + (read is not null ? Fresh : RetryAfterFailure);
            return last;
        }
        finally
        {
            gate.Release();
        }
    }

    private async Task<AndroidReleaseInfo?> ReadAsync(string url, string prefix, CancellationToken ct)
    {
        try
        {
            using var response = await http.CreateClient(HttpClientName).GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogInformation("Android release manifest: HTTP {Status}", (int)response.StatusCode);
                return null;
            }
            await using var stream = await response.Content.ReadAsStreamAsync(ct);
            var buffer = new byte[MaxBytes + 1];
            var total = 0;
            int n;
            while (total <= MaxBytes && (n = await stream.ReadAsync(buffer.AsMemory(total, buffer.Length - total), ct)) > 0) total += n;
            if (total > MaxBytes)
            {
                logger.LogWarning("Android release manifest is larger than {Max} bytes; ignored", MaxBytes);
                return null;
            }
            var parsed = Parse(buffer.AsSpan(0, total), prefix);
            if (parsed is null) logger.LogWarning("Android release manifest is not in the expected form; ignored");
            return parsed;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or IOException && !ct.IsCancellationRequested)
        {
            logger.LogInformation("Android release manifest unavailable: {Error}", e.Message);
            return null;
        }
    }

    /// <summary>"https://github.com/owner/repo/releases/" for a manifest under that repository's releases; otherwise null.</summary>
    public static string? ReleasesPrefix(string? manifestUrl)
    {
        if (!Uri.TryCreate(manifestUrl, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps || u.Host != "github.com" || !u.IsDefaultPort) return null;
        var m = RepoReleases().Match(u.AbsolutePath);
        return m.Success ? $"https://github.com{m.Value}" : null;
    }

    /// <summary>The manifest, checked field by field; null if anything required is missing or out of shape.</summary>
    public static AndroidReleaseInfo? Parse(ReadOnlySpan<byte> json, string releasesPrefix)
    {
        try
        {
            using var doc = JsonDocument.Parse(json.ToArray());
            var r = doc.RootElement;
            if (r.ValueKind != JsonValueKind.Object) return null;
            var versionName = Str(r, "versionName");
            var commit = Str(r, "commit");
            var tag = Str(r, "tag");
            var apkUrl = Str(r, "apkUrl");
            var releaseUrl = Str(r, "releaseUrl");
            if (versionName is null || !VersionName().IsMatch(versionName)) return null;
            if (!r.TryGetProperty("versionCode", out var code) || code.ValueKind != JsonValueKind.Number || !code.TryGetInt32(out var versionCode)
                || versionCode is < 1 or > 2_100_000_000) return null;
            if (commit is null || !Sha().IsMatch(commit)) return null;
            if (tag is null || !Tag().IsMatch(tag)) return null;
            if (apkUrl != $"{releasesPrefix}download/{tag}/IntakeGrid.apk") return null;
            if (releaseUrl != $"{releasesPrefix}tag/{tag}") return null;
            DateTimeOffset? published = DateTimeOffset.TryParse(Str(r, "publishedAt"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var p) ? p : null;
            var notes = new List<string>();
            if (r.TryGetProperty("notes", out var arr) && arr.ValueKind == JsonValueKind.Array)
                foreach (var item in arr.EnumerateArray())
                {
                    if (notes.Count == MaxNotes) break;
                    if (item.ValueKind != JsonValueKind.String) continue;
                    var line = item.GetString()!.Trim();
                    if (line.Length == 0) continue;
                    notes.Add(line.Length > MaxNoteLength ? line[..(MaxNoteLength - 1)] + "…" : line);
                }
            return new AndroidReleaseInfo(versionName, versionCode, commit, tag, apkUrl, releaseUrl, published, notes);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static string? Str(JsonElement r, string name) =>
        r.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    [GeneratedRegex(@"^/[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}/releases/")]
    private static partial Regex RepoReleases();
    [GeneratedRegex(@"^\d{1,4}\.\d{1,4}\.\d{1,4}$")]
    private static partial Regex VersionName();
    [GeneratedRegex(@"^[0-9a-f]{40}$")]
    private static partial Regex Sha();
    [GeneratedRegex(@"^android-[A-Za-z0-9._-]{1,100}$")]
    private static partial Regex Tag();
}
