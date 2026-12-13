using NutriPlan.Infrastructure.Ai;

namespace NutriPlan.Infrastructure.Tests;

public class AiMeterTests
{
    [Fact]
    public void Short_prompt_prices_are_in_dollars()
    {
        Assert.Equal(0.014m, AiMeter.Estimate("claude-opus-5-5", 2000, 300));
        Assert.Equal(0.007m, AiMeter.Estimate("claude-sonnet-5-5", 2000, 300));
        Assert.Equal(0.00035m, AiMeter.Estimate("claude-haiku-5-5", 2000, 300));
        Assert.Null(AiMeter.Estimate("unknown", 1, 1));
    }

    [Fact]
    public void Budget_is_opt_in_and_stops_at_threshold()
    {
        var row = new UsageRow("Recipes", "claude-opus-5-5", 1, 0, 300, 100, 50, 0.01m, 0);
        Assert.False(new UsageReport(default, null, [row]).Paused);
        Assert.False(new UsageReport(default, 1m, [row]).Paused);
        Assert.True(new UsageReport(default, 0.01m, [row]).Paused);
        Assert.True(new UsageReport(default, 0m, []).Paused);
        Assert.True(new UsageReport(default, 1m, [row with { Unpriced = 1 }]).Paused);
    }
}
