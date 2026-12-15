namespace NutriPlan.Domain.Intelligence;

/// <summary>What one food portion contributes to a marker. Amounts are exact decimals in <see cref="Unit"/>.</summary>
public sealed record Contribution(ValueState State, decimal? Amount, CompositionUnit Unit, decimal Grams, decimal? UpperBound, Provenance? Provenance);

/// <summary>A structured reason a total is partial or less certain. The UI turns these into words; the numbers are not repeated.</summary>
public sealed record MarkerWarning(string Code, string Message, decimal Grams);

/// <summary>
/// How much of a total rests on values we can stand behind (measured, below detection, or calculated by a stated method).
/// Assumed zeros, copied values, values of unstated method and missing values are not reliable.
/// </summary>
public enum MarkerCompleteness
{
    /// <summary>Nothing weighed was added.</summary>
    Empty,
    /// <summary>Food was added, but none of it has a reliable value: the amount is not known.</summary>
    Unknown,
    /// <summary>Some of the food has a reliable value: the total is a lower bound.</summary>
    Partial,
    /// <summary>All of the food has a reliable value.</summary>
    Complete,
}

public static class MarkerCalculator
{
    /// <summary>
    /// <c>amount = concentration_per_100g × edible_grams / 100</c>. Unknown and below-detection values yield no amount
    /// (below detection yields an upper bound when the limit is known). Grams must be edible grams, finite and not negative.
    /// </summary>
    public static Contribution Contribute(MarkerValue value, decimal edibleGrams)
    {
        if (edibleGrams < 0) throw new ArgumentOutOfRangeException(nameof(edibleGrams), "Grams cannot be negative.");
        decimal? amount = value.Amount is { } a ? a * edibleGrams / 100m : null;
        decimal? upper = value.State == ValueState.BelowDetection && value.DetectionLimit is { } l ? l * edibleGrams / 100m : null;
        return new Contribution(value.State, amount, value.Unit, edibleGrams, upper, value.Provenance);
    }
}

/// <summary>
/// A marker total over any number of contributions, in one chosen unit. It never collapses missing data into a single
/// number: it reports what is confirmed, what is only estimated or copied, and how much of the food mass had no value.
/// </summary>
public sealed class MarkerTotal
{
    private readonly Dictionary<ValueState, decimal> _grams = [];
    private readonly HashSet<Provenance> _sources = [];
    private decimal _measured, _estimated, _imputed, _unspecified, _belowDetectionMax;
    private bool _belowDetectionMaxKnown = true;

    public MarkerTotal(CompositionUnit unit) => Unit = unit;

    public CompositionUnit Unit { get; }

    public void Add(Contribution c)
    {
        _grams[c.State] = _grams.GetValueOrDefault(c.State) + c.Grams;
        if (c.Provenance is not null) _sources.Add(c.Provenance);
        decimal Converted(decimal v) => CompositionUnits.Convert(v, c.Unit, Unit);
        switch (c.State)
        {
            case ValueState.Measured or ValueState.MeasuredZero: _measured += Converted(c.Amount ?? 0m); break;
            case ValueState.Estimated: _estimated += Converted(c.Amount ?? 0m); break;
            case ValueState.Imputed: _imputed += Converted(c.Amount ?? 0m); break;
            case ValueState.Unspecified: _unspecified += Converted(c.Amount ?? 0m); break;
            case ValueState.BelowDetection:
                if (c.UpperBound is { } u) _belowDetectionMax += Converted(u); else _belowDetectionMaxKnown = false;
                break;
        }
    }

    public static MarkerTotal Of(CompositionUnit unit, IEnumerable<Contribution> contributions)
    {
        var t = new MarkerTotal(unit);
        foreach (var c in contributions) t.Add(c);
        return t;
    }

    private decimal Grams(params ValueState[] states) => states.Sum(s => _grams.GetValueOrDefault(s));

    public decimal TotalGrams => _grams.Values.Sum();

    /// <summary>Sum of measured amounts (including measured zeros). A floor: never includes estimates, copied or assumed values.</summary>
    public decimal MeasuredAmount => _measured;

    /// <summary>Sum of estimated amounts (calculated by a stated method, not measured).</summary>
    public decimal EstimatedAmount => _estimated;

    /// <summary>Sum of amounts copied from a similar food. Lower confidence; shown separately.</summary>
    public decimal ImputedAmount => _imputed;

    /// <summary>"At least" figure: measured plus estimated.</summary>
    public decimal LowerBound => _measured + _estimated;

    /// <summary>Largest the total could be from below-detection values (null when any such value had no stated limit).</summary>
    public decimal? BelowDetectionMax => Grams(ValueState.BelowDetection) == 0 ? 0m : _belowDetectionMaxKnown ? _belowDetectionMax : null;

    /// <summary>Share of the mass with a measured, estimated or below-detection value. Null when nothing was added.</summary>
    public decimal? Coverage => TotalGrams == 0 ? null
        : Grams(ValueState.Measured, ValueState.MeasuredZero, ValueState.Estimated, ValueState.BelowDetection) / TotalGrams;

    /// <summary>Share of the mass with only an assumed zero, a copied value or a value of unstated method.</summary>
    public decimal? LowConfidenceShare => TotalGrams == 0 ? null : Grams(ValueState.AssumedZero, ValueState.Imputed, ValueState.Unspecified) / TotalGrams;

    /// <summary>Amount from values whose method the source didn't state. Kept apart, never in <see cref="LowerBound"/>.</summary>
    public decimal UnspecifiedAmount => _unspecified;

    /// <summary>Grams with a reliable value (measured, measured zero, estimated by a stated method, below detection).</summary>
    public decimal ReliableGrams => Grams(ValueState.Measured, ValueState.MeasuredZero, ValueState.Estimated, ValueState.BelowDetection);

    /// <summary>Decided from exact (unrounded) grams, so rounding can never turn a gap into a complete total.</summary>
    public MarkerCompleteness Completeness => TotalGrams == 0 ? MarkerCompleteness.Empty
        : ReliableGrams == 0 ? MarkerCompleteness.Unknown
        : ReliableGrams == TotalGrams ? MarkerCompleteness.Complete
        : MarkerCompleteness.Partial;

    /// <summary>Share of the mass with no record at all.</summary>
    public decimal? UnknownShare => TotalGrams == 0 ? null : Grams(ValueState.Unknown) / TotalGrams;

    /// <summary>True unless every gram has a measured, estimated or below-detection value.</summary>
    public bool IsPartial => TotalGrams == 0 || Coverage != 1m;

    public IReadOnlyCollection<Provenance> Sources => _sources;

    public IReadOnlyList<MarkerWarning> Warnings
    {
        get
        {
            var list = new List<MarkerWarning>();
            if (Grams(ValueState.Unknown) > 0) list.Add(new("unknown", "Some foods have no value for this marker, so the total is a minimum.", Grams(ValueState.Unknown)));
            if (Grams(ValueState.AssumedZero) > 0) list.Add(new("assumed-zero", "Some foods carry an assumed zero, which is not a measurement.", Grams(ValueState.AssumedZero)));
            if (Grams(ValueState.Imputed) > 0) list.Add(new("imputed", "Some values were copied from a similar food.", Grams(ValueState.Imputed)));
            if (Grams(ValueState.Unspecified) > 0) list.Add(new("unspecified", "Some values don't say how they were obtained, so they are not counted.", Grams(ValueState.Unspecified)));
            if (Grams(ValueState.Estimated) > 0) list.Add(new("estimated", "Some values are estimates, not measurements.", Grams(ValueState.Estimated)));
            if (Grams(ValueState.BelowDetection) > 0) list.Add(new("below-detection", "Some values were below the detection limit.", Grams(ValueState.BelowDetection)));
            return list;
        }
    }
}
