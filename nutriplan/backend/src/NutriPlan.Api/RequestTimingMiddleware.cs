using System.Diagnostics;

namespace NutriPlan.Api;

public sealed class RequestTimingMiddleware(RequestDelegate next, ILogger<RequestTimingMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        if (!context.Request.Path.StartsWithSegments("/api"))
        {
            await next(context);
            return;
        }

        // Capture the template before exception handling clears the endpoint. Paths can contain barcodes or user IDs.
        var route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "unmatched";
        var start = Stopwatch.GetTimestamp();
        var completed = false;
        try
        {
            await next(context);
            completed = true;
        }
        finally
        {
            var ms = (long)Stopwatch.GetElapsedTime(start).TotalMilliseconds;
            var status = completed ? context.Response.StatusCode : context.RequestAborted.IsCancellationRequested ? 499 : 500;
            if (ms >= 1000 || status >= 500)
                logger.LogWarning("API request: {Method} {Route} {Status} {Ms} ms", context.Request.Method, route, status, ms);
        }
    }
}
