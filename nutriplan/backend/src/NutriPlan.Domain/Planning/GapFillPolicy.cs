namespace NutriPlan.Domain.Planning;

/// <summary>
/// Every threshold the gap recommender uses, in one place (bound from the "GapFill" configuration section, so any of
/// them can be tuned without a code change). Defaults are conservative: it is better to say "nothing fits" than to
/// suggest a token amount of food.
/// </summary>
public sealed class GapFillPolicy
{
    // ── Calories: what kind of suggestion the day has room for ────────────────────────────────────────
    /// <summary>Calories left below this (but not over) = on target: nothing is added, only swaps are offered.</summary>
    public double MinSnackKcal { get; set; } = 80;
    public double MaxSnackKcal { get; set; } = 300;
    /// <summary>At least this much room to suggest a meal; between the snack and meal minimums only snacks fit.</summary>
    public double MinMealKcal { get; set; } = 250;
    /// <summary>
    /// A main food (meat, fish, poultry) is offered alone, labelled Protein, when no meal fits and protein supplies at least
    /// this share of its calories (chicken breast ~75 %, 80/20 ground beef ~38 %): a small protein gap, filled cleanly.
    /// </summary>
    public double LeanProteinKcalShare { get; set; } = 0.4;
    public double MaxMealKcal { get; set; } = 900;
    public double MinSideKcal { get; set; } = 40;
    public double MaxSideKcal { get; set; } = 300;
    /// <summary>Over by more than this share of the daily calorie target = "over": nothing is added.</summary>
    public double OverTolerancePct { get; set; } = 0.03;
    /// <summary>A suggestion may exceed the calories left by at most this share (rounding room, not a licence to overshoot).</summary>
    public double CalorieSlackPct { get; set; } = 0.05;

    // ── Portions ────────────────────────────────────────────────────────────────────────────────────
    /// <summary>Amounts are multiples of a real portion; never below this fraction of one.</summary>
    public double MinPortionFraction { get; set; } = 0.5;
    public double MaxPortionMultiple { get; set; } = 2;
    /// <summary>
    /// A saved recipe is suggested as at most this many servings (owner decision 2026-12-09): fill the gaps a step at a time,
    /// and once it is added the gaps are recalculated, so "2 servings" is never needed to close a gap in one go.
    /// </summary>
    public double MaxRecipeServings { get; set; } = 1;
    /// <summary>A food portion lighter than this isn't a serving (a teaspoon of something), so the food can't be suggested.</summary>
    public double MinPortionGrams { get; set; } = 15;
    public double MaxPortionGrams { get; set; } = 400;
    /// <summary>
    /// Foods people weigh (meat, fish, poultry, cheese) may also be suggested on their own by weight, in steps of this many
    /// grams (1 oz), up to <see cref="MaxWeighedSteps"/>. Nutrition still comes from the food per gram: only the amount is a
    /// round weight instead of a household portion (owner decision 2026-12-07).
    /// </summary>
    public double WeighedStepGrams { get; set; } = 28.35;
    public int MaxWeighedSteps { get; set; } = 6;

    // ── Needs ───────────────────────────────────────────────────────────────────────────────────────
    /// <summary>A goal counts as a gap only when at least this share of its daily target is still missing.</summary>
    public double OpenNeedShare { get; set; } = 0.10;
    /// <summary>In a combination every item must supply at least this many calories (so a few leaves of spinach can't ride along).</summary>
    public double MinItemKcal { get; set; } = 25;
    /// <summary>A food or recipe counts as "eaten often" after being logged this many times in the last 90 days.</summary>
    public int FrequentMinCount { get; set; } = 3;
    /// <summary>Every item must cover at least this share of an open need (capped at what's still needed) to be worth suggesting.</summary>
    public double MinContributionShare { get; set; } = 0.10;
    /// <summary>A nutrient is judged only if it is known for at least this share of the calories logged today.</summary>
    public double MinDataCoverage { get; set; } = 0.8;
    /// <summary>A limit with this share of it (or less) left is "near": candidates with unknown values for it are skipped.</summary>
    public double NearLimitShare { get; set; } = 0.15;
    /// <summary>When a limit is already exceeded, a suggestion may add at most this share of the limit (essentially nothing).</summary>
    public double ExceededLimitTolerancePct { get; set; } = 0.02;

    // ── Ranking ─────────────────────────────────────────────────────────────────────────────────────
    public double ProteinWeight { get; set; } = 1.0;
    public double FiberWeight { get; set; } = 0.8;
    public double MicronutrientWeight { get; set; } = 0.5;
    /// <summary>Carbs and fat are shown but not chased by default (0): the gaps worth filling are protein, fiber and micronutrients.</summary>
    public double MacroWeight { get; set; } = 0;
    /// <summary>With "Hit all three" (<see cref="MacroStrategy.AllMacros"/>), carbs and fat are goals of this weight (after protein and fiber).</summary>
    public double AllMacrosWeight { get; set; } = 0.6;
    /// <summary>
    /// When carbs or fat are goals, an idea that adds more of one than is still needed loses this weight × the calories of the
    /// excess ÷ the calories left. Ranking only: it never hides an idea.
    /// </summary>
    public double MacroOvershootWeight { get; set; } = 0.5;
    /// <summary>The score is the coverage of the few most important open needs, so many small gaps don't dilute it.</summary>
    public int ScoreNeedsConsidered { get; set; } = 3;
    /// <summary>A suggestion must cover at least this much of those needs (0–1+) to be shown at all.</summary>
    public double MinSuggestionScore { get; set; } = 0.25;
    public double CalorieFitWeight { get; set; } = 0.15;
    /// <summary>
    /// Protein pacing (#87): when protein is still a gap, a suggestion that uses a bigger share of the calories left than of the
    /// protein still needed leaves too little room to reach protein later. The ranking loses this weight × (calorie share −
    /// protein share) × protein's priority. Ranking only: it never hides a suggestion.
    /// </summary>
    public double ProteinPacingWeight { get; set; } = 0.6;
    /// <summary>The pacing shortfall above which the card says so (as a caution).</summary>
    public double ProteinPacingNoteShare { get; set; } = 0.4;
    public double FavoriteBonus { get; set; } = 0.10;
    public double PantryBonus { get; set; } = 0.08;
    public double FrequentBonus { get; set; } = 0.06;
    public double SlotBonus { get; set; } = 0.04;
    public double CoEatenBonus { get; set; } = 0.08;
    public double ComplexityPenalty { get; set; } = 0.05;
    /// <summary>Pairs eaten together this many times in your diary count as a familiar combination.</summary>
    public int CoEatenMinCount { get; set; } = 2;
    public int MaxSuggestions { get; set; } = 3;
    /// <summary>How many top candidates per role are combined (bounds the search).</summary>
    public int CombinationPoolSize { get; set; } = 10;
    /// <summary>With fewer candidates than this, a short list of everyday staples is added so a new user still gets ideas.</summary>
    /// <remarks>Unlimited by default: the staples are always in the pool (ranked below what you know), so Best match, Meal and
    /// Quick snack offer more than your saved recipes. Set a number to add them only while your own choices are few.</remarks>
    public int StarterThreshold { get; set; } = int.MaxValue;

    // ── Explanations ────────────────────────────────────────────────────────────────────────────────
    /// <summary>A "helps close your X gap" reason needs the suggestion to cover at least this share of what's missing.</summary>
    public double ReasonMinShare { get; set; } = 0.15;
    /// <summary>"A useful source of X" needs at least this share of the daily target.</summary>
    public double UsefulSourceShare { get; set; } = 0.15;

    // ── Swaps and next-day ideas (over / at target) ─────────────────────────────────────────────────
    public double SwapMinSourceKcal { get; set; } = 150;
    public double SwapMinSavingsKcal { get; set; } = 100;
    /// <summary>A swap keeps at least this share of the original's calories (so it stays a real replacement, not just removal).</summary>
    public double SwapMinKeepShare { get; set; } = 0.4;
    public int MaxSwaps { get; set; } = 3;
    public double TipMinDailyShare { get; set; } = 0.15;
    public int MaxTipNutrients { get; set; } = 2;
    public int TipsPerNutrient { get; set; } = 3;
}
