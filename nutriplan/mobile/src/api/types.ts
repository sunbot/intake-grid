// Shapes returned by the NutriPlan API (mirrors the C# DTOs in NutriPlan.Application).
import type { Meal } from '@/lib/format';

export type Nutrition = {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  nutrients: Record<string, number>;
};

export type NutrientDefinition = {
  id: number;
  name: string;
  unit: string;
  group: 'Energy' | 'Macronutrient' | 'Lipid' | 'Carbohydrate' | 'Mineral' | 'Vitamin' | 'Other';
  displayOrder: number;
};

/** `origin` names the USDA record a portion was borrowed from (same USDA NDB number); absent for the food's own portions. */
export type Portion = { description: string; grams: number; origin?: string | null };
/** A measure the food can be logged in (from the server): send `unit` back with an amount; `base` is grams (ml for a drink) in one. */
export type Measure = { unit: string; label: string; plural: string; base: number; kind: 'Count' | 'Volume' | 'Mass'; source?: string | null; countable: boolean; origin?: string | null };

export type Food = {
  id: string;
  name: string;
  brand?: string | null;
  source: string;
  quality: 'Verified' | 'Standard' | 'Unverified' | 'Flagged';
  qualityNote?: string | null;
  barcode?: string | null;
  /** Your own foods: "photo" or "text" when the values were read from a label, "restaurant" for a restaurant item; older servers omit it. */
  enteredFrom?: 'photo' | 'text' | 'restaurant' | null;
  /** A restaurant item's source site ("fiveguys.com"), when you gave its page. */
  sourceSite?: string | null;
  /** When a restaurant item was entered (ISO date-time). */
  enteredAt?: string | null;
  /** USDA's own restaurant data: "chain" for a chain item (2018 or earlier, named in `chain`), "estimate" for a generic one. */
  usdaRestaurant?: 'chain' | 'estimate' | null;
  /** The chain a USDA chain item is from ("McDonald's"). */
  chain?: string | null;
  /**
   * Nutrients per 100 g, or per 100 ml when baseUnit is "ml" (drinks labelled by volume; portion grams are then ml), or per
   * 100 servings when baseUnit is "serving" (a restaurant item; portion grams are then servings). Use features/foods/basis.ts
   * to show them.
   */
  per100g: Nutrition;
  portions: Portion[];
  baseUnit?: 'g' | 'ml' | 'serving';
  measures?: Measure[];
};

/** A packaged product from USDA FoodData Central (not saved until opened). perServing only when the label gives a size. */
export type BrandedFood = {
  source: string; sourceId: string; name: string; brand?: string | null; barcode?: string | null; baseUnit: 'g' | 'ml';
  servingDescription?: string | null; servingAmount?: number | null; per100: Nutrition; perServing?: Nutrition | null;
  caloriesCalculated: boolean; caloriesMissing: boolean; localFoodId?: string | null; labelDate?: string | null;
};
export type BrandedResults = { results: BrandedFood[]; failure?: string | null; attribution: string };

export type Item = {
  kind: 'Food' | 'Recipe' | 'QuickCalories';
  foodId?: string | null;
  recipeId?: string | null;
  name: string;
  quantity: number;
  unit: string;
  grams?: number | null;
  nutrition: Nutrition;
  /** For a recipe: how many servings this is, whatever its unit (saved with the entry). */
  servings?: number | null;
};

export type DiaryEntry = { id: string; date: string; meal: Meal; item: Item; planEntryId?: string | null; note?: string | null };

/** missingFrom: entries that don't report this nutrient (unknown, not zero) — the amount is then a minimum. */
export type NutrientProgress = { nutrientId: number; name: string; unit: string; amount: number; target?: number | null; percent?: number | null; kind: 'Goal' | 'Limit'; missingFrom?: number };

export type DayTargets = Pick<Targets, 'calories' | 'proteinGrams' | 'carbGrams' | 'fatGrams'>;

export type Day = {
  /** Present on servers supporting the Today projection. An empty plan is authoritative. */
  targets?: DayTargets;
  planned?: PlanEntry[];
  date: string;
  totals: Nutrition;
  meals: { meal: Meal; totals: Nutrition; entries: DiaryEntry[] }[];
  progress: NutrientProgress[];
};

export type QuickLogItem = { item: Item; usualMeal: Meal; timesLogged: number; lastLogged: string };

export type PlanEntry = { id: string; date: string; meal: Meal; item: Item; status: 'Planned' | 'Eaten' | 'Skipped'; batchId?: string | null };

export type PlanDay = {
  date: string;
  isPast: boolean;
  isToday: boolean;
  isUntracked: boolean;
  baseCalorieTarget: number;
  adjustedCalorieTarget: number;
  eaten: Nutrition;
  plannedRemaining: Nutrition;
  projected: Nutrition;
  planned: PlanEntry[];
  logged: DiaryEntry[];
};

export type Week = {
  weekStart: string;
  weekEnd: string;
  budgetMode: 'Daily' | 'Weekly';
  weeklyCalorieTarget: number;
  eatenSoFar: number;
  projectedTotal: number;
  unabsorbedCarryover: number;
  dailyTargets: Nutrition;
  days: PlanDay[];
};

export type RebalanceProposal = { date: string; adjustedTarget: number; plannedCalories: number; suggestedScale: number; affectedEntries: PlanEntry[] };

export type GapItem = { kind: 'Food' | 'Recipe'; foodId?: string | null; recipeId?: string | null; name: string; amount: number; unit: string; nutrition: Nutrition; portion: string };
export type GapMode = 'BestMatch' | 'Meal' | 'QuickSnack' | 'Pantry' | 'SavedRecipes';
export type GapSituation = 'Open' | 'Near' | 'AtTarget' | 'Over';
export type GapReason = { code: string; text: string; nutrientId?: number | null };
export type GapEffect = { nutrientId: number; name: string; unit: string; kind: 'Goal' | 'Limit'; before: number; after: number };
/** `id` is stable for the same foods/recipes in any order: send it back in `exclude` to see different ideas. */
export type GapSuggestion = { id: string; items: GapItem[]; adds: Nutrition; remainingAfter: Nutrition; summary: string; category: 'Meal' | 'Snack' | 'Side' | 'Protein'; reasons: GapReason[]; effects: GapEffect[] };
export type GapSwap = { planEntryId: string; fromName: string; fromCalories: number; to: GapItem; savesCalories: number; reasons: GapReason[] };
export type GapTipItem = { kind: 'Food' | 'Recipe'; foodId?: string | null; recipeId?: string | null; name: string; portion: string; amount: number; unit: string; nutrientAmount: number; dailySharePercent: number };
export type GapTip = { nutrientId: number; name: string; unit: string; items: GapTipItem[] };
export type GapReport = {
  date: string;
  /** Signed: negative means over (calories, protein…). */
  remaining: Nutrition;
  gaps: { nutrientId: number; name: string; unit: string; remaining: number; target: number; kind: string; dataComplete: boolean }[];
  suggestions: GapSuggestion[];
  situation: GapSituation;
  message: string;
  mode: GapMode;
  availableModes: { mode: GapMode; count: number }[];
  emptyReason?: string | null;
  emptyMessage?: string | null;
  swaps: GapSwap[];
  nextDay: GapTip[];
  dataNotes: string[];
  /** Other qualifying ideas not shown yet (0 = this is the last page). */
  moreIdeas: number;
  /** Qualifying ideas skipped because they were already shown this session. */
  skippedIdeas: number;
  /** When the protein (and carbs/fat, if chased) left need more calories than are left: which comes first. */
  macroNote?: string | null;
  macroStrategy?: MacroStrategy;
};

export type GroceryItem = { name: string; foodId?: string | null; totalGrams?: number | null; display: string; inPantry: boolean; usedIn: string[]; unconvertedAmounts: string[]; key: string };
export type GroceryList = { from: string; to: string; itemCount: number; aisles: { aisle: string; items: GroceryItem[] }[]; hiddenItems: GroceryItem[] };

export type RecipeSummary = {
  id: string;
  name: string;
  servings: number;
  origin: string;
  categories: string[];
  isFavorite: boolean;
  imageUrl?: string | null;
  hasPhoto: boolean;
  totalTime?: string | null;
  perServing: Nutrition;
  coverage: number;
  /** From a search, when the recipe matched on something other than its name. */
  matchedOn?: 'Category' | 'Ingredient' | 'Description' | null;
  matchedText?: string | null;
  rating?: number | null;
};

export type Ingredient = {
  position: number;
  rawText: string;
  amount?: number | null;
  unit?: string | null;
  foodText: string;
  foodId?: string | null;
  foodName?: string | null;
  grams?: number | null;
  status: 'Unmatched' | 'AutoMatched' | 'Confirmed' | 'Ignored';
  matchConfidence: number;
  note?: string | null;
  nutrition?: Nutrition | null;
  /** Set when this line is another of your recipes (then foodId is null): `servings` of it. */
  recipeId?: string | null;
  recipeName?: string | null;
  servings?: number | null;
  /** Where the matched food's data comes from (e.g. UsdaSrLegacy, User) and its quality. */
  foodSource?: string | null;
  foodQuality?: string | null;
};

/** Re-matching every recipe: a preview (applied=false) or the result. */
export type RematchLine = { rawText: string; foodBefore?: string | null; foodAfter?: string | null; gramsBefore?: number | null; gramsAfter?: number | null; status: string };
export type RecipeRematch = { id: string; name: string; kcalPerServingBefore: number; kcalPerServingAfter: number; coverageBefore: number; coverageAfter: number; lines: RematchLine[] };
export type RematchAllResult = { applied: boolean; recipesChecked: number; changed: RecipeRematch[] };

/** A logged recipe as its ingredients, scaled to what was eaten (from the recipe as it is now). */
export type RecipeBreakdownLine = { rawText: string; name?: string | null; grams?: number | null; servings?: number | null; counted: boolean; note?: string | null; nutrition?: Nutrition | null };
export type RecipeBreakdown = { entryId: string; recipeName: string; servings: number; lines: RecipeBreakdownLine[]; total: Nutrition; logged: Nutrition };

/** A recipe that uses this one as an ingredient. */
export type RecipeUse = { id: string; name: string };

export type RecipeDetail = {
  summary: RecipeSummary;
  servingDescription?: string | null;
  description?: string | null;
  directions?: string | null;
  notes?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  sourceNutritionText?: string | null;
  prepTime?: string | null;
  cookTime?: string | null;
  /** Weight of the finished dish in grams, only when entered or supplied; never estimated. Enables per-100 g. */
  cookedWeightGrams?: number | null;
  /** Volume of the finished dish in ml, only when entered; enables cups/ml. */
  finishedVolumeMl?: number | null;
  ingredients: Ingredient[];
  warnings: string[];
  /** What the recipe can be logged, planned or used in: servings always; weight/volume only when entered. `base` is servings per unit. */
  measures?: Measure[];
  /** The whole recipe's nutrition. */
  total?: Nutrition | null;
  /** Recipes that use this one as an ingredient. */
  usedIn?: RecipeUse[];
};

export type ImportResult = { imported: number; updated: number; recipes: RecipeSummary[]; errors: string[] };

export type PantryItem = { id: string; name: string; foodId?: string | null; grams?: number | null; expiresOn?: string | null; isStaple: boolean };
export type Cookable = { recipe: RecipeSummary; matchPercent: number; have: string[]; missing: string[]; usesExpiringSoon: boolean };

/** missingFrom: entries that day with no value for the nutrient (the amount is a minimum). */
export type HeatmapCell = { date: string; amount: number; percent?: number | null; level: string; missingFrom?: number };
/**
 * Averages cover finished logged days only (before today): `completedDays` of them, `incompleteDays` with missing data.
 * `weeklyAveragePercent` is 0 and `averageAmount` null when there are none.
 */
export type HeatmapRow = {
  nutrientId: number; name: string; unit: string; kind: string; target: number; weeklyAveragePercent: number; days: HeatmapCell[];
  averageAmount?: number | null; completedDays?: number; incompleteDays?: number;
};
export type Heatmap = { from: string; to: string; rows: HeatmapRow[]; highlights: string[] };

export type NutrientTarget = { nutrientId: number; name: string; unit: string; group: string; kind: string; target?: number | null; isCustom: boolean; isFocus: boolean };
export type MacroStrategy = 'ProteinFirst' | 'AllMacros' | 'LowCarb';

export type Targets = {
  calories: number;
  proteinGrams: number;
  carbGrams: number;
  fatGrams: number;
  budgetMode: 'Daily' | 'Weekly';
  /** How Fill the Gaps treats carbs and fat (older APIs omit it: protein first). */
  macroStrategy?: MacroStrategy;
  weekStartsOn: string;
  maxDailyAdjustment: number;
  nutrients: NutrientTarget[];
};

/** What unsaved Targets settings would mean (a preview, computed by the server's weekly budget calculation). */
export type BudgetPreview = {
  baseTarget: number; minTarget: number; maxTarget: number; todayTarget: number; extraKcal: number;
  daysAfterToday: number; nextDaysTarget: number | null; capReached: boolean; unabsorbedCarryover: number;
};

/** Given: the amount you said. Assumed: no amount, a standard USDA portion to confirm. NeedsAmount: you must choose one. */
export type QuantityStatus = 'Given' | 'Assumed' | 'NeedsAmount';
export type FoodMatch = {
  food: Food;
  score: number;
  quantity: { grams?: number | null; method: string; explanation: string; status: QuantityStatus };
  nutrition?: Nutrition | null;
  /** 0–1; below 0.5 the match deserves a look. */
  confidence: number;
  /** Raw / cooked state of this food, with a note when it matters and the id of the other state's entry. */
  preparation?: Preparation | null;
};
export type Preparation = { state: 'Raw' | 'Cooked' | 'Unspecified'; requested?: string | null; note?: string | null; otherFoodId?: string | null; otherState?: string | null };
export type FoodMatchGroup = { text: string; amount?: number | null; unit?: string | null; foodQuery: string; matches: FoodMatch[];
  /** Ask (logging): your saved recipe named like what was said, offered first and chosen by default. Older servers omit it. */
  recipe?: RecipeSummary | null;
  /** Servings of `recipe` from what was said ("2 servings"); 1 when none was said (`recipeServingsAssumed`). */
  recipeServings?: number | null;
  recipeServingsAssumed?: boolean;
};
/** Servings of one of your recipes, logged with foods in one request. */
export type RecipeAmount = { recipeId: string; servings: number };
export type RecipeIdea = { name: string; description: string; servings: number; ingredients: string[]; directions: string; perServing: Nutrition; coverage: number; warnings: string[];
  /** Each line as matched (food, source, grams, nutrition, certainty), for review before saving. Older servers omit it. */
  lines?: Ingredient[] | null };

export type AssistantResponse = {
  intent: string;
  reply: string;
  usedLanguageModel: boolean;
  /** Which interpreter handled the request: Claude, Rules (Claude not configured) or RulesFallback (Claude failed). */
  interpreter?: 'Claude' | 'Rules' | 'RulesFallback' | 'RecipeGeneration';
  canGenerateIdeas?: boolean;
  interpreterNote?: string | null;
  meal?: Meal | null;
  date: string;
  foodMatches: FoodMatchGroup[];
  savedRecipes: RecipeSummary[];
  recipeIdeas: RecipeIdea[];
  cookable: Cookable[];
  gaps?: GapReport | null;
  /** "remove the cookie", "change my rice to 1 cup": logged entries that may be meant, with a preview. Nothing changed yet. */
  entryEdits?: EntryEdit[];
};

/** A logged entry Ask found; for a change, `after` is the previewed result (or `problem` says why it can't be). */
export type EntryEditCandidate = { entry: DiaryEntry; after?: Item | null; problem?: string | null };
export type EntryEdit = { text: string; action: 'Remove' | 'Change'; amount?: number | null; unit?: string | null; candidates: EntryEditCandidate[] };

/** One food for a multi-food log/plan request. */
export type FoodAmount = { foodId: string; grams?: number; amount?: number; unit?: string };

// ── Accounts ─────────────────────────────────────────────────────────────────────────────────────
export type AccessState = 'Active' | 'NotInvited' | 'Revoked' | 'Expired' | 'EmailNotVerified';
export type Account = { id: string; displayName: string; email: string | null; role: 'Owner' | 'Member'; accessExpiresAt: string | null; isActive: boolean; createdAt: string; lastLoginAt: string | null };
export type Session = { state: AccessState; message: string; user: Account | null; subject: string };
export type Invitation = { id: string; createdAt: string; expiresAt: string; accepted: boolean; revoked: boolean; status: 'Pending' | 'Redeemed' | 'Expired' | 'Revoked'; accessExpiresAt: string | null;
  /** Who joined with it, and when (absent from older servers). */
  acceptedBy?: string | null; acceptedAt?: string | null };

// ── Nutritional intelligence (draft; docs/NUTRITIONAL_INTELLIGENCE.md) ─────────────────────────────
/** grams/someGramsUnknown: added in the PR #107 fixes; absent from older servers. */
export type CountedPlant = { id: string; name: string; category: string; from: string[]; days: string[]; grams?: number; someGramsUnknown?: boolean };
export type MarkerWarning = { code: string; message: string; grams: number };
/** One marker over the window. Amounts are USDA's own values; shares are of the weighed grams. */
export type MarkerSummary = {
  id: string; name: string; unit: string;
  measured: number; estimated: number; imputed: number; lowerBound: number;
  coverage: number | null; lowConfidenceShare: number | null; unknownShare: number | null; weighedGrams: number;
  warnings: MarkerWarning[]; sources: string[];
  /** Decided by the server from exact grams. Absent from older servers: the app then works it out from the fields above. */
  status?: MarkerStatus; reasons?: string[];
  /** Values USDA lists without saying how they were obtained: kept for audit, never in the total. */
  unspecified?: number; reliableGrams?: number;
};
export type MarkerStatus = 'nothingLogged' | 'unknown' | 'partial' | 'complete';
export type IntelligenceWeek = {
  from: string; to: string; status: string; rulesVersion: string; datasets: Record<string, string>;
  plantCount: number; isMinimum: boolean; plants: CountedPlant[]; fungiAndAlgae: CountedPlant[];
  byCategory: Record<string, number>; unclassified: string[]; belowThreshold: string[]; daysLogged: number;
  markers: MarkerSummary[]; notWeighed: string[];
};
