using System.Globalization;
using System.Text.RegularExpressions;
using NutriPlan.Domain.Nutrients;

namespace NutriPlan.Domain.Parsing;

/// <summary>One value read from a label, per serving, with the line it came from and any reason to check it.</summary>
public sealed record LabelValue(int NutrientId, double Amount, string Unit, double? PercentDailyValue, string Line, string? Check = null);

/// <summary>
/// What a Nutrition Facts label says, read from recognised text. Nothing here is guessed: a value that wasn't read is
/// missing, and anything that doesn't add up is flagged for you to check before saving.
/// </summary>
public sealed record LabelReading(
    string? ServingText,
    double? ServingGrams,
    double? ServingMl,
    double? ServingsPerContainer,
    IReadOnlyList<LabelValue> Values,
    IReadOnlyList<string> Warnings)
{
    public LabelValue? Get(int id) => Values.FirstOrDefault(v => v.NutrientId == id);
}

/// <summary>
/// Reads the text of a US Nutrition Facts label (as recognised from a photo) into per-serving values. Tolerates common
/// recognition slips ("Og" for 0 g, "l" for 1, a missing space), takes the first (per-serving) column of a dual-column
/// label, and checks the result: calories against protein/carbs/fat, each %DV against its amount, and relations that can't be
/// true (saturated fat above total fat, sugars above carbs).
/// </summary>
public static partial class NutritionLabelParser
{
    private sealed record Row(int Id, string Pattern, string Unit, double? DailyValue);

    // FDA daily values (2020 label rule) for the %DV check.
    private static readonly Row[] Rows =
    [
        new(NutrientIds.Fat, @"total\s*fat", "g", 78),
        new(NutrientIds.SaturatedFat, @"sat(urated)?\.?\s*fat", "g", 20),
        new(NutrientIds.TransFat, @"trans\s*fat", "g", null),
        new(NutrientIds.Cholesterol, @"cholest(erol)?", "mg", 300),
        new(NutrientIds.Sodium, @"sodium", "mg", 2300),
        new(NutrientIds.Carbohydrate, @"total\s*carb(ohydrate|s|\.)?", "g", 275),
        new(NutrientIds.Fiber, @"(dietary\s*)?fib(er|re)", "g", 28),
        new(NutrientIds.SugarsAdded, @"(incl(udes|\.)?\s*)?(?<amt>[\dOolI.,]+\s*m?g\s*)?added\s*sugars?", "g", 50),
        new(NutrientIds.SugarsTotal, @"(total\s*)?sugars?", "g", null),
        new(NutrientIds.Protein, @"protein", "g", 50),
        new(NutrientIds.VitaminD, @"vit(amin)?\.?\s*d", "µg", 20),
        new(NutrientIds.Calcium, @"calcium", "mg", 1300),
        new(NutrientIds.Iron, @"iron", "mg", 18),
        new(NutrientIds.Potassium, @"potas(sium)?", "mg", 4700),
    ];

    public static LabelReading Parse(string text)
    {
        var warnings = new List<string>();
        var read = (text ?? "").Replace('\r', '\n').Split('\n')
            .Select(raw => (Raw: Regex.Replace(raw, @"[\t ]+", " ").Trim(), Line: Clean(raw))).Where(l => l.Line.Length > 0).ToList();
        var lines = read.Select(l => l.Line).ToList();
        var whole = string.Join('\n', lines);

        if (Per100().IsMatch(whole) && !ServingLine().IsMatch(whole))
            warnings.Add("This looks like a per-100 g label, not a US per-serving one. Check the serving size.");
        if (DualColumn().IsMatch(whole))
            warnings.Add("This label has two columns (per serving and per package). The per-serving column was read; check it.");

        // Serving size: "Serving size 2/3 cup (55g)", "Serv. Size 1 bar (40 g)".
        string? servingText = null; double? grams = null, ml = null;
        var servingAt = lines.FindIndex(l => ServingLine().IsMatch(l));
        if (servingAt >= 0) servingText = ServingLine().Match(lines[servingAt]).Groups["text"].Value;
        else
        {
            // A tilted photo can put "1 Can (355mL)" on the line just above or below a bare "Serving size". Only a
            // neighbouring line with an amount in brackets, and nothing else that looks like a label row, is taken.
            var bare = lines.FindIndex(l => BareServingLine().IsMatch(l));
            if (bare >= 0)
            {
                servingAt = new[] { bare + 1, bare - 1 }
                    .Where(i => i >= 0 && i < lines.Count)
                    .FirstOrDefault(i => WeightInParens().IsMatch(lines[i]) && !CaloriesLine().IsMatch(lines[i])
                        && !Rows.Any(r => Regex.IsMatch(lines[i], $@"^\s*{r.Pattern}\b", RegexOptions.IgnoreCase)), -1);
                if (servingAt >= 0) servingText = lines[servingAt];
            }
        }
        if (servingText is not null)
        {
            servingText = servingText.Trim().TrimEnd(',', ';', ':');
            // "1Can(355mL)" → "1 Can (355mL)": recognition often drops these spaces.
            servingText = Regex.Replace(servingText, @"(?<=\d)(?=[A-Za-z]{3,})(?!(mcg|kcal)\b)", " ");
            servingText = Regex.Replace(servingText, @"(?<=\w)\(", " (");
            var weight = WeightInParens().Match(servingText);
            if (weight.Success)
            {
                var amount = Number(weight.Groups["n"].Value);
                if (weight.Groups["u"].Value.Equals("ml", StringComparison.OrdinalIgnoreCase)) ml = amount; else grams = amount;
            }
        }
        // A drink labelled only in mL is saved by volume (per 100 mL), so nothing to ask for; no density is ever assumed.
        if (grams is null && ml is null) warnings.Add("No serving size in grams or mL was read. Enter it from the label.");
        // A serving line that needed recognition slips fixed may also have lost a digit ("355mL" read as "55rnl"), and
        // every value is per serving, so it's worth a look. Nothing is guessed.
        else if (servingAt >= 0 && !string.Equals(read[servingAt].Raw, read[servingAt].Line, StringComparison.OrdinalIgnoreCase))
            warnings.Add($"The serving size was hard to read (\"{read[servingAt].Raw}\"). Check it against the label.");

        double? perContainer = null;
        var containers = lines.Select(l => PerContainer().Match(l)).FirstOrDefault(m => m.Success);
        if (containers is not null) perContainer = Number(containers.Groups["n"].Value);

        var values = new List<LabelValue>();
        // Calories: "Calories 230", "Calories230", and on its own line after "Calories".
        for (var i = 0; i < lines.Count && values.All(v => v.NutrientId != NutrientIds.Energy); i++)
        {
            var m = CaloriesLine().Match(lines[i]);
            if (!m.Success) continue;
            var n = m.Groups["n"].Success && m.Groups["n"].Value.Length > 0 ? Number(m.Groups["n"].Value)
                : i + 1 < lines.Count && BareNumber().Match(lines[i + 1]) is { Success: true } next ? Number(next.Groups["n"].Value) : null;
            if (n is { } kcal) values.Add(new(NutrientIds.Energy, kcal, "kcal", null, lines[i]));
        }

        foreach (var line in lines)
        {
            if (CaloriesLine().IsMatch(line) || ServingLine().IsMatch(line)) continue;
            foreach (var row in Rows)
            {
                if (values.Any(v => v.NutrientId == row.Id)) continue;
                if (!Regex.IsMatch(line, $@"^\s*{row.Pattern}\b", RegexOptions.IgnoreCase)) continue;
                // "Total Sugars" shouldn't also be read as added sugars, and "Includes 10g Added Sugars" not as total sugars.
                if (row.Id == NutrientIds.SugarsTotal && AddedSugars().IsMatch(line)) continue;
                var (amount, unit, pct) = ReadAmount(line, row);
                if (amount is null) continue;
                values.Add(new(row.Id, amount.Value, unit, pct, line));
                break;
            }
        }

        if (values.All(v => v.NutrientId != NutrientIds.Energy)) warnings.Add("Calories weren't read. Enter them from the label.");
        return new LabelReading(servingText, grams, ml, perContainer, Check(values, warnings), warnings);
    }

    /// <summary>Amount, unit and %DV on a nutrient line: "Sodium 160mg 7%", "Total Fat 8g 10%", "Includes 10g Added Sugars 20%".</summary>
    private static (double? Amount, string Unit, double? Pct) ReadAmount(string line, Row row)
    {
        var pct = Percent().Match(line) is { Success: true } p ? Number(p.Groups["n"].Value) : null;
        var withoutPct = Percent().Replace(line, " ");
        var m = AmountWithUnit().Matches(withoutPct).FirstOrDefault();
        if (m is null) return (null, row.Unit, pct);
        var amount = Number(m.Groups["n"].Value);
        var unit = m.Groups["u"].Value.ToLowerInvariant() switch { "mcg" or "µg" or "ug" => "µg", var u => u };
        if (amount is null) return (null, row.Unit, pct);
        // Convert to the unit the app stores (mg for sodium etc.), and only between units that are the same kind.
        double? converted = (unit, row.Unit) switch
        {
            var (a, b) when a == b => amount,
            ("g", "mg") => amount * 1000,
            ("mg", "g") => amount / 1000,
            ("mg", "µg") => amount * 1000,
            ("µg", "mg") => amount / 1000,
            _ => null,
        };
        return (converted, row.Unit, pct);
    }

    /// <summary>Flags values that can't be right, so they're checked before saving. Values are never changed.</summary>
    private static IReadOnlyList<LabelValue> Check(List<LabelValue> values, List<string> warnings)
    {
        double? Get(int id) => values.FirstOrDefault(v => v.NutrientId == id)?.Amount;
        var flagged = values.ToDictionary(v => v.NutrientId, v => v);
        void Flag(int id, string why) { if (flagged.TryGetValue(id, out var v) && v.Check is null) flagged[id] = v with { Check = why }; }

        foreach (var v in values)
        {
            var row = Rows.FirstOrDefault(r => r.Id == v.NutrientId);
            if (row?.DailyValue is { } dv && v.PercentDailyValue is { } pct)
            {
                var expected = v.Amount / dv * 100;
                // Labels round both numbers, so only a clear disagreement is flagged.
                if (Math.Abs(expected - pct) > Math.Max(3, 0.25 * Math.Max(expected, pct)))
                    Flag(v.NutrientId, $"{Fmt(v.Amount)} {v.Unit} would be about {Math.Round(expected)}% DV, but {Fmt(pct)}% was read. One of them may be misread.");
            }
        }

        if (Get(NutrientIds.SaturatedFat) is { } sat && Get(NutrientIds.Fat) is { } fat && sat > fat + 0.5)
            Flag(NutrientIds.SaturatedFat, "Saturated fat can't be more than total fat.");
        if (Get(NutrientIds.TransFat) is { } trans && Get(NutrientIds.Fat) is { } fat2 && trans > fat2 + 0.5)
            Flag(NutrientIds.TransFat, "Trans fat can't be more than total fat.");
        if (Get(NutrientIds.SugarsTotal) is { } sugars && Get(NutrientIds.Carbohydrate) is { } carbs && sugars > carbs + 1)
            Flag(NutrientIds.SugarsTotal, "Sugars can't be more than total carbohydrate.");
        if (Get(NutrientIds.Fiber) is { } fiber && Get(NutrientIds.Carbohydrate) is { } carbs2 && fiber > carbs2 + 1)
            Flag(NutrientIds.Fiber, "Fiber can't be more than total carbohydrate.");
        if (Get(NutrientIds.SugarsAdded) is { } added && Get(NutrientIds.SugarsTotal) is { } total && added > total + 1)
            Flag(NutrientIds.SugarsAdded, "Added sugars can't be more than total sugars.");
        if (Get(NutrientIds.Sodium) is > 10000)
            Flag(NutrientIds.Sodium, "That's a lot of sodium for one serving; check mg vs g.");

        if (Get(NutrientIds.Energy) is { } kcal && Get(NutrientIds.Protein) is { } protein && Get(NutrientIds.Carbohydrate) is { } carbs3 && Get(NutrientIds.Fat) is { } fat3)
        {
            var fromMacros = protein * 4 + carbs3 * 4 + fat3 * 9;
            if (Math.Abs(fromMacros - kcal) > Math.Max(30, 0.2 * kcal))
            {
                Flag(NutrientIds.Energy, $"Protein, carbs and fat add up to about {Math.Round(fromMacros)} kcal, not {Fmt(kcal)}. Check the calories and macros.");
                warnings.Add("Calories don't match protein, carbs and fat. Check those numbers against the label.");
            }
        }
        return values.Select(v => flagged[v.NutrientId]).ToList();
    }

    /// <summary>Common recognition slips: letter O / o for zero next to a unit, l or I for one, comma decimals, odd spaces.</summary>
    private static string Clean(string line)
    {
        var s = Regex.Replace(line, @"[\t ]+", " ").Trim();
        s = Regex.Replace(s, @"(?<=^|\s|\d)[Oo](?=\s*(m?g|mcg|%)\b)", "0");      // "Og", "Omg", "O%", "1O%"
        s = Regex.Replace(s, @"(?<=\d)[Oo](?=\d|\s*(m?g|mcg|%)\b)", "0");          // "1O0mg"
        s = Regex.Replace(s, @"(?<=^|\s)[lI](?=\d|\s*(m?g|mcg)\b)", "1");         // "l2g", "I g"
        s = Regex.Replace(s, @"(?<=\d),(?=\d{1,2}\b)", ".");                       // "1,5 g"
        s = Regex.Replace(s, @"(?<=\d\s?)rn(?=[lLIg1|]\b|[lLI1|]\))", "m");             // "55rnl", "160rng": r+n read for m
        s = Regex.Replace(s, @"(?<=\d\s?)m[lI1|](?=\b|\))", "mL");                  // "355mI", "355m1", "355ml"
        return s;
    }

    private static double? Number(string s)
    {
        s = s.Replace(',', '.').Trim();
        var frac = Regex.Match(s, @"^(?:(?<w>\d+)\s+)?(?<n>\d+)/(?<d>\d+)$");
        if (frac.Success)
        {
            var whole = frac.Groups["w"].Success ? double.Parse(frac.Groups["w"].Value, CultureInfo.InvariantCulture) : 0;
            var d = double.Parse(frac.Groups["d"].Value, CultureInfo.InvariantCulture);
            return d == 0 ? null : whole + double.Parse(frac.Groups["n"].Value, CultureInfo.InvariantCulture) / d;
        }
        return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) ? v : null;
    }

    private static string Fmt(double v) => v.ToString(v % 1 == 0 ? "0" : "0.#", CultureInfo.InvariantCulture);

    [GeneratedRegex(@"^\s*serv(ing)?s?\.?\s*size:?\s*(?<text>.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex ServingLine();

    [GeneratedRegex(@"^\s*serv(ing)?s?\.?\s*size:?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex BareServingLine();

    [GeneratedRegex(@"\(\s*(?<n>\d+(?:[.,]\d+)?)\s*(?<u>g|ml|mL)\s*\)", RegexOptions.IgnoreCase)]
    private static partial Regex WeightInParens();

    [GeneratedRegex(@"(?:about\s+)?(?<n>\d+(?:[.,]\d+)?)\s*servings?\s*per\s*(container|package|pkg)", RegexOptions.IgnoreCase)]
    private static partial Regex PerContainer();

    [GeneratedRegex(@"^\s*calories(?!\s*from)\s*:?\s*(?<n>\d+)?\s*$|^\s*calories(?!\s*from)\s*:?\s*(?<n>\d+)\b", RegexOptions.IgnoreCase)]
    private static partial Regex CaloriesLine();

    [GeneratedRegex(@"^\s*(?<n>\d{1,4})\s*$")]
    private static partial Regex BareNumber();

    [GeneratedRegex(@"(?<n>\d+(?:\.\d+)?)\s*%")]
    private static partial Regex Percent();

    [GeneratedRegex(@"(?<n>\d+(?:\.\d+)?)\s*(?<u>mcg|µg|ug|mg|g)\b", RegexOptions.IgnoreCase)]
    private static partial Regex AmountWithUnit();

    [GeneratedRegex(@"added\s*sugars?", RegexOptions.IgnoreCase)]
    private static partial Regex AddedSugars();

    [GeneratedRegex(@"per\s*100\s*(g|ml)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Per100();

    // Both column headings on one line ("Per serving   Per container"); "8 servings per container" alone isn't a second column.
    [GeneratedRegex(@"per\s*(container|package)\b[^\n]*per\s*serving|per\s*serving[^\n]*per\s*(container|package)\b", RegexOptions.IgnoreCase)]
    private static partial Regex DualColumn();
}
