namespace NutriPlan.Domain.Intelligence;

/// <summary>
/// What a reference record says about a marker in a food. Missing data is never zero: only <see cref="MeasuredZero"/> is
/// a measurement of zero, and <see cref="AssumedZero"/> / <see cref="Imputed"/> are lower-confidence values reported separately.
/// </summary>
public enum ValueState
{
    /// <summary>No record for this food and marker. The amount is unknown.</summary>
    Unknown = 0,
    /// <summary>A measured amount above zero.</summary>
    Measured,
    /// <summary>Measured and found to be zero.</summary>
    MeasuredZero,
    /// <summary>Measured below the method's detection limit (the limit, when known, is an upper bound).</summary>
    BelowDetection,
    /// <summary>Calculated or estimated by a stated method, not measured on this food.</summary>
    Estimated,
    /// <summary>Zero assumed by the data provider ("not naturally occurring"); not a measurement.</summary>
    AssumedZero,
    /// <summary>Copied or adjusted from a similar food; not measured on this food.</summary>
    Imputed,
    /// <summary>
    /// The source gives an amount but not how it was obtained. Kept for audit; never counted as measured, estimated or covered.
    /// </summary>
    Unspecified,
}

public enum CompositionUnit { Gram, Milligram, Microgram }

public static class CompositionUnits
{
    /// <summary>How many of this unit make one gram. Exact (decimal) so conversions never drift.</summary>
    public static decimal PerGram(CompositionUnit unit) => unit switch
    {
        CompositionUnit.Gram => 1m,
        CompositionUnit.Milligram => 1_000m,
        CompositionUnit.Microgram => 1_000_000m,
        _ => throw new ArgumentOutOfRangeException(nameof(unit)),
    };

    public static decimal Convert(decimal amount, CompositionUnit from, CompositionUnit to) => amount * PerGram(to) / PerGram(from);
}

/// <summary>Where a value came from. Kept with every value and every result.</summary>
public sealed record Provenance(string Source, string? RecordId, string DatasetVersion, string? Method = null);

/// <summary>
/// One marker value for one food, per 100 g of the food as described by the record. <see cref="Amount"/> is in
/// <see cref="Unit"/>. Construction is validated, so an impossible record (an Unknown with an amount, a negative amount) can't exist.
/// </summary>
public sealed record MarkerValue
{
    public ValueState State { get; }
    public decimal? Amount { get; }
    public CompositionUnit Unit { get; }
    public Provenance? Provenance { get; }

    /// <summary>For <see cref="ValueState.BelowDetection"/>: the detection limit per 100 g in <see cref="Unit"/>, when the source gives it.</summary>
    public decimal? DetectionLimit { get; }

    private MarkerValue(ValueState state, decimal? amount, CompositionUnit unit, Provenance? provenance, decimal? limit)
    {
        State = state; Amount = amount; Unit = unit; Provenance = provenance; DetectionLimit = limit;
    }

    /// <summary>No record: unknown, never zero.</summary>
    public static MarkerValue Unknown { get; } = new(ValueState.Unknown, null, CompositionUnit.Gram, null, null);

    public static MarkerValue Measured(decimal per100g, CompositionUnit unit, Provenance provenance)
        => Make(ValueState.Measured, per100g, unit, provenance, positive: true);

    public static MarkerValue MeasuredZero(CompositionUnit unit, Provenance provenance)
        => Make(ValueState.MeasuredZero, 0m, unit, provenance);

    public static MarkerValue Estimated(decimal per100g, CompositionUnit unit, Provenance provenance)
    {
        if (string.IsNullOrWhiteSpace(provenance?.Method)) throw new ArgumentException("An estimate must state its method.", nameof(provenance));
        return Make(ValueState.Estimated, per100g, unit, provenance);
    }

    public static MarkerValue AssumedZero(CompositionUnit unit, Provenance provenance)
        => Make(ValueState.AssumedZero, 0m, unit, provenance);

    public static MarkerValue Imputed(decimal per100g, CompositionUnit unit, Provenance provenance)
        => Make(ValueState.Imputed, per100g, unit, provenance);

    /// <summary>An amount whose method the source doesn't state (e.g. a USDA row with no derivation code).</summary>
    public static MarkerValue Unspecified(decimal per100g, CompositionUnit unit, Provenance provenance)
        => Make(ValueState.Unspecified, per100g, unit, provenance);

    public static MarkerValue BelowDetection(CompositionUnit unit, Provenance provenance, decimal? limitPer100g = null)
    {
        if (limitPer100g is { } l && l <= 0) throw new ArgumentOutOfRangeException(nameof(limitPer100g), "A detection limit must be above zero.");
        return new(ValueState.BelowDetection, null, unit, Require(provenance), limitPer100g);
    }

    private static MarkerValue Make(ValueState state, decimal amount, CompositionUnit unit, Provenance provenance, bool positive = false)
    {
        if (amount < 0) throw new ArgumentOutOfRangeException(nameof(amount), "An amount cannot be negative.");
        if (positive && amount == 0) throw new ArgumentOutOfRangeException(nameof(amount), "A measured value must be above zero; use MeasuredZero.");
        return new(state, amount, unit, Require(provenance), null);
    }

    private static Provenance Require(Provenance? p) =>
        p is { Source.Length: > 0, DatasetVersion.Length: > 0 } ? p : throw new ArgumentException("A value needs its source and dataset version.", nameof(p));
}
