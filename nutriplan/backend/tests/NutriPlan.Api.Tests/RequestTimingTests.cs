using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.Logging;

namespace NutriPlan.Api.Tests;

public sealed class RequestTimingTests
{
    [Theory]
    [InlineData(true, "/api/foods/barcode/{code}")]
    [InlineData(false, "unmatched")]
    public async Task Failed_request_logs_only_the_route_and_final_status(bool matched, string expected)
    {
        var context = new DefaultHttpContext();
        context.Request.Method = "GET";
        context.Request.Path = "/api/foods/barcode/123456789";
        context.Request.QueryString = new QueryString("?q=private");
        if (matched)
            context.SetEndpoint(new RouteEndpoint(_ => Task.CompletedTask,
                RoutePatternFactory.Parse("/api/foods/barcode/{code}"), 0, null, null));
        var log = new TestLogger();
        var middleware = new RequestTimingMiddleware(ctx =>
        {
            ctx.SetEndpoint(null);
            ctx.Response.StatusCode = 503;
            return Task.CompletedTask;
        }, log);

        await middleware.InvokeAsync(context);

        var line = Assert.Single(log.Messages);
        Assert.Contains($"GET {expected} 503", line);
        Assert.DoesNotContain("123456789", line);
        Assert.DoesNotContain("private", line);
    }

    private sealed class TestLogger : ILogger<RequestTimingMiddleware>
    {
        public List<string> Messages { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId id, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) => Messages.Add(formatter(state, exception));
    }
}
