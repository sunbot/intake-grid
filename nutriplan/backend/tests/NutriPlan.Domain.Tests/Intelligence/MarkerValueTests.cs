using NutriPlan.Domain.Intelligence;

namespace NutriPlan.Domain.Tests.Intelligence;

/// <summary>
/// The unknown-versus-zero value model. Expected numbers in the reference tests were worked out by hand (shown in each
/// comment), not produced by the code under test. Amounts are exact decimals, so numerical tolerance is zero: results must
/// equal the hand calculation exactly.
/// </summary>
public class MarkerValueTests
{
    private static readonly Provenance Src = new("USDA FoodData Central, Foundation", "fdc-0", "2026-04-30");
    private static readonly Provenance Sr = new("USDA FoodData Central, SR Legacy", "fdc-175167", "2018-04");
    private const CompositionUnit G = CompositionUnit.Gram, Mg = CompositionUnit.Milligram, Ug = CompositionUnit.Microgram;

    private static Contribution C(MarkerValue v, decimal grams) => MarkerCalculator.Contribute(v, grams);

    // ---- reference calculations (hand-computed) ------------------------------------------------------------------

    [Theory]
    [InlineData(50, 60)]    // 120 × 50 / 100 = 60
    [InlineData(75, 90)]    // 120 × 75 / 100 = 90
    [InlineData(150, 180)]  // 120 × 150 / 100 = 180
    public void The_prompts_reference_concentration_gives_the_hand_computed_amounts(int grams, int expectedMg)
    {
        var c = C(MarkerValue.Measured(120m, Mg, Src), grams);
        Assert.Equal(expectedMg, c.Amount);
        Assert.Equal(Mg, c.Unit);
    }

    [Fact]
    public void Salmon_EPA_and_DHA_for_three_ounces_match_the_published_per_100g_values()
    {
        // USDA FoodData Central SR Legacy 175167, Atlantic salmon, farmed, raw: EPA 0.862 g, DHA 1.104 g per 100 g (read from the API on 2026-12-14).
        // 3 oz = 85 g (rounded). EPA: 0.862 × 85 / 100 = 0.7327 g. DHA: 1.104 × 85 / 100 = 0.9384 g. Sum: 1.6711 g.
        var epa = C(MarkerValue.Measured(0.862m, G, Sr), 85m);
        var dha = C(MarkerValue.Measured(1.104m, G, Sr), 85m);
        Assert.Equal(0.7327m, epa.Amount);
        Assert.Equal(0.9384m, dha.Amount);
        Assert.Equal(1.6711m, epa.Amount + dha.Amount);
    }

    [Fact]
    public void Unit_conversions_are_exact()
    {
        Assert.Equal(732.7m, CompositionUnits.Convert(0.7327m, G, Mg));        // 0.7327 g × 1000
        Assert.Equal(732_700m, CompositionUnits.Convert(0.7327m, G, Ug));      // × 1,000,000
        Assert.Equal(0.7327m, CompositionUnits.Convert(732_700m, Ug, G));
        Assert.Equal(2.5m, CompositionUnits.Convert(2_500m, Ug, Mg));          // 2500 µg = 2.5 mg
    }

    [Fact]
    public void Mixed_units_are_added_in_the_totals_unit()
    {
        // 100 g with 2 mg/100 g = 2 mg, plus 100 g with 500 µg/100 g = 500 µg = 0.5 mg. Total 2.5 mg.
        var t = MarkerTotal.Of(Mg, [C(MarkerValue.Measured(2m, Mg, Src), 100m), C(MarkerValue.Measured(500m, Ug, Src), 100m)]);
        Assert.Equal(2.5m, t.MeasuredAmount);
    }

    // ---- unknown is not zero ------------------------------------------------------------------------------------

    [Fact]
    public void An_unknown_value_adds_no_amount_and_makes_the_total_partial()
    {
        var t = MarkerTotal.Of(G, [C(MarkerValue.Measured(1m, G, Src), 100m), C(MarkerValue.Unknown, 100m)]);
        Assert.Equal(0.01m * 100m, t.MeasuredAmount);              // 1 g/100 g × 100 g / 100 = 1 g
        Assert.Equal(0.5m, t.Coverage);                            // 100 of 200 g
        Assert.Equal(0.5m, t.UnknownShare);
        Assert.True(t.IsPartial);
        Assert.Contains(t.Warnings, w => w.Code == "unknown" && w.Grams == 100m);
    }

    [Fact]
    public void A_measured_zero_counts_as_known_but_an_assumed_zero_does_not()
    {
        var measured = MarkerTotal.Of(G, [C(MarkerValue.MeasuredZero(G, Src), 100m)]);
        Assert.Equal(0m, measured.MeasuredAmount);
        Assert.Equal(1m, measured.Coverage);
        Assert.False(measured.IsPartial);

        var assumed = MarkerTotal.Of(G, [C(MarkerValue.AssumedZero(G, Sr), 100m)]);
        Assert.Equal(0m, assumed.MeasuredAmount);
        Assert.Equal(0m, assumed.Coverage);                        // not a measurement
        Assert.Equal(1m, assumed.LowConfidenceShare);
        Assert.True(assumed.IsPartial);
        Assert.Contains(assumed.Warnings, w => w.Code == "assumed-zero");
    }

    [Fact]
    public void Imputed_values_are_kept_apart_and_never_enter_the_lower_bound()
    {
        var t = MarkerTotal.Of(Ug, [C(MarkerValue.Measured(100m, Ug, Src), 100m), C(MarkerValue.Imputed(300m, Ug, Sr), 100m)]);
        Assert.Equal(100m, t.MeasuredAmount);
        Assert.Equal(300m, t.ImputedAmount);
        Assert.Equal(100m, t.LowerBound);
        Assert.Equal(0.5m, t.LowConfidenceShare);
        Assert.Contains(t.Warnings, w => w.Code == "imputed");
    }

    [Fact]
    public void Estimates_count_toward_the_lower_bound_and_are_reported_as_estimates()
    {
        var est = MarkerValue.Estimated(50m, Mg, new Provenance("Reference table", "x", "1", "calculated from food-group average"));
        var t = MarkerTotal.Of(Mg, [C(est, 200m)]);                 // 50 × 200 / 100 = 100 mg
        Assert.Equal(100m, t.EstimatedAmount);
        Assert.Equal(100m, t.LowerBound);
        Assert.Equal(0m, t.MeasuredAmount);
        Assert.Contains(t.Warnings, w => w.Code == "estimated");
    }

    [Fact]
    public void Below_detection_gives_an_upper_bound_only_when_the_limit_is_known()
    {
        var withLimit = MarkerTotal.Of(Mg, [C(MarkerValue.BelowDetection(Mg, Src, 0.2m), 150m)]);   // 0.2 × 150 / 100 = 0.3 mg
        Assert.Equal(0.3m, withLimit.BelowDetectionMax);
        Assert.Equal(0m, withLimit.LowerBound);
        var noLimit = MarkerTotal.Of(Mg, [C(MarkerValue.BelowDetection(Mg, Src), 150m)]);
        Assert.Null(noLimit.BelowDetectionMax);
        Assert.Equal(0m, MarkerTotal.Of(Mg, [C(MarkerValue.Measured(1m, Mg, Src), 10m)]).BelowDetectionMax);
    }

    [Fact]
    public void An_empty_total_has_no_coverage_and_is_partial()
    {
        var t = new MarkerTotal(G);
        Assert.Null(t.Coverage);
        Assert.True(t.IsPartial);
        Assert.Empty(t.Warnings);
    }

    [Fact]
    public void Provenance_is_kept_for_every_source_used()
    {
        var t = MarkerTotal.Of(G, [C(MarkerValue.Measured(1m, G, Src), 10m), C(MarkerValue.Measured(1m, G, Sr), 10m), C(MarkerValue.Measured(2m, G, Sr), 10m), C(MarkerValue.Unknown, 5m)]);
        Assert.Equal(new[] { Src, Sr }.OrderBy(p => p.Source), t.Sources.OrderBy(p => p.Source));
    }

    // ---- invalid input -------------------------------------------------------------------------------------------

    [Fact]
    public void Impossible_records_cannot_be_constructed()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => MarkerValue.Measured(-1m, G, Src));
        Assert.Throws<ArgumentOutOfRangeException>(() => MarkerValue.Measured(0m, G, Src));         // a zero is MeasuredZero
        Assert.Throws<ArgumentOutOfRangeException>(() => MarkerValue.Imputed(-0.1m, G, Sr));
        Assert.Throws<ArgumentException>(() => MarkerValue.Estimated(1m, G, Src));                  // no method stated
        Assert.Throws<ArgumentException>(() => MarkerValue.Measured(1m, G, new Provenance("", null, "1")));
        Assert.Throws<ArgumentException>(() => MarkerValue.MeasuredZero(G, new Provenance("USDA", null, "")));
        Assert.Throws<ArgumentOutOfRangeException>(() => MarkerValue.BelowDetection(G, Src, 0m));
        Assert.Null(MarkerValue.Unknown.Amount);
        Assert.Equal(ValueState.Unknown, MarkerValue.Unknown.State);
    }

    [Fact]
    public void Negative_grams_are_refused_and_zero_grams_contribute_nothing()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => C(MarkerValue.Measured(1m, G, Src), -1m));
        Assert.Equal(0m, C(MarkerValue.Measured(5m, G, Src), 0m).Amount);
    }

    // ---- properties (fixed seed, so a failure reproduces; exact decimal arithmetic) ------------------------------

    private static (MarkerValue Value, decimal Grams) Random(Random r)
    {
        var grams = r.Next(1, 5000) / 10m;                          // 0.1 to 499.9 g
        var amount = r.Next(1, 100_000) / 1000m;                    // 0.001 to 99.999 per 100 g
        var unit = (CompositionUnit)r.Next(0, 3);
        return ((ValueState)r.Next(1, 7) switch
        {
            ValueState.Measured => MarkerValue.Measured(amount, unit, Src),
            ValueState.MeasuredZero => MarkerValue.MeasuredZero(unit, Src),
            ValueState.BelowDetection => MarkerValue.BelowDetection(unit, Src, amount),
            ValueState.Estimated => MarkerValue.Estimated(amount, unit, new Provenance("t", null, "1", "m")),
            ValueState.AssumedZero => MarkerValue.AssumedZero(unit, Sr),
            _ => MarkerValue.Imputed(amount, unit, Sr),
        }, grams);
    }

    [Fact]
    public void Doubling_the_weight_doubles_the_contribution()
    {
        var r = new Random(1234);
        for (var i = 0; i < 500; i++)
        {
            var (v, g) = Random(r);
            Assert.Equal(C(v, g).Amount * 2, C(v, g * 2).Amount);
        }
    }

    [Fact]
    public void Splitting_a_serving_preserves_the_total()
    {
        var r = new Random(99);
        for (var i = 0; i < 500; i++)
        {
            var (v, g) = Random(r);
            var part = Math.Floor(g * 10 * r.Next(1, 9) / 10m) / 10m;
            var whole = MarkerTotal.Of(Mg, [C(v, g)]);
            var split = MarkerTotal.Of(Mg, [C(v, part), C(v, g - part)]);
            Assert.Equal(whole.MeasuredAmount, split.MeasuredAmount);
            Assert.Equal(whole.EstimatedAmount, split.EstimatedAmount);
            Assert.Equal(whole.ImputedAmount, split.ImputedAmount);
            Assert.Equal(whole.TotalGrams, split.TotalGrams);
        }
    }

    [Fact]
    public void Order_does_not_affect_any_total()
    {
        var r = new Random(7);
        var list = Enumerable.Range(0, 60).Select(_ => { var (v, g) = Random(r); return C(v, g); }).ToList();
        var a = MarkerTotal.Of(Mg, list);
        var b = MarkerTotal.Of(Mg, list.AsEnumerable().Reverse());
        var c = MarkerTotal.Of(Mg, list.OrderBy(_ => r.Next()));
        foreach (var t in new[] { b, c })
        {
            Assert.Equal(a.MeasuredAmount, t.MeasuredAmount);
            Assert.Equal(a.EstimatedAmount, t.EstimatedAmount);
            Assert.Equal(a.ImputedAmount, t.ImputedAmount);
            Assert.Equal(a.BelowDetectionMax, t.BelowDetectionMax);
            Assert.Equal(a.Coverage, t.Coverage);
        }
    }

    [Fact]
    public void Equivalent_units_give_equivalent_results()
    {
        var r = new Random(42);
        for (var i = 0; i < 300; i++)
        {
            var amountMg = r.Next(1, 100_000) / 1000m;
            var grams = r.Next(1, 5000) / 10m;
            var inMg = MarkerTotal.Of(G, [C(MarkerValue.Measured(amountMg, Mg, Src), grams)]).MeasuredAmount;
            var inUg = MarkerTotal.Of(G, [C(MarkerValue.Measured(amountMg * 1000m, Ug, Src), grams)]).MeasuredAmount;
            var inG = MarkerTotal.Of(G, [C(MarkerValue.Measured(amountMg / 1000m, G, Src), grams)]).MeasuredAmount;
            Assert.Equal(inMg, inUg);
            Assert.Equal(inMg, inG);
        }
    }

    [Fact]
    public void Adding_a_known_positive_contribution_never_reduces_the_lower_bound()
    {
        var r = new Random(5);
        var t = new MarkerTotal(Mg);
        var before = t.LowerBound;
        for (var i = 0; i < 300; i++)
        {
            var (v, g) = Random(r);
            t.Add(C(v, g));
            Assert.True(t.LowerBound >= before);
            before = t.LowerBound;
        }
    }

    [Fact]
    public void Unknown_values_never_become_measured_zero()
    {
        var r = new Random(11);
        for (var i = 0; i < 200; i++)
        {
            var known = Enumerable.Range(0, r.Next(0, 6)).Select(_ => { var (v, g) = Random(r); return C(v, g); }).ToList();
            var without = MarkerTotal.Of(Mg, known);
            var withUnknown = MarkerTotal.Of(Mg, known.Append(C(MarkerValue.Unknown, r.Next(1, 4000) / 10m)));
            Assert.Equal(without.MeasuredAmount, withUnknown.MeasuredAmount);       // no amount invented
            Assert.Equal(without.LowerBound, withUnknown.LowerBound);
            Assert.True(withUnknown.IsPartial);
            Assert.True(withUnknown.Coverage < (without.Coverage ?? 1m) || without.Coverage is null || without.Coverage == 0m);
            Assert.True(withUnknown.UnknownShare > 0m);
        }
    }

    // ---- completeness and values of unstated method (PR #107 review, findings 1 and 2) ----------------------------

    [Fact]
    public void A_value_without_a_stated_method_is_kept_for_audit_but_never_counted()
    {
        var t = MarkerTotal.Of(Mg, [C(MarkerValue.Unspecified(21m, Mg, Sr), 100)]);   // 21 × 100 / 100 = 21 mg, method unknown
        Assert.Equal(21m, t.UnspecifiedAmount);
        Assert.Equal(0m, t.LowerBound);
        Assert.Equal(0m, t.Coverage);
        Assert.Equal(1m, t.LowConfidenceShare);
        Assert.Equal(MarkerCompleteness.Unknown, t.Completeness);
        Assert.Contains(t.Warnings, w => w.Code == "unspecified");
    }

    [Fact]
    public void Completeness_is_decided_from_exact_grams()
    {
        Assert.Equal(MarkerCompleteness.Empty, new MarkerTotal(Mg).Completeness);
        Assert.Equal(MarkerCompleteness.Unknown, MarkerTotal.Of(Mg, [C(MarkerValue.AssumedZero(G, Sr), 100)]).Completeness);
        Assert.Equal(MarkerCompleteness.Unknown, MarkerTotal.Of(Mg, [C(MarkerValue.Imputed(0m, G, Sr), 100)]).Completeness);
        Assert.Equal(MarkerCompleteness.Unknown, MarkerTotal.Of(Mg, [C(MarkerValue.Unknown, 100)]).Completeness);
        Assert.Equal(MarkerCompleteness.Complete, MarkerTotal.Of(Mg, [C(MarkerValue.MeasuredZero(G, Sr), 100)]).Completeness);
        // 3,000 g known plus 0.1 g unknown: a share of 0.0000333…, which rounds to full coverage at 4 places. Still partial.
        var t = MarkerTotal.Of(Mg, [C(MarkerValue.Measured(1m, G, Sr), 3000), C(MarkerValue.Unknown, 0.1m)]);
        Assert.Equal(MarkerCompleteness.Partial, t.Completeness);
        Assert.Equal(3000m, t.ReliableGrams);
    }
}
