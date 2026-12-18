import { useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { SEARCH_PAUSE_MS, useDebounced } from '@/lib/useDebounced';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useDeleteEntry, useFoodSearch, useLogFoods, usePlanMutations } from '@/api/hooks';
import type { AssistantResponse, Food, Measure } from '@/api/types';
import { QuantityPicker, type QuantityValue } from '@/features/quantity/QuantityPicker';
import { formatQuantity, matchMeasure, parseQuantity, roundAmount } from '@/features/quantity/quantity';
import { AppCard, AppText, Badge, BottomSheet, PrimaryButton, SearchField, SecondaryButton, TextButton, useSnackbar } from '@/components/ds';
import { CalendarClock, ChefHat, Check, ChevronDown, ChevronRight, CircleAlert, CircleMinus, Plus, Square, SquareCheck } from '@/components/ds/icons';
import { MacroSummary } from './MacroSummary';
import { MealDayPicker, mealLabel } from './MealDayPicker';
import { draftCommand, findRows } from './followUp';
import { friendlyFoodName } from '@/lib/foodName';
import { addDays, dayInSentence, dayLabel, mealForNow, today, type Meal } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { caloriesText, usdaRestaurantShort } from '@/features/foods/basis';
import {
  addFood, appendGroups, blockers, canJoin, chooseRecipe, clearAmount, commitLabel, draftFrom, isRecipe, otherPreparationIndex, preview, recipesToLog, replaceItem, sayAmount, selectMatch, selectedMatch, setAmount, setIncluded,
  setRecipeServings, toRequest, totals, withPickedFood,
  type DraftItem,
} from './draft';

/** A fresh random key per review; computed once, in a state initializer, so renders stay pure. */
const newSubmitKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const r0 = (n: number) => Math.round(n);

/** What a row is called on screen and what was said for it, so "remove the fish" finds "Fish (unspecified)". */
const rowNames = (i: DraftItem) => {
  const m = selectedMatch(i);
  return [i.recipe?.summary.name ?? '', m ? friendlyFoodName(m.food.name) : '', i.group.foodQuery, i.group.text].filter(Boolean);
};
const rowName = (i: DraftItem) => (isRecipe(i) ? i.recipe.summary.name : selectedMatch(i) ? friendlyFoodName(selectedMatch(i)!.food.name) : i.group.foodQuery);
/** A row's name inside a sentence: "Fish (unspecified)" → "fish". */
const lower = (s: string) => { const n = s.replace(/ \(unspecified\)$/, ''); return n ? n[0].toLowerCase() + n.slice(1) : n; };
/** What was said for a food, without a joining word: "and toast" → "toast". */
const said = (g: { text: string }) => g.text.replace(/^(and|also|plus|with|oh and)\s+/i, '');
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * The running total in a reply, from the same preview the card shows (USDA values × grams; nothing is invented). "So far"
 * because nothing is logged yet; "at least" when a food still has no amount or no match, since unknown isn't zero.
 */
export function soFar(items: DraftItem[]): string {
  const kcal = r0(totals(items).calories);
  return `That's ${blockers(items).length ? 'at least ' : ''}${kcal} ${kcal === 1 ? 'calorie' : 'calories'} so far.`;
}

/**
 * The short reply over a new card ("Added 2 eggs and toast. That's 290 calories so far."), from the card's own starting
 * numbers. Null keeps Ask's own reply: plans, and cards with something to sort out first (no match, no amount, recipe
 * servings to check), where that reply says what.
 */
export function cardReply(r: AssistantResponse): string | null {
  if (r.intent === 'PlanMeal' || !r.foodMatches.length) return null;
  const items = draftFrom(r.foodMatches);
  if (blockers(items).length || items.some((i) => isRecipe(i) && i.recipe.assumed)) return null;
  return `Added ${list(r.foodMatches.map(said))}. ${soFar(items)}`;
}

/**
 * One review for everything the assistant found: each food with its USDA match, amount and calories, combined
 * totals, a meal and day, and a single Log N foods (or Plan N foods). Nothing is saved until you tap it, and
 * everything is saved together or not at all. Planned food goes to the plan endpoints and is never counted as eaten.
 */
/** Lets the Ask screen change this card from the conversation ("and an apple", "make that one ounce", "for lunch"). */
export type ReviewHandle = {
  /** Adds the follow-up's foods and returns the short reply, or null when it should get its own card (see `canJoin`). */
  join: (next: AssistantResponse, keyPrefix: string) => string | null;
  /** Applies a correction to this card and returns the short reply, or null when it isn't one (it then goes to Ask). */
  command: (text: string) => string | null;
  /** Opens the meal and day sheet (from the voice options). */
  openMealDay: () => void;
};

export function ReviewCard({ response, ref }: { response: AssistantResponse; ref?: Ref<ReviewHandle> }) {
  const t = useTheme();
  const snackbar = useSnackbar();
  const planning = response.intent === 'PlanMeal';
  const [items, setItems] = useState(() => draftFrom(response.foodMatches));
  const [meal, setMeal] = useState<Meal>((response.meal as Meal | null) ?? (planning ? 'Dinner' : mealForNow()));
  const [date, setDate] = useState(response.date);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState<{ count: number; ids: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const logFoods = useLogFoods();
  const plan = usePlanMutations();
  const delEntry = useDeleteEntry();
  // One key per review: a double tap or a retry after a dropped connection returns the first result instead of saving twice.
  const [submitKey] = useState(newSubmitKey);
  const submitting = useRef(false);

  const sum = useMemo(() => totals(items), [items]);
  const blocked = blockers(items);
  const included = items.filter((i) => i.included);
  const busy = logFoods.isPending || plan.addFoods.isPending;
  const when = date === today() ? 'today' : dayLabel(date).split(',')[0];
  // A log for another day ("last night", "2 days ago") says so, so it can't look like it's going on today.
  const otherDay = !planning && date !== today();
  const loggedTo = `Logged to ${mealLabel(meal).toLowerCase()}${otherDay ? ` on ${dayInSentence(date)}` : ''}`;
  const editingItem = items.find((i) => i.key === editing) ?? null;

  const update = (next: DraftItem) => setItems((xs) => replaceItem(xs, next));
  const [mealOpen, setMealOpen] = useState(false);
  // The meal was named ("for lunch") or chosen by you, rather than suggested from the time of day.
  const [mealChosen, setMealChosen] = useState(!!response.meal);
  const chooseMeal = (m: Meal) => { setMeal(m); setMealChosen(true); };

  useImperativeHandle(ref, () => ({
    join: (next, keyPrefix) => {
      if (!canJoin({ planning, date, meal, saved: !!saved }, next)) return null;
      const all = appendGroups(items, next.foodMatches, keyPrefix);
      setItems(all);
      if (next.meal) setMealChosen(true);
      return `Added ${list(next.foodMatches.map(said))}. ${soFar(all)}`;
    },
    command: (text) => {
      if (saved) return null;
      const cmd = draftCommand(text);
      if (!cmd) return null;
      if (cmd.kind === 'meal') {
        chooseMeal(cmd.meal);
        return `Moved to ${mealLabel(cmd.meal).toLowerCase()}.`;
      }
      if (cmd.kind === 'day') {
        const d = addDays(today(), cmd.offset);
        if (planning) return d < today() ? 'Plans are for today or later. To log it as eaten, ask again without “plan”.' : (setDate(d), `Moved to ${dayInSentence(d)}.`);
        setDate(d);
        return `Moved to ${dayInSentence(d)}.`;
      }
      const lastAdded = [...items].reverse().find((i) => i.added) ?? null;
      const keys = findRows(cmd.target, items.map((i) => ({ key: i.key, names: rowNames(i) })), lastAdded?.key ?? null);
      if (!keys.length) return null;   // not on this card: Ask handles it (it may be about your diary)
      if (cmd.kind === 'remove') {
        const removed = items.filter((i) => keys.includes(i.key));
        const rest = items.filter((i) => !keys.includes(i.key));
        setItems(rest);
        if (editing && keys.includes(editing)) setEditing(null);
        const names = list(removed.map((i) => lower(rowName(i))));
        return rest.length ? `Removed ${names}. ${soFar(rest)}` : `Removed ${names}. Nothing is left to log.`;
      }
      const target = items.find((i) => i.key === keys[keys.length - 1])!;
      const next = sayAmount(target, cmd.amount, cmd.unit, matchMeasure);
      if (!next) return `I can't measure ${lower(rowName(target))} in ${cmd.unit ?? 'that'}. Tap it on the card to choose an amount.`;
      const all = replaceItem(items, next);
      setItems(all);
      return `Changed ${lower(rowName(next))} to ${isRecipe(next) ? servingsText(next.recipe.servings) : next.amountLabel}. ${soFar(all)}`;
    },
    openMealDay: () => { if (!saved) setMealOpen(true); },
  }), [planning, date, meal, saved, items, editing]);

  const commit = async () => {
    if (submitting.current || !included.length || blocked.length) return;
    submitting.current = true;
    setError(null);
    try {
      const body = { date, meal, items: toRequest(items), key: submitKey };
      const recipes = recipesToLog(items);
      // Your recipes go in the same request as the foods, so everything is saved together or nothing is.
      const withRecipes = recipes.length ? { ...body, recipes } : body;
      const ids = planning ? (await plan.addFoods.mutateAsync(withRecipes)).map((e) => e.id)
        : (await logFoods.mutateAsync(withRecipes)).map((e) => e.id);
      haptic.success();
      setSaved({ count: ids.length, ids });
      snackbar({
        message: planning ? `Planned ${ids.length} ${ids.length === 1 ? 'item' : 'items'} for ${when}` : `Logged ${ids.length} ${ids.length === 1 ? 'item' : 'items'} to ${mealLabel(meal).toLowerCase()}${otherDay ? ` on ${dayInSentence(date)}` : ''}`,
        actionLabel: 'Undo',
        onAction: () => {
          ids.forEach((id) => (planning ? plan.remove.mutate(id) : delEntry.mutate(id)));
          setSaved(null);
        },
      });
    } catch (e) {
      // Nothing was saved: the server saves all foods together or none.
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      submitting.current = false;
    }
  };

  if (saved) {
    return (
      <AppCard style={{ gap: t.space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }} accessibilityLiveRegion="polite">
          <Check size={20} strokeWidth={2.2} color={t.colors.success} />
          <AppText variant="bodyStrong" style={{ flex: 1 }}>
            {planning ? `Planned for ${when} · ${mealLabel(meal).toLowerCase()}` : loggedTo} · {r0(sum.calories)} kcal
          </AppText>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <TextButton label={planning ? 'View week' : 'View today'} onPress={() => router.push(planning ? '/plan' : '/')} />
        </View>
      </AppCard>
    );
  }

  const day = dayLabel(date).split(',')[0];
  return (
    <AppCard padded={false}>
      {/* The meal and day in one compact line; why the meal was picked is explained in the sheet only. */}
      <View style={{ paddingHorizontal: t.space.sm, paddingTop: t.space.sm, paddingBottom: t.space.xs, gap: 2 }}>
        <View style={{ flexDirection: 'row' }}>
          <Pressable onPress={() => { haptic.select(); setMealOpen(true); }} accessibilityRole="button"
            accessibilityLabel={`Meal: ${mealLabel(meal)}, ${dayInSentence(date)}${planning ? ', planned' : ''}`} accessibilityHint="Change the meal or the day"
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: t.sizes.touch, paddingHorizontal: t.space.sm, borderRadius: t.radii.button, flexShrink: 1 }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
            {planning || otherDay ? <CalendarClock size={18} strokeWidth={2} color={t.colors.primary} /> : null}
            <AppText variant="bodyStrong" tone={planning || otherDay ? 'primary' : 'default'} style={{ flexShrink: 1 }}>{day} · {mealLabel(meal)}</AppText>
            <ChevronDown size={18} strokeWidth={2} color={t.colors.textSecondary} />
          </Pressable>
        </View>
        {planning ? <AppText variant="caption" tone="secondary" style={{ paddingHorizontal: t.space.sm }}>Planned, not logged as eaten</AppText> : null}
      </View>

      <View>
        {items.map((item) => (
          <ReviewRow key={item.key} item={item} onPress={() => { haptic.select(); setEditing(item.key); }} onToggleIncluded={() => update(setIncluded(item, !item.included))}
            onSwitchPreparation={() => { const i = otherPreparationIndex(item); if (i >= 0) { haptic.select(); update(selectMatch(item, i)); } }} />
        ))}
        {!items.length ? <AppText variant="secondary" tone="secondary" style={{ paddingHorizontal: t.space.lg, paddingVertical: t.space.md }}>No foods left. Add one, or tell me what you had.</AppText> : null}
      </View>

      <View style={{ borderTopWidth: 1, borderTopColor: t.colors.border, padding: t.space.lg, gap: t.space.md }}>
        {/* The draft's total: clearly not logged yet, so it can't be mistaken for today's total. */}
        <View style={{ gap: 2 }} accessible accessibilityLabel={`${blocked.length ? 'At least ' : ''}${r0(sum.calories)} calories in this meal, not ${planning ? 'planned' : 'logged'} yet`}>
          <AppText variant="label" tone="secondary">This meal · not {planning ? 'planned' : 'logged'} yet</AppText>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <AppText variant="display" numeric>{blocked.length ? '≥ ' : ''}{r0(sum.calories)}</AppText>
            <AppText variant="bodyStrong" tone="secondary">kcal</AppText>
          </View>
        </View>
        <MacroSummary protein={sum.protein} carbs={sum.carbs} fat={sum.fat} />
        {blocked.length ? (
          <View style={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start' }} accessibilityLiveRegion="polite">
            <CircleAlert size={18} strokeWidth={2} color={t.colors.warning} />
            <AppText variant="secondary" tone="secondary" style={{ flex: 1 }}>
              {blocked.length === 1 ? `Choose ${!selectedMatch(blocked[0]) ? 'a food' : 'an amount'} for “${blocked[0].group.foodQuery}”, or exclude it.` : `${blocked.length} selected foods need a food or an amount.`}
            </AppText>
          </View>
        ) : null}
        {adding ? <AddFoodSearch onCancel={() => setAdding(false)} onPick={(food) => {
          const next = addFood(items, food);
          setItems(next);
          setAdding(false);
          setEditing(next[next.length - 1].key);
        }} /> : null}
        {error ? <AppText variant="secondary" tone="error" accessibilityLiveRegion="polite">{error}</AppText> : null}
        {/* Wraps to two lines on narrow phones or large text rather than squeezing the labels. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
          {!adding ? <SecondaryButton label="Add food" icon={Plus} onPress={() => setAdding(true)} style={{ flexGrow: 1, flexBasis: 140 }} /> : null}
          <PrimaryButton
            label={commitLabel(items, planning)}
            icon={planning ? CalendarClock : Check}
            disabled={included.length === 0 || blocked.length > 0}
            loading={busy}
            onPress={commit}
            style={{ flexGrow: 2, flexBasis: 180 }}
          />
        </View>
      </View>

      <FoodEditSheet item={editingItem} onChange={update} onClose={() => setEditing(null)} />
      <BottomSheet visible={mealOpen} onClose={() => setMealOpen(false)} title="Meal and day"
        footer={<PrimaryButton label="Done" onPress={() => setMealOpen(false)} fullWidth />}>
        <MealDayPicker meal={meal} date={date} planning={planning} auto={!mealChosen}
          onMeal={chooseMeal} onDate={setDate} />
      </BottomSheet>
    </AppCard>
  );
}

function ReviewRow({ item, onPress, onToggleIncluded, onSwitchPreparation }: { item: DraftItem; onPress: () => void; onToggleIncluded: () => void; onSwitchPreparation: () => void }) {
  const t = useTheme();
  const recipe = isRecipe(item) ? item.recipe : null;
  const m = recipe ? undefined : selectedMatch(item);
  const p = preview(item);
  const name = recipe ? recipe.summary.name : m ? friendlyFoodName(m.food.name) : item.group.foodQuery;
  const status = recipe ? (recipe.assumed ? { label: 'Check servings', tone: 'neutral' as const } : null)
    : !m ? { label: 'No match', tone: 'warning' as const }
    : item.grams == null ? { label: 'Needs amount', tone: 'warning' as const }
    : m.confidence < 0.5 ? { label: 'Check match', tone: 'warning' as const }
    : item.status === 'Assumed' ? { label: 'Assumed amount', tone: 'neutral' as const }
    : null;

  const prep = m?.preparation;
  const otherIndex = otherPreparationIndex(item);
  const switchLabel = prep?.otherState === 'Cooked' ? 'Use cooked instead' : prep?.otherState === 'Raw' ? 'Use raw instead' : 'Switch version';

  return (
    <View style={{ borderTopWidth: 1, borderTopColor: t.colors.border, flexDirection: 'row', alignItems: 'center', paddingLeft: t.space.xs }}>
      {/* Icon-only checkbox (48 dp target): the state also shows as a struck-through, muted name, never by color alone. */}
      <Pressable onPress={onToggleIncluded} accessibilityRole="checkbox" accessibilityState={{ checked: item.included }}
        accessibilityLabel={`Include ${name}`}
        accessibilityHint={item.included ? 'Leaves this food out of the meal' : 'Adds this food back to the meal'}
        hitSlop={4}
        style={({ pressed }) => [{ width: t.sizes.touch, minHeight: t.sizes.touch, alignItems: 'center', justifyContent: 'center', borderRadius: t.radii.button }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
        {item.included ? <SquareCheck size={22} strokeWidth={2} color={t.colors.primary} /> : <Square size={22} strokeWidth={2} color={t.colors.textMuted} />}
      </Pressable>
      <View style={{ flex: 1 }}>
        <Pressable onPress={onPress} accessibilityRole="button"
          accessibilityLabel={`${name}${recipe ? ', your recipe' : ''}${item.added ? ', just added' : ''}, ${recipe ? servingsText(recipe.servings) : item.amountLabel ?? 'no amount'}, ${p ? `${r0(p.calories)} calories` : 'calories unknown'}, ${item.included ? 'included' : 'excluded'}${status ? `, ${status.label}` : ''}`}
          accessibilityHint="Change the match or the amount"
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, minHeight: 64, paddingVertical: t.space.sm, paddingLeft: t.space.xs, paddingRight: t.space.lg }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="body" tone={item.included ? 'default' : 'muted'} style={!item.included ? { textDecorationLine: 'line-through' } : undefined} numberOfLines={2}>{name}</AppText>
            <AppText variant="secondary" tone="secondary" numberOfLines={1}>
              {recipe ? servingsText(recipe.servings)
                : !m ? 'No food found. Tap to search.'
                : <>{item.amountLabel ?? 'Choose amount'}{item.grams != null && !/\bg$/.test(item.amountLabel ?? '') ? ` · ${r0(item.grams)} g` : ''}</>}
            </AppText>
            {recipe ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <ChefHat size={14} strokeWidth={2} color={t.colors.textMuted} />
                <AppText variant="caption" tone="muted">Your recipe</AppText>
              </View>
            ) : null}
            {m && usdaRestaurantShort(m.food) ? <AppText variant="caption" tone="muted" numberOfLines={1}>{m.food.usdaRestaurant === 'chain' ? `${usdaRestaurantShort(m.food)}: menu may have changed` : 'USDA estimate for a typical restaurant item'}</AppText> : null}
            {status || item.added ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.xs, marginTop: 2 }}>
                {item.added ? <Badge label="Just added" tone="primary" /> : null}
                {status ? <Badge label={status.label} tone={status.tone} /> : null}
              </View>
            ) : null}
          </View>
          <AppText variant="bodyStrong" numeric>{p ? r0(p.calories) : '—'}</AppText>
          <ChevronRight size={18} strokeWidth={1.8} color={t.colors.textMuted} />
        </Pressable>
        {prep?.note ? (
          <View style={{ paddingLeft: t.space.xs, paddingRight: t.space.lg, paddingBottom: t.space.sm, gap: 2 }}>
            <AppText variant="caption" tone="secondary">{prep.note}</AppText>
            {otherIndex >= 0 ? <View style={{ flexDirection: 'row' }}><TextButton label={switchLabel} onPress={onSwitchPreparation} /></View> : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Change the match or the amount for one food. Changes apply as you make them, so closing never loses them. */
function FoodEditSheet({ item, onChange, onClose }: { item: DraftItem | null; onChange: (i: DraftItem) => void; onClose: () => void }) {
  const t = useTheme();
  const [last, setLast] = useState(item);
  if (item && item !== last) setLast(item);
  const it = item ?? last;
  if (!it) return null;

  const recipe = isRecipe(it) ? it.recipe : null;
  const m = recipe ? undefined : selectedMatch(it);
  const p = preview(it);

  return (
    <BottomSheet visible={!!item} onClose={onClose} title={recipe ? recipe.summary.name : m ? friendlyFoodName(m.food.name) : `“${it.group.foodQuery}”`}
      footer={<>
        <PrimaryButton label="Done" onPress={onClose} fullWidth />
        <SecondaryButton label={it.included ? 'Exclude from this meal' : 'Include in this meal'} icon={it.included ? CircleMinus : SquareCheck} tone={it.included ? 'danger' : 'default'} fullWidth onPress={() => { onChange(setIncluded(it, !it.included)); onClose(); }} />
      </>}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: t.space.lg, paddingBottom: t.space.sm }} keyboardShouldPersistTaps="handled">
        <AppText variant="secondary" tone="muted">You said “{it.group.text}”</AppText>

        {recipe ? <ServingsEditor key={`${it.key}:recipe`} item={it} onChange={onChange} /> : null}
        {recipe ? <AppText variant="secondary" tone="secondary" numeric>{p ? `${r0(p.calories)} kcal` : ''}</AppText> : null}
        {m ? <AmountEditor key={`${it.key}:${it.matchIndex}`} item={it} food={m.food} onChange={onChange} /> : null}
        {m ? (
          <AppText variant="secondary" tone="secondary" numeric>
            {it.grams != null ? `${r0(it.grams)} g · ${p ? r0(p.calories) : '—'} kcal` : 'Choose an amount to see calories'}
          </AppText>
        ) : null}

        <View style={{ gap: t.space.xs }}>
          <AppText variant="label" tone="secondary">{it.group.matches.length || it.recipe ? 'Match' : 'No food matched what you said'}</AppText>
          {it.recipe ? (() => {
            const selected = !!recipe;
            const own = it.recipe.summary;
            return (
              <Pressable onPress={() => { haptic.select(); onChange(chooseRecipe(it)); }}
                accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={`Your recipe ${own.name}, ${r0(own.perServing.calories)} calories per serving`}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, minHeight: 52, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderRadius: t.radii.button, borderWidth: 1, borderColor: selected ? t.colors.primary : t.colors.border },
                  selected && { backgroundColor: t.colors.primaryLight }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="body" numberOfLines={2} style={selected ? { color: t.colors.text } : undefined}>{own.name}</AppText>
                  <AppText variant="caption" tone="muted" numeric>Your recipe · {r0(own.perServing.calories)} kcal per serving</AppText>
                </View>
                {selected ? <Check size={20} strokeWidth={2.2} color={t.colors.primary} /> : null}
              </Pressable>
            );
          })() : null}
          {it.group.matches.slice(0, 5).map((match, i) => {
            const selected = !recipe && i === it.matchIndex;
            return (
              <Pressable key={`${match.food.id}-${i}`} onPress={() => { haptic.select(); onChange(selectMatch(it, i)); }}
                accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={`${match.food.name}, ${caloriesText(match.food)}`}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, minHeight: 52, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderRadius: t.radii.button, borderWidth: 1, borderColor: selected ? t.colors.primary : t.colors.border },
                  selected && { backgroundColor: t.colors.primaryLight }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="body" numberOfLines={2} style={selected ? { color: t.colors.text } : undefined}>{match.food.name}{match.food.brand ? ` · ${match.food.brand}` : ''}</AppText>
                  <AppText variant="caption" tone="muted" numeric>
                    {caloriesText(match.food)}{usdaRestaurantShort(match.food) ? ` · ${usdaRestaurantShort(match.food)}` : match.food.quality === 'Verified' ? ' · USDA verified' : ''}{match.confidence < 0.5 ? ' · weak match' : ''}
                  </AppText>
                </View>
                {selected ? <Check size={20} strokeWidth={2.2} color={t.colors.primary} /> : null}
              </Pressable>
            );
          })}
          <AppText variant="label" tone="secondary" style={{ marginTop: t.space.sm }}>Replace this match</AppText>
          <OtherFoodSearch initial={it.group.foodQuery} onPick={(food) => { haptic.select(); onChange(withPickedFood(it, food)); }} />
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

function OtherFoodSearch({ initial, onPick }: { initial: string; onPick: (f: Food) => void }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(initial);
  const results = useFoodSearch(useDebounced(open ? text.trim() : '', SEARCH_PAUSE_MS));
  if (!open) return <TextButton label="Search for another food" tone="secondary" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: t.space.xs, marginTop: t.space.xs }}>
      <SearchField value={text} onChangeText={setText} onClear={() => setText('')} placeholder="Search foods" autoFocus accessibilityLabel="Search for another food" />
      {results.isFetching ? <AppText variant="caption" tone="muted">Searching…</AppText> : null}
      {(results.data ?? []).slice(0, 6).map((f) => (
        <Pressable key={f.id} onPress={() => { onPick(f); setOpen(false); }} accessibilityRole="button" accessibilityLabel={`Replace with ${f.name}`}
          style={({ pressed }) => [{ minHeight: 48, justifyContent: 'center', paddingHorizontal: t.space.md, paddingVertical: t.space.xs, borderRadius: t.radii.button }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
          <AppText variant="body" numberOfLines={2}>{f.name}{f.brand ? ` · ${f.brand}` : ''}</AppText>
          <AppText variant="caption" tone="muted" numeric>{caloriesText(f)}</AppText>
        </Pressable>
      ))}
    </View>
  );
}

function AddFoodSearch({ onPick, onCancel }: { onPick: (f: Food) => void; onCancel: () => void }) {
  const t = useTheme();
  const [text, setText] = useState('');
  const results = useFoodSearch(useDebounced(text.trim(), SEARCH_PAUSE_MS));
  return (
    <View style={{ gap: t.space.xs }}>
      <AppText variant="label" tone="secondary">Add another food</AppText>
      <SearchField value={text} onChangeText={setText} onClear={() => setText('')} placeholder="Search foods to add" autoFocus accessibilityLabel="Search foods to add" />
      {results.isFetching ? <AppText variant="caption" tone="muted">Searching…</AppText> : null}
      {(results.data ?? []).slice(0, 6).map((f) => (
        <Pressable key={f.id} onPress={() => onPick(f)} accessibilityRole="button" accessibilityLabel={`Add ${f.name}`}
          style={({ pressed }) => [{ minHeight: 48, justifyContent: 'center', paddingHorizontal: t.space.md, paddingVertical: t.space.xs, borderRadius: t.radii.button }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
          <AppText variant="body" numberOfLines={2}>{f.name}{f.brand ? ` · ${f.brand}` : ''}</AppText>
          <AppText variant="caption" tone="muted" numeric>{caloriesText(f)}</AppText>
        </Pressable>
      ))}
      <TextButton label="Cancel adding food" tone="secondary" onPress={onCancel} />
    </View>
  );
}

const servingsText = (n: number) => `${roundAmount(n)} ${Math.abs(n - 1) < 1e-9 ? 'serving' : 'servings'}`;

const SERVING: Measure = { unit: 'serving', label: 'serving', plural: 'servings', base: 1, kind: 'Count', countable: true };

/** Servings of your recipe, with the same picker as everywhere else. */
function ServingsEditor({ item, onChange }: { item: DraftItem; onChange: (i: DraftItem) => void }) {
  const [value, setValue] = useState<QuantityValue>(() => ({ unit: 'serving', text: formatQuantity(item.recipe?.servings ?? 1) }));
  const q = parseQuantity(value.text);
  return <QuantityPicker measures={[SERVING]} value={value} baseUnit="serving"
    onChange={(v) => { setValue(v); const n = parseQuantity(v.text); if (n !== null && n > 0) onChange(setRecipeServings(item, roundAmount(n))); }}
    error={value.text.trim() && (q === null || q <= 0) ? 'Enter servings, like 1, 1.5 or 1/2.' : null} />;
}

/** Amount in one of the measures the server says this food supports, using the same picker as logging and editing. */
function AmountEditor({ item, food, onChange }: { item: DraftItem; food: Food; onChange: (i: DraftItem) => void }) {
  const measures: Measure[] = food.measures ?? [];
  const base = food.baseUnit ?? 'g';
  // Start on the measure you said if this food has it, else its first one; the amount keeps the same weight.
  const said = (item.amountLabel ?? '').replace(/^[\d.,/ ]+\s*/, '');
  const [value, setValue] = useState<QuantityValue>(() => {
    const m = matchMeasure(measures, said) ?? measures[0];
    return { unit: m?.unit ?? base, text: item.grams != null && m && m.base > 0 ? formatQuantity(item.grams / m.base) : '' };
  });
  const change = (v: QuantityValue) => {
    setValue(v);
    const q = parseQuantity(v.text);
    const m = matchMeasure(measures, v.unit);
    if (q !== null && q > 0 && m) onChange(setAmount(item, roundAmount(q), { label: Math.abs(q - 1) < 1e-9 ? m.label : m.plural, grams: m.base, unit: m.unit }));
    else onChange(clearAmount(item)); // an empty or invalid amount can't be logged with the old one
  };
  const q = parseQuantity(value.text);
  return <QuantityPicker measures={measures} value={value} onChange={change} baseUnit={base}
    error={value.text.trim() && (q === null || q <= 0) ? 'Enter an amount, like 12, 0.5 or 1/2.' : null} />;
}
