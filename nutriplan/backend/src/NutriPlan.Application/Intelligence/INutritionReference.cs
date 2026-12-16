using NutriPlan.Domain.Intelligence;

namespace NutriPlan.Application.Intelligence;

/// <summary>What the draft mapping decided for one USDA single food (docs/nutritional-intelligence/COUNTING_RULES.md).</summary>
public enum PlantDecision
{
    /// <summary>Counts as the plant type given.</summary>
    Count,
    /// <summary>Classified as no plant type (juice, oil, refined grain, sugar…).</summary>
    NotCounted,
    /// <summary>Several plants in one food with no ingredient list: unclassified.</summary>
    Mixed,
    /// <summary>A fungus or alga, counted apart from plants (rule 2.6).</summary>
    FungusAlgae,
    /// <summary>The generator could not decide: unclassified until reviewed.</summary>
    Review,
}

/// <summary>One row of the plant mapping. <see cref="Plant"/> is set for Count and FungusAlgae.</summary>
public sealed record ReferenceFood(string FdcId, string Dataset, string Description, string UsdaCategory,
    PlantDecision Decision, PlantType? Plant, string Confidence, string Rule);

/// <summary>
/// An ingredient of a USDA survey (FNDDS) dish, from USDA's own ingredient list: an SR Legacy or Foundation food
/// (<see cref="FdcId"/>), another survey food counted through its own list (<see cref="SurveyFdcId"/>), or neither
/// (a nutrient added as an ingredient, or a food that couldn't be linked: unclassified).
/// </summary>
public sealed record DishIngredient(string? FdcId, string? SurveyFdcId, decimal Grams, string UsdaCategory, string Description);

/// <summary>Which data and rules the reference was built from, and its review status.</summary>
public sealed record ReferenceInfo(string RulesVersion, string Status, IReadOnlyDictionary<string, string> Datasets);

/// <summary>
/// The built-in nutritional intelligence reference: a plant mapping of USDA single foods, survey dish ingredient lists and
/// marker values with their USDA derivation states. Read-only and deterministic; built offline by
/// scripts/nutritional-intelligence/build_reference.py, never by a language model.
/// </summary>
public interface INutritionReference
{
    ReferenceInfo Info { get; }
    /// <summary>The mapping row for a USDA Foundation or SR Legacy food, or null when the food isn't in a plant category.</summary>
    ReferenceFood? Food(string fdcId);
    /// <summary>USDA's ingredient list for a survey dish (empty when it has none).</summary>
    IReadOnlyList<DishIngredient> DishIngredients(string dishFdcId);
    /// <summary>A marker value per 100 g ("epa", "dha", "ala"…); <see cref="MarkerValue.Unknown"/> when there's no row.</summary>
    MarkerValue Marker(string fdcId, string marker);
}
