using NutriPlan.Application.Abstractions;
using NutriPlan.Application.Foods;
using NutriPlan.Application.Pantry;
using NutriPlan.Application.Planning;
using NutriPlan.Application.Recipes;
using NutriPlan.Domain.Recipes;
using Microsoft.Extensions.Logging;

namespace NutriPlan.Application.Assistant;

public sealed record AssistantRequest(string Text, DateOnly? Date, bool GenerateIdeas = false);

public sealed record RecipeIdeaDto(
    string Name, string Description, double Servings, IReadOnlyList<string> Ingredients, string Directions,
    Common.NutritionDto PerServing, double Coverage, IReadOnlyList<string> Warnings,
    /// <summary>Each line as matched (food, source, grams, nutrition, certainty), for review before saving. Nothing is saved.</summary>
    IReadOnlyList<Recipes.IngredientDto>? Lines = null);

/// <summary>One logged entry Ask would change or remove, and (for a change) what it would become. Nothing is saved yet.</summary>
public sealed record EntryEditCandidateDto(Diary.DiaryEntryDto Entry, Common.ItemDto? After, string? Problem);

/// <summary>
/// "Remove the cookie" / "change my rice to 1 cup": the entries that match what was said (best first), for you to pick and
/// confirm. <c>Action</c> is "Remove" or "Change"; <c>Amount</c>/<c>Unit</c> are the new amount for a change.
/// </summary>
public sealed record EntryEditDto(string Text, string Action, double? Amount, string? Unit, IReadOnlyList<EntryEditCandidateDto> Candidates);

public sealed record AssistantResponse(
    string Intent,
    string Reply,
    bool UsedLanguageModel,
    string? Meal,
    DateOnly Date,
    IReadOnlyList<FoodMatchGroupDto> FoodMatches,
    IReadOnlyList<RecipeSummaryDto> SavedRecipes,
    IReadOnlyList<RecipeIdeaDto> RecipeIdeas,
    IReadOnlyList<CookableRecipeDto> Cookable,
    GapReportDto? Gaps,
    /// <summary>Which interpreter handled this request: "Claude", "Rules" (Claude isn't configured) or "RulesFallback" (Claude is configured but failed).</summary>
    string Interpreter = "Rules",
    /// <summary>A plain, secret-free sentence saying why the rules were used, when they were.</summary>
    string? InterpreterNote = null)
{
    /// <summary>Changes or removals of logged entries to confirm (ChangeEntry / RemoveEntry).</summary>
    public IReadOnlyList<EntryEditDto> EntryEdits { get; init; } = [];
    public bool CanGenerateIdeas { get; init; }
}

/// <summary>
/// The chat / voice entry point. Understands the request (Claude if configured, otherwise rules),
/// then hands off to the regular services. It always returns *choices* — nothing is logged until you tap.
/// </summary>
public sealed class AssistantService(
    ILanguageInterpreter interpreter,
    IRecipeIdeaGenerator ideaGenerator,
    FoodService foodService,
    RecipeService recipeService,
    PantryService pantryService,
    GapFillService gapFillService,
    Diary.DiaryService diaryService,
    IClock clock,
    ILogger<AssistantService> logger,
    ICurrentUser? caller = null)
{
    public async Task<AssistantResponse> HandleAsync(AssistantRequest request, CancellationToken ct = default)
    {
        // AI calls made for this request are recorded and capped for the person asking (AiCaller).
        using var _ = Common.AiCaller.Begin(caller is { IsAuthenticated: true } ? caller.Id : null);
        return await HandleCoreAsync(request, ct);
    }

    private async Task<AssistantResponse> HandleCoreAsync(AssistantRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Text)) throw new Common.ValidationException("Say or type something to search for.");
        // Checked before any AI call: a huge message would all be sent to Claude as paid input.
        if (request.Text.Length > AiQuota.MaxMessageLength)
            throw new Common.ValidationException($"That message is too long ({request.Text.Length:N0} characters). Keep it under {AiQuota.MaxMessageLength:N0}, or split it into a few messages.");
        var today = request.Date ?? clock.Today;

        InterpretedRequest interpreted;
        var info = new InterpreterInfo("Rules", "Claude isn't configured on this server, so the built-in rules were used.");
        if (request.GenerateIdeas)
        {
            // The review button already establishes intent. No second interpretation call.
            interpreted = new InterpretedRequest(AssistantIntent.FindRecipes, [], null, today, request.Text, 2, null);
            info = new InterpreterInfo("RecipeGeneration", null);
        }
        else if (interpreter.IsAvailable)
        {
            try
            {
                interpreted = await interpreter.InterpretAsync(request.Text, today, ct);
                info = new InterpreterInfo("Claude", null);
                // Day words are worked out by the rules, not the model: its calendar arithmetic is only used for phrasing
                // the rules don't know.
                if (RuleBasedInterpreter.DateFor(request.Text, today, interpreted.Intent) is { } ruled)
                    interpreted = interpreted with { Date = ruled };
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Only the exception's type is reported (never its message), so nothing sensitive can leak into a response.
                logger.LogWarning("Language model unavailable ({Type}), falling back to rules.", ex.GetType().Name);
                interpreted = RuleBasedInterpreter.Interpret(request.Text, today);
                info = new InterpreterInfo("RulesFallback", ex is Common.SafeDiagnosticException safe
                    ? $"Claude is configured but the request failed. {safe.Message} The built-in rules were used."
                    : $"Claude is configured but the request failed ({ex.GetType().Name}), so the built-in rules were used.");
            }
        }
        else interpreted = RuleBasedInterpreter.Interpret(request.Text, today);
        // Whoever interpreted it, quantities and preparation words must survive into the lookup.
        interpreted = interpreted with { Items = ItemNormalizer.Normalize(interpreted.Items) };

        var date = interpreted.Date ?? today;
        var meal = interpreted.Meal?.ToString();
        interpreted = interpreted with { Intent = ResolveIntent(interpreted.Intent, date, today) };

        switch (interpreted.Intent)
        {
            case AssistantIntent.ChangeEntry or AssistantIntent.RemoveEntry:
                return await EntryEditsAsync(interpreted, info, meal, date, today, ct);

            case AssistantIntent.WhatCanIMake:
            {
                var cookable = await pantryService.WhatCanIMakeAsync(ct: ct);
                var reply = cookable.Count == 0
                    ? "I couldn't find a saved recipe you can make from your pantry. Add pantry items or import recipes."
                    : $"You can make {cookable.Count(c => c.Missing.Count == 0)} recipes now; {cookable.Count(c => c.Missing.Count > 0)} more need a few items.";
                return Response(interpreted, reply, info, meal, date, cookable: cookable);
            }

            case AssistantIntent.FillGaps:
            {
                var gaps = await gapFillService.SuggestAsync(new GapFillRequest(date), ct);
                var reply = gaps.Suggestions.Count == 0
                    ? $"{gaps.Message} {gaps.EmptyMessage}".Trim()
                    : $"Here {(gaps.Suggestions.Count == 1 ? "is 1 idea" : $"are {gaps.Suggestions.Count} ideas")} to round out {(date == clock.Today ? "today" : date.ToString("ddd MMM d"))}.";
                return Response(interpreted, reply, info, meal, date, gaps: gaps);
            }

            case AssistantIntent.FindRecipes:
            {
                var query = interpreted.RecipeQuery ?? request.Text;
                List<RecipeSummaryDto> saved = request.GenerateIdeas ? [] : (await recipeService.ListAsync(query, null, ct)).Take(10).ToList();
                List<string> partialWords = [];
                if (!request.GenerateIdeas && saved.Count == 0)
                {
                    // Nothing has every word: try each word against recipe names and tags ("christmas cookies" → recipes tagged
                    // Christmas). Only names and tags: an ingredient line is too loose ("rice" is in "1 tsp rice vinegar").
                    var words = query.Split(' ', StringSplitOptions.RemoveEmptyEntries)
                        .Select(w => w.Trim(',', '.', '?', '!').ToLowerInvariant())
                        .Where(w => w.Length > 3 && !RecipeQueryFillers.Contains(w)).Distinct();
                    foreach (var w in words)
                    {
                        var hits = (await recipeService.ListAsync(w, null, ct)).Where(r => r.MatchedOn is null or "Category").ToList();
                        if (hits.Count > 0) partialWords.Add(w);
                        saved.AddRange(hits.Where(r => saved.All(s => s.Id != r.Id)));
                    }
                    saved = saved.Take(10).ToList();
                }

                var ideas = new List<RecipeIdeaDto>();
                var wantsNew = request.GenerateIdeas ||
                    System.Text.RegularExpressions.Regex.IsMatch(request.Text, @"\b(new|generate|create|invent|suggest|ideas)\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                var savedOnly = !wantsNew && System.Text.RegularExpressions.Regex.IsMatch(request.Text,
                    @"\b(my|saved|library)\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                if (ideaGenerator.IsAvailable && !savedOnly && (wantsNew || interpreted.RecipeCount.HasValue || saved.Count == 0))
                {
                    try
                    {
                        var generated = await ideaGenerator.GenerateAsync(request.Text, Math.Clamp(interpreted.RecipeCount ?? 2, 1, 8), null, ct);
                        foreach (var idea in generated) ideas.Add(await PriceIdeaAsync(idea, ct));
                    }
                    catch (Common.SafeDiagnosticException ex)
                    {
                        return Response(interpreted, $"No new ideas were generated. {ex.Message}", info, meal, date, saved: saved);
                    }
                }

                var reply = (saved.Count, ideas.Count) switch
                {
                    (0, 0) when !ideaGenerator.IsAvailable => "No saved recipes match. Add a Claude API key to get new recipe ideas, or import from Paprika / a link.",
                    (0, 0) => "I couldn't find recipes for that.",
                    // Short and only what the results show: "similar" is said with what they share, ideas are "new" (not saved).
                    (> 0, _) when partialWords.Count > 0 =>
                        $"No exact matches. I found {Count(saved.Count, "similar recipe", "similar recipes")} (with {string.Join(" or ", partialWords.Select(w => $"\"{w}\""))} in the name or tags)"
                        + (ideas.Count > 0 ? $" and made {Count(ideas.Count, "new idea", "new ideas")} for you." : "."),
                    _ => $"Found {(saved.Count > 0 ? Count(saved.Count, "of your recipes", "of your recipes") : "")}{(saved.Count > 0 && ideas.Count > 0 ? " and " : "")}{(ideas.Count > 0 ? Count(ideas.Count, "new idea", "new ideas") : "")}.",
                };
                return Response(interpreted, reply, info, meal, date, saved: saved, ideas: ideas)
                    with { CanGenerateIdeas = ideaGenerator.IsAvailable && ideas.Count == 0 };
            }

            default:
            {
                var groups = new List<FoodMatchGroupDto>();
                IReadOnlyList<RecipeSummaryDto>? myRecipes = null;   // loaded once, only if a line needs it
                foreach (var item in interpreted.Items.Take(12))
                {
                    var label = string.Join(' ', new[] { item.Amount?.ToString("0.##"), item.Unit, item.FoodQuery }.Where(p => !string.IsNullOrWhiteSpace(p)));
                    var query = item.Brand is null ? item.FoodQuery : $"{item.Brand} {item.FoodQuery}";
                    var group = await foodService.MatchAsync(label, query, item.Amount, item.Unit, item.CookedState, 6, ct);
                    // Your own recipe named like this ("my turkey chili") is offered first, already chosen: to log or to plan.
                    if (OwnRecipeNamed(item.FoodQuery, myRecipes ??= await recipeService.ListAsync(null, null, ct)) is { } own)
                    {
                        var (servings, assumed) = ServingsSaid(item);
                        group = group with { Recipe = own, RecipeServings = servings, RecipeServingsAssumed = assumed };
                    }
                    groups.Add(group);
                }
                if (interpreted.Intent == AssistantIntent.PlanMeal)
                {
                    // Planning: your own recipes with that name come first ("plan turkey chili for Friday").
                    var name = string.Join(' ', interpreted.Items.Select(i => i.FoodQuery));
                    // Only recipes named that way: a recipe that merely contains eggs isn't what "plan eggs" means.
                    // Recipes already chosen in the review ("turkey chili") aren't listed a second time.
                    var shown = groups.Where(g => g.Recipe is not null).Select(g => g.Recipe!.Id).ToHashSet();
                    var saved = name.Length < 3 ? [] : (await recipeService.ListAsync(name, null, ct)).Where(r => r.MatchedOn is null && !shown.Contains(r.Id)).Take(3).ToList();
                    var when = date == today.AddDays(1) ? "tomorrow" : date.ToString("dddd, MMM d");
                    var planReply = (groups.Count, saved.Count) switch
                    {
                        (0, 0) => "I didn't catch what to plan. Try \"plan turkey chili for Friday dinner\".",
                        _ when groups.Any(g => g.Recipe is not null) => $"Found your recipe{(groups.Count(g => g.Recipe is not null) == 1 ? "" : "s")}. Check the servings, then add {(groups.Count == 1 ? "it" : "them")} to your plan for {when}{(meal is null ? "" : $", {meal.ToLowerInvariant()}")}. It goes on your plan, not your diary.",
                        _ => $"Planning for {when}{(meal is null ? "" : $", {meal.ToLowerInvariant()}")}. It goes on your plan, not your diary.",
                    };
                    return Response(interpreted, planReply, info, meal, date, foods: groups, saved: saved);
                }
                var ownRecipes = groups.Count(g => g.Recipe is not null);
                if (ownRecipes > 0 && interpreted.Reply is null)
                    return Response(interpreted, ownRecipes == groups.Count
                        ? $"Found your recipe{(ownRecipes == 1 ? "" : "s")}. Check the servings, then log {(ownRecipes == 1 ? "it" : "them")}."
                        : $"Found {groups.Count} items, including {ownRecipes} of your recipes. Check them, then log them all at once.", info, meal, date, foods: groups);
                var reply = TruthfulReply(interpreted.Reply) ?? (groups.Count switch
                {
                    0 => "I didn't catch a food. Try something like \"2 eggs and toast\".",
                    1 => groups[0].Matches.Count == 0 ? $"I couldn't find \"{groups[0].FoodQuery}\" in the food database. Search for it below, or leave it out. Nothing has been logged." : "Here's what I found. Check it, then log it.",
                    _ => $"Found {groups.Count} foods. Check them, then log them all at once.{UnmatchedNote(groups)}",
                });
                return Response(interpreted, reply, info, meal, date, foods: groups);
            }
        }
    }

    /// <summary>
    /// A sentence the language model wrote, or null when it can't be shown. Nothing is logged, planned, changed or removed
    /// until you confirm, so a sentence that says it already was ("I logged a donut without a quantity") is false and is
    /// dropped in favour of the app's own wording. Assumptions and questions pass through.
    /// </summary>
    public static string? TruthfulReply(string? reply)
    {
        if (string.IsNullOrWhiteSpace(reply)) return null;
        return ClaimsAnAction.IsMatch(reply) ? null : reply.Trim();
    }

    private static readonly System.Text.RegularExpressions.Regex ClaimsAnAction = new(
        @"\b(i|i've|i have|i'?ll|i will|we|we've)\s+(?:just\s+|already\s+|have\s+)?(logged|saved|added|recorded|entered|removed|deleted|changed|updated|planned|put)\b|\b(i'?ll|i will|let me)\s+(log|save|add|record|enter|remove|delete|change|update|plan)\b|\b(has|have|was|were|been)\s+(logged|saved|added|recorded|removed|deleted|updated)\b",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Compiled);

    /// <summary>" I couldn't find “x” or “y”." for foods with no match, so a list of foods never hides one that needs a look.</summary>
    /// <summary>"1 new idea", "2 new ideas".</summary>
    private static string Count(int n, string one, string many) => $"{n} {(n == 1 ? one : many)}";

    private static string UnmatchedNote(IReadOnlyList<FoodMatchGroupDto> groups)
    {
        var none = groups.Where(g => g.Matches.Count == 0 && g.Recipe is null).Select(g => $"\u201c{g.FoodQuery}\u201d").ToList();
        return none.Count == 0 ? "" : $" I couldn't find {string.Join(" or ", none)}: search for {(none.Count == 1 ? "it" : "them")} or leave {(none.Count == 1 ? "it" : "them")} out.";
    }

    /// <summary>
    /// Food for a future day can only be planned, never logged as eaten — whatever the interpreter said.
    /// (Before this, "plan pizza for Friday" from the language model fell through to logging.)
    /// </summary>
    /// <summary>Words in a recipe request that don't describe the dish.</summary>
    private static readonly HashSet<string> RecipeQueryFillers =
        ["recipe", "recipes", "some", "with", "show", "make", "give", "find", "want", "like", "would", "really", "something", "dish", "dishes", "meal", "meals", "ideas", "idea"];

    public static AssistantIntent ResolveIntent(AssistantIntent intent, DateOnly date, DateOnly today) =>
        intent is AssistantIntent.LogFood or AssistantIntent.FindFood && date > today ? AssistantIntent.PlanMeal : intent;

    private async Task<AssistantResponse> EntryEditsAsync(InterpretedRequest i, InterpreterInfo info, string? meal, DateOnly date, DateOnly today, CancellationToken ct)
    {
        var remove = i.Intent == AssistantIntent.RemoveEntry;
        var day = await diaryService.GetDayAsync(date, ct);
        var entries = day.Meals.Where(m => meal is null || m.Meal == meal).SelectMany(m => m.Entries).ToList();
        var when = date == today ? "today" : date == today.AddDays(-1) ? "yesterday" : date.ToString("dddd, MMM d");
        var where = meal is null ? when : $"{meal.ToLowerInvariant()} {when}";
        var edits = new List<EntryEditDto>();
        foreach (var item in i.Items.Take(6))
        {
            var found = MatchEntries(item.FoodQuery, entries);
            var candidates = new List<EntryEditCandidateDto>();
            foreach (var e in found.Take(4))
            {
                if (remove || item.Amount is not { } amount) { candidates.Add(new(e, null, remove ? null : "Say the new amount, like \"1 cup\".")); continue; }
                try { candidates.Add(new(e, await diaryService.PreviewAmountAsync(e.Id, amount, item.Unit ?? e.Item.Unit, ct), null)); }
                catch (Exception ex) when (ex is Common.ValidationException or Common.NotFoundException) { candidates.Add(new(e, null, ex.Message)); }
            }
            edits.Add(new EntryEditDto(item.FoodQuery, remove ? "Remove" : "Change", remove ? null : item.Amount, remove ? null : item.Unit, candidates));
        }
        var none = edits.Where(e => e.Candidates.Count == 0).Select(e => $"\"{e.Text}\"").ToList();
        var reply = edits.Count == 0 ? $"Tell me which food to {(remove ? "remove" : "change")}, like \"{(remove ? "remove the cookie" : "change my rice to 1 cup")}\"."
            : none.Count == edits.Count ? $"I couldn't find {string.Join(" or ", none)} in {where}."
            : $"{(remove ? "Remove" : "Change")} this? Nothing changes until you confirm.{(none.Count > 0 ? $" I couldn't find {string.Join(" or ", none)} in {where}." : "")}";
        return Response(i, reply, info, meal, date) with { EntryEdits = edits };
    }

    /// <summary>
    /// Logged entries a phrase names, best first: every word said is in the entry's name ("rice" → "Rice, white, cooked");
    /// failing that, entries sharing a meaningful word. "my"/"the" are ignored. Your own entries only (the diary is yours).
    /// </summary>
    public static IReadOnlyList<Diary.DiaryEntryDto> MatchEntries(string phrase, IReadOnlyList<Diary.DiaryEntryDto> entries)
    {
        var said = Words(System.Text.RegularExpressions.Regex.Replace(phrase, @"\b(my|our|the|that|this|some)\b", " ", System.Text.RegularExpressions.RegexOptions.IgnoreCase));
        if (said.Count == 0) return [];
        var scored = entries.Select(e => (Entry: e, Words: Words(e.Item.Name))).ToList();
        var all = scored.Where(x => said.IsSubsetOf(x.Words)).OrderBy(x => x.Words.Count).Select(x => x.Entry).ToList();
        if (all.Count > 0) return all;
        return scored.Select(x => (x.Entry, Shared: x.Words.Count(w => w.Length > 3 && said.Contains(w))))
            .Where(x => x.Shared > 0).OrderByDescending(x => x.Shared).Select(x => x.Entry).ToList();
    }

    /// <summary>
    /// The saved recipe a phrase names, matched on the recipe's name only (never an ingredient or category). Its whole name
    /// must be in what was said ("turkey chili" → Turkey chili). Only when you say "my" ("my chili") is part of a name
    /// enough: "banana" alone is a banana, not your banana bread.
    /// </summary>
    public static RecipeSummaryDto? OwnRecipeNamed(string phrase, IReadOnlyList<RecipeSummaryDto> recipes)
    {
        var trimmed = phrase.Trim();
        var mine = System.Text.RegularExpressions.Regex.IsMatch(trimmed, @"^(my|our)\s", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        var name = mine ? trimmed[(trimmed.IndexOf(' ') + 1)..].Trim() : trimmed;
        if (name.Length < 3) return null;
        var said = Words(name);
        if (said.Count == 0) return null;
        var all = recipes.Select(r => (Recipe: r, Words: Words(r.Name))).Where(x => x.Words.Count > 0).ToList();
        return all.FirstOrDefault(x => x.Words.SetEquals(said)).Recipe
            // The longest name wholly said wins ("turkey chili verde" over "turkey chili"). A one-word name ("Rice") must be
            // said exactly: "brown rice" is a food, not your rice recipe.
            ?? all.Where(x => x.Words.Count >= 2 && x.Words.IsSubsetOf(said)).OrderByDescending(x => x.Words.Count).FirstOrDefault().Recipe
            ?? (mine ? all.Where(x => said.IsSubsetOf(x.Words)).OrderBy(x => x.Words.Count).FirstOrDefault().Recipe : null);
    }

    /// <summary>A name's words, lower case, singular ("Chilis" → "chili"), without "and"/"with"/"the".</summary>
    public static HashSet<string> Words(string text) =>
        text.ToLowerInvariant().Split([' ', ',', '-', '(', ')', '/', '&'], StringSplitOptions.RemoveEmptyEntries)
            .Where(w => w is not ("and" or "with" or "the" or "a"))
            .Select(w => w.Length > 3 && w.EndsWith('s') && !w.EndsWith("ss") ? w[..^1] : w)
            .ToHashSet();

    /// <summary>
    /// Servings from what was said: "2 servings" or a bare "2" → 2. Anything else (no amount, "a bowl", "300 g") isn't
    /// known to be a serving of your recipe, so it's 1 and marked assumed for you to check.
    /// </summary>
    public static (double Servings, bool Assumed) ServingsSaid(InterpretedItem item)
    {
        if (item.Amount is not { } n || !(n > 0) || n > 20) return (1, true);
        var unit = item.Unit?.Trim().ToLowerInvariant();
        string[] servingWords = ["serving", "servings", "portion", "portions", "helping", "helpings"];
        return unit is null or "" || servingWords.Contains(unit) ? (n, false) : (1, true);
    }

    /// <summary>Calculates an idea's nutrition from USDA data via the normal ingredient matcher (not saved).</summary>
    private async Task<RecipeIdeaDto> PriceIdeaAsync(RecipeIdea idea, CancellationToken ct)
    {
        var recipe = new Recipe(idea.Name, idea.Servings > 0 ? idea.Servings : 1, RecipeOrigin.Assistant);
        recipe.SetIngredientLines(idea.Ingredients);
        await recipeService.MatchIngredientsAsync(recipe, onlyUnmatched: false, ct);
        var warnings = recipe.Ingredients.Where(i => i.Status == IngredientMatchStatus.Unmatched || (i.FoodId is not null && i.Grams is null))
            .Select(i => $"Not counted: {i.RawText}").ToList();
        return new RecipeIdeaDto(idea.Name, idea.Description, recipe.Servings, idea.Ingredients, idea.Directions,
            Common.NutritionDto.From(recipe.NutritionPerServing), Math.Round(recipe.NutritionCoverage, 2), warnings,
            await recipeService.IngredientDtosAsync(recipe, ct));
    }

    private static AssistantResponse Response(
        InterpretedRequest i, string reply, InterpreterInfo info, string? meal, DateOnly date,
        IReadOnlyList<FoodMatchGroupDto>? foods = null, IReadOnlyList<RecipeSummaryDto>? saved = null,
        IReadOnlyList<RecipeIdeaDto>? ideas = null, IReadOnlyList<CookableRecipeDto>? cookable = null, GapReportDto? gaps = null) =>
        new(i.Intent.ToString(), reply, info.Mode == "Claude", meal, date, foods ?? [], saved ?? [], ideas ?? [], cookable ?? [], gaps, info.Mode, info.Note);

    /// <summary>Which interpreter handled a request, and (for the fallback) a secret-free reason.</summary>
    private sealed record InterpreterInfo(string Mode, string? Note);
}
