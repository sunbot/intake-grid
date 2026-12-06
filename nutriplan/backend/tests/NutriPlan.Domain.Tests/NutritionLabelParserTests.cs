using NutriPlan.Domain.Nutrients;
using NutriPlan.Domain.Parsing;

namespace NutriPlan.Domain.Tests;

/// <summary>Phase 3: reading Nutrition Facts text (as recognised from a photo). Values are never guessed; doubtful ones are flagged.</summary>
public class NutritionLabelParserTests
{
    // The FDA's sample label (2020 format), as text recognition typically returns it: one line per row.
    private const string Sample = """
        Nutrition Facts
        8 servings per container
        Serving size 2/3 cup (55g)
        Amount per serving
        Calories 230
        % Daily Value*
        Total Fat 8g 10%
        Saturated Fat 1g 5%
        Trans Fat 0g
        Cholesterol 0mg 0%
        Sodium 160mg 7%
        Total Carbohydrate 37g 13%
        Dietary Fiber 4g 14%
        Total Sugars 12g
        Includes 10g Added Sugars 20%
        Protein 3g
        Vitamin D 2mcg 10%
        Calcium 260mg 20%
        Iron 8mg 45%
        Potassium 240mg 6%
        """;

    [Fact]
    public void A_clean_label_reads_every_row_per_serving()
    {
        var r = NutritionLabelParser.Parse(Sample);
        Assert.Equal("2/3 cup (55g)", r.ServingText);
        Assert.Equal(55, r.ServingGrams);
        Assert.Equal(8, r.ServingsPerContainer);
        var expect = new Dictionary<int, double>
        {
            [NutrientIds.Energy] = 230, [NutrientIds.Fat] = 8, [NutrientIds.SaturatedFat] = 1, [NutrientIds.TransFat] = 0,
            [NutrientIds.Cholesterol] = 0, [NutrientIds.Sodium] = 160, [NutrientIds.Carbohydrate] = 37, [NutrientIds.Fiber] = 4,
            [NutrientIds.SugarsTotal] = 12, [NutrientIds.SugarsAdded] = 10, [NutrientIds.Protein] = 3, [NutrientIds.VitaminD] = 2,
            [NutrientIds.Calcium] = 260, [NutrientIds.Iron] = 8, [NutrientIds.Potassium] = 240,
        };
        foreach (var (id, amount) in expect) Assert.Equal(amount, r.Get(id)!.Amount);
        Assert.Equal(15, r.Values.Count);
        Assert.All(r.Values, v => Assert.Null(v.Check));          // a consistent label has nothing to check
        Assert.Empty(r.Warnings);
    }

    [Fact]
    public void Common_recognition_slips_are_read_correctly()
    {
        var r = NutritionLabelParser.Parse("""
            Serving Size 1 bar (40 g)
            Calories
            190
            Total Fat 7g 9%
            Trans Fat Og
            Cholesterol Omg O%
            Sodium 15Omg 7%
            Total Carbohydrate 25g 9%
            Dietary Fiber 3g 11%
            Total Sugars l2g
            Protein 1O g
            """);
        Assert.Equal(40, r.ServingGrams);
        Assert.Equal(190, r.Get(NutrientIds.Energy)!.Amount);          // calories on the next line
        Assert.Equal(0, r.Get(NutrientIds.TransFat)!.Amount);          // "Og"
        Assert.Equal(0, r.Get(NutrientIds.Cholesterol)!.Amount);       // "Omg O%"
        Assert.Equal(150, r.Get(NutrientIds.Sodium)!.Amount);          // "15Omg"
        Assert.Equal(12, r.Get(NutrientIds.SugarsTotal)!.Amount);      // "l2g"
        Assert.Equal(10, r.Get(NutrientIds.Protein)!.Amount);          // "1O g"
    }

    [Fact]
    public void A_misread_value_is_flagged_by_its_percent_daily_value_and_calories_check()
    {
        // Sodium read as 1600 mg (a stray 0) while the label says 7%; protein read as 30 g so the calories don't add up.
        var r = NutritionLabelParser.Parse(Sample.Replace("Sodium 160mg 7%", "Sodium 1600mg 7%").Replace("Protein 3g", "Protein 30g"));
        Assert.Contains("70% DV", r.Get(NutrientIds.Sodium)!.Check);
        Assert.Contains("add up to about", r.Get(NutrientIds.Energy)!.Check);
        Assert.Contains(r.Warnings, w => w.Contains("Calories don't match"));
        Assert.Equal(1600, r.Get(NutrientIds.Sodium)!.Amount);        // flagged, never "corrected"
    }

    [Fact]
    public void Values_that_cannot_be_true_are_flagged()
    {
        var r = NutritionLabelParser.Parse("""
            Serving size 1 cup (30g)
            Calories 110
            Total Fat 2g
            Saturated Fat 5g
            Total Carbohydrate 20g
            Dietary Fiber 3g
            Total Sugars 25g
            Includes 30g Added Sugars
            Protein 3g
            """);
        Assert.Contains("can't be more than total fat", r.Get(NutrientIds.SaturatedFat)!.Check);
        Assert.Contains("can't be more than total carbohydrate", r.Get(NutrientIds.SugarsTotal)!.Check);
        Assert.Contains("can't be more than total sugars", r.Get(NutrientIds.SugarsAdded)!.Check);
    }

    [Fact]
    public void Missing_serving_weight_calories_and_ml_servings_are_reported_not_guessed()
    {
        var noWeight = NutritionLabelParser.Parse("Serving size 1 cup\nTotal Fat 2g");
        Assert.Null(noWeight.ServingGrams);
        Assert.Contains(noWeight.Warnings, w => w.Contains("No serving size"));
        Assert.Contains(noWeight.Warnings, w => w.Contains("Calories weren't read"));

        var drink = NutritionLabelParser.Parse("Serving size 1 bottle (355 mL)\nCalories 140\nTotal Sugars 39g");
        Assert.Null(drink.ServingGrams);
        Assert.Equal(355, drink.ServingMl);
        Assert.Empty(drink.Warnings); // saved by volume: nothing is missing
    }

    [Fact]
    public void A_slightly_tilted_photo_with_the_serving_and_percentages_on_neighbouring_lines_still_reads()
    {
        // Exactly as recognised from an owner's upright but tilted photo (right-hand column one line high).
        var r = NutritionLabelParser.Parse("""
            REAL
            FRUIT
            SETTLES
            cONTAINS 5% JUICE
            Nutrition Facts
            1 Can (355mL)
            Serving size
            Amount per serving
            Calories 9
            % Daily Value
            0%
            Total Fat Og
            0%
            Sodium Omg
            Total Carbohydrate 2g 1%
            Total Sugars 1g
            Includes Og Added Sugars 0%
            Protein Og
            Not a sianificant sOurce of saturated
            fat, trans fat, cholesterol, dietary fiber,
            vitamin D, calcium, iron and
            potasium.
            INGREDIENTS: CARBONATED
            WATER,
            RASPBERRY PUREE, CRANBERRY
            JUICE, LEMON JUICE, RASPBERRY
            EXTRACT (FROM RASPBERRIES).
            Og SUGAR ADDED
            NON
            GMO
            Project
            """);
        Assert.Equal(355, r.ServingMl);
        Assert.Equal("1 Can (355mL)", r.ServingText);
        Assert.Empty(r.Warnings);
        double Of(int id) => r.Values.Single(v => v.NutrientId == id).Amount;
        Assert.Equal(9, Of(NutrientIds.Energy));
        Assert.Equal(2, Of(NutrientIds.Carbohydrate));
        Assert.Equal(1, Of(NutrientIds.SugarsTotal));
        Assert.Equal(0, Of(NutrientIds.SugarsAdded));
        Assert.Equal(0, Of(NutrientIds.Fat));
        Assert.Equal(0, Of(NutrientIds.Sodium));
        Assert.Equal(0, Of(NutrientIds.Protein));
        Assert.Equal(7, r.Values.Count);
    }

    [Theory]
    [InlineData("Serving size 1Can(55rnl)", 55, "1 Can (55mL)", true)]   // owner's photo: "355mL" read as "55rnl"
    [InlineData("Serving size 1 Can (355mI)", 355, "1 Can (355mL)", true)]
    [InlineData("Serving size 1 Can (355mL)", 355, "1 Can (355mL)", false)]
    [InlineData("Serving size 1 can (355 ml)", 355, "1 can (355 mL)", false)]
    public void Recognition_slips_in_the_serving_are_read_but_the_serving_is_flagged_to_check(string line, double ml, string text, bool flagged)
    {
        var r = NutritionLabelParser.Parse(line + "\nCalories 9\nTotal Carbohydrate 2g 1%");
        Assert.Equal(ml, r.ServingMl);
        Assert.Equal(text, r.ServingText);
        Assert.Equal(flagged, r.Warnings.Any(w => w.Contains("hard to read")));
        Assert.DoesNotContain(r.Warnings, w => w.Contains("No serving size"));
    }

    [Fact]
    public void Sodium_read_as_rng_is_milligrams()
    {
        var r = NutritionLabelParser.Parse("Serving size 1 bar (40g)\nCalories 190\nSodium 160rng 7%");
        Assert.Equal(160, r.Values.Single(v => v.NutrientId == NutrientIds.Sodium).Amount);
    }

    [Fact]
    public void A_bare_serving_size_line_doesnt_borrow_a_nutrient_row()
    {
        var r = NutritionLabelParser.Parse("Serving size\nTotal Fat 8g (10%)\nCalories 100");
        Assert.Null(r.ServingText);
        Assert.Contains(r.Warnings, w => w.Contains("No serving size"));
    }

    [Fact]
    public void A_sparkling_juice_can_photographed_on_a_phone_reads_completely()
    {
        // Rows as rebuilt from an owner's photo of a can label (recognition read the zeros as letter O).
        var r = NutritionLabelParser.Parse("""
            Nutrition Facts
            Serving size 1 Can (355mL)
            Amount per serving
            Calories 9
            % Daily Value
            Total Fat Og 0%
            Sodium Omg 0%
            Total Carbohydrate 2g 1%
            Total Sugars 1g
            Includes Og Added Sugars 0%
            Protein Og
            Not a significant source of saturated
            fat, trans fat, cholesterol, dietary fiber,
            vitamin D, calcium, iron and potassium.
            """);
        Assert.Equal("1 Can (355mL)", r.ServingText);
        Assert.Equal(355, r.ServingMl);
        Assert.Null(r.ServingGrams);
        Assert.Empty(r.Warnings);
        double Of(int id) => r.Values.Single(v => v.NutrientId == id).Amount;
        Assert.Equal(9, Of(NutrientIds.Energy));
        Assert.Equal(0, Of(NutrientIds.Fat));
        Assert.Equal(0, Of(NutrientIds.Sodium));
        Assert.Equal(2, Of(NutrientIds.Carbohydrate));
        Assert.Equal(1, Of(NutrientIds.SugarsTotal));
        Assert.Equal(0, Of(NutrientIds.SugarsAdded));
        Assert.Equal(0, Of(NutrientIds.Protein));
        Assert.Equal(7, r.Values.Count); // "Not a significant source of …" lists nutrients but gives no amounts: none invented
        Assert.All(r.Values, v => Assert.Null(v.Check));
    }

    [Fact]
    public void Units_are_converted_only_between_the_same_kind()
    {
        var r = NutritionLabelParser.Parse("Serving size 1 tsp (5g)\nCalories 0\nSodium 0.39g 17%\nVitamin D 0.002mg");
        Assert.Equal(390, r.Get(NutrientIds.Sodium)!.Amount);
        Assert.Equal(2, r.Get(NutrientIds.VitaminD)!.Amount);
    }

    [Fact]
    public void A_dual_column_label_reads_the_per_serving_column_and_says_so()
    {
        var r = NutritionLabelParser.Parse("""
            2 servings per container
            Serving size 1 cup (240mL)
            Per serving Per container
            Calories 220 440
            Total Fat 5g 6% 10g 13%
            Protein 10g 20g
            """);
        Assert.Equal(220, r.Get(NutrientIds.Energy)!.Amount);
        Assert.Equal(5, r.Get(NutrientIds.Fat)!.Amount);
        Assert.Equal(10, r.Get(NutrientIds.Protein)!.Amount);
        Assert.Contains(r.Warnings, w => w.Contains("two columns"));
    }

    [Fact]
    public void Garbage_text_reads_nothing_and_says_what_is_missing()
    {
        var r = NutritionLabelParser.Parse("INGREDIENTS: WHOLE GRAIN OATS, SUGAR, SALT. CONTAINS: WHEAT.");
        Assert.Empty(r.Values);
        Assert.Contains(r.Warnings, w => w.Contains("Calories weren't read"));
    }
}
