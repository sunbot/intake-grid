import { useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { SEARCH_PAUSE_MS, useDebounced } from '@/lib/useDebounced';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useFoodSearch, useLogFoods, usePlanMutations } from '@/api/hooks';
import type { AssistantResponse, Food, Measure } from '@/api/types';
import { QuantityPicker, type QuantityValue } from '@/features/quantity/QuantityPicker';
import { formatQuantity, matchMeasure, parseQuantity, roundAmount } from '@/features/quantity/quantity';
import { AppCard, AppText, Badge, BottomSheet, IconButton, PrimaryButton, SearchField, SecondaryButton, TextButton, useSnackbar } from '@/components/ds';
import { CalendarClock, ChefHat, Check, ChevronDown, ChevronRight, CircleAlert, CircleMinus, Plus, Square, SquareCheck, Trash2, Undo2 } from '@/components/ds/icons';
import { MacroSummary } from './MacroSummary';
import { MealDayPicker, mealLabel } from './MealDayPicker';
import { LAST, draftCommand, findRows, findTarget } from './followUp';
import { friendlyFoodName } from '@/lib/foodName';
import { addDays, dayInSentence, dayLabel, mealForNow, today, type Meal } from '@/lib/format';
import type { Card, Saved, Snapshot } from './session';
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

/** The draft a new card starts with: the server's best matches, the meal you named or the one for the time of day. */
export function initialDraft(r: AssistantResponse): Snapshot {
  const planning = r.intent === 'PlanMeal';
  return { items: draftFrom(r.foodMatches), meal: (r.meal as Meal | null) ?? (planning ? 'Dinner' : mealForNow()), date: r.date, mealChosen: !!r.meal };
}

/** A new card from a response. */
export function newCard(id: number, r: AssistantResponse): Card {
  return { id, response: r, planning: r.intent === 'PlanMeal', draft: initialDraft(r), anchor: id, submitKey: newSubmitKey(), saved: null };
}

/** "adding eggs and toast": how a step is named in Undo's label and replies. */
export const addingLabel = (r: AssistantResponse) => `adding ${list(r.foodMatches.map((g) => lower(said(g)).replace(/^(an?|the|some)\s+/i, '')))}`;

/**
 * A follow-up's foods added to the open card ("and an apple"), with the short reply. Null when it should get its own card
 * (see `canJoin`).
 */
export function joinCard(card: Card, next: AssistantResponse, keyPrefix: string): { after: Snapshot; label: string; reply: string } | null {
  const d = card.draft;
  if (!canJoin({ planning: card.planning, date: d.date, meal: d.meal, saved: !!card.saved }, next)) return null;
  const items = appendGroups(d.items, next.foodMatches, keyPrefix);
  return { after: { ...d, items, mealChosen: d.mealChosen || !!next.meal }, label: addingLabel(next), reply: `Added ${list(next.foodMatches.map(said))}. ${soFar(items)}` };
}

/**
 * A spoken or typed correction to the open card ("make that one ounce", "remove the apple", "for lunch"), worked out on the
 * phone. `after` is missing when nothing changes (the reply says why). Null when it isn't a correction to this card.
 */
export function applyCommand(card: Card, text: string): { after?: Snapshot; label?: string; reply: string } | null {
  const cmd = draftCommand(text);
  if (!cmd || card.saved) return null;
  const d = card.draft;
  if (cmd.kind === 'meal') return { after: { ...d, meal: cmd.meal, mealChosen: true }, label: `moving to ${mealLabel(cmd.meal).toLowerCase()}`, reply: `Moved to ${mealLabel(cmd.meal).toLowerCase()}.` };
  if (cmd.kind === 'day') {
    const day = addDays(today(), cmd.offset);
    if (card.planning && day < today()) return { reply: 'Plans are for today or later. To log it as eaten, ask again without “plan”.' };
    return { after: { ...d, date: day }, label: `moving to ${dayInSentence(day)}`, reply: `Moved to ${dayInSentence(day)}.` };
  }
  const found = findTarget(cmd, rowsFor(d.items), lastAddedKey(d.items));
  if ('conflict' in found) {
    // Two foods named for one amount ("change the chicken to 4 oz of collards"): ask, rather than pick one.
    const [a, b] = found.conflict;
    const amount = cmd.kind === 'amount' ? [String(cmd.amount), cmd.unit].filter(Boolean).join(' ') : 'that';
    return { reply: `You named the ${a} and the ${b}. Which one should be ${amount}? Say “make the ${a} ${amount}”, or tap it on the card.` };
  }
  const keys = found.keys;
  if (!keys.length) return null;   // not on this card: Ask handles it (it may be about your diary)
  if (keys.length > 1 && cmd.target !== LAST) {
    // A name that fits more than one food: ask, rather than guess which one ("the chicken": thighs or breast?).
    // Named as you said them ("chicken thighs or chicken breast"); USDA names only if those are the same.
    const rows = d.items.filter((i) => keys.includes(i.key));
    const said = rows.map((i) => (isRecipe(i) ? lower(rowName(i)) : i.group.foodQuery.trim().toLowerCase()));
    const names = new Set(said).size === said.length && said.every(Boolean) ? said : rows.map((i) => lower(rowName(i)));
    return { reply: `Which ${cmd.target} do you mean: ${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}? Say its full name, or tap it on the card.` };
  }
  if (cmd.kind === 'remove') {
    const removed = d.items.filter((i) => keys.includes(i.key));
    const rest = d.items.filter((i) => !keys.includes(i.key));
    const names = list(removed.map((i) => lower(rowName(i))));
    return { after: { ...d, items: rest }, label: `removing ${names}`, reply: rest.length ? `Removed ${names}. ${soFar(rest)}` : `Removed ${names}. Nothing is left to log.` };
  }
  const target = d.items.find((i) => i.key === keys[keys.length - 1])!;
  const next = sayAmount(target, cmd.amount, cmd.unit, matchMeasure);
  if (!next) return { reply: `I can't measure ${lower(rowName(target))} in ${cmd.unit ?? 'that'}. Tap it on the card to choose an amount.` };
  const items = replaceItem(d.items, next);
  const to = isRecipe(next) ? servingsText(next.recipe.servings) : next.amountLabel;
  return { after: { ...d, items }, label: `changing ${lower(rowName(next))} to ${to}`, reply: `Changed ${lower(rowName(next))} to ${to}. ${soFar(items)}` };
}

/** The keys of the rows a target names ("the fish", or "that" for the food added last). */
function rowsNamed(items: DraftItem[], target: string): string[] {
  return findRows(target, rowsFor(items), lastAddedKey(items));
}

const rowsFor = (items: DraftItem[]) => items.map((i) => ({ key: i.key, names: rowNames(i) }));
const lastAddedKey = (items: DraftItem[]) => [...items].reverse().find((i) => i.added)?.key ?? null;

/** A correction aimed at food on a card that's already logged ("make the fish two ounces" after Log): never applied here. */
export function aimsAtSaved(card: Card, text: string): boolean {
  const cmd = draftCommand(text);
  return !!card.saved && !!cmd && (cmd.kind === 'remove' || cmd.kind === 'amount') && rowsNamed(card.draft.items, cmd.target).length > 0;
}

/** Lets the Ask screen open this card's meal and day sheet (from the voice options). */
export type ReviewHandle = { openMealDay: () => void };

/**
 * One review for everything the assistant found: each food with its USDA match, amount and calories, combined totals, a
 * meal and day, and a single Log N foods (or Plan N foods). Nothing is saved until you tap it, and everything is saved
 * together or not at all. Planned food goes to the plan endpoints and is never counted as eaten.
 *
 * The draft itself lives in the Ask session (`session.ts`), so it can move under the latest reply and be undone. Changes
 * made in a sheet show at once (`onLive`) and become one undo step when the sheet closes (`onRecord`).
 */
export function ReviewCard({ card, undoLabel, onChange, onLive, onRecord, onUndo, onSaved, onBusy, ref }: {
  card: Card;
  /** The latest step, when it belongs to this card: shows Undo in the header. */
  undoLabel: string | null;
  onChange: (after: Snapshot, label: string) => void;
  /** A change made in a sheet, from the draft as it is now. */
  onLive: (f: (now: Snapshot) => Snapshot) => void;
  /** The sheet closed: record everything since `before` as one step, named from the draft as it is now. */
  onRecord: (before: Snapshot, label: (now: Snapshot) => string) => void;
  onUndo: () => void;
  onSaved: (saved: Saved) => void;
  onBusy: (busy: boolean) => void;
  ref?: Ref<ReviewHandle>;
}) {
  const t = useTheme();
  const snackbar = useSnackbar();
  const { planning, draft } = card;
  const { items, meal, date } = draft;
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logFoods = useLogFoods();
  const plan = usePlanMutations();
  const submitting = useRef(false);
  // The draft when a sheet opened: what its changes are recorded against when it closes.
  const sheetBefore = useRef<Snapshot | null>(null);

  const sum = useMemo(() => totals(items), [items]);
  const blocked = blockers(items);
  const included = items.filter((i) => i.included);
  const busy = logFoods.isPending || plan.addFoods.isPending;
  const when = date === today() ? 'today' : dayLabel(date).split(',')[0];
  // A log for another day ("last night", "2 days ago") says so, so it can't look like it's going on today.
  const otherDay = !planning && date !== today();
  const editingItem = items.find((i) => i.key === editing) ?? null;

  const [mealOpen, setMealOpen] = useState(false);
  useImperativeHandle(ref, () => ({ openMealDay: () => { if (!busy) { sheetBefore.current = draft; setMealOpen(true); } } }), [busy, draft]);

  const openEditor = (key: string) => { sheetBefore.current = draft; setEditing(key); };
  const closeEditor = (label?: string) => {
    const before = sheetBefore.current;
    const name = editingItem ? lower(rowName(editingItem)) : 'a food';
    setEditing(null);
    sheetBefore.current = null;
    if (before) onRecord(before, () => label ?? `changing ${name}`);
  };
  const closeMealDay = () => {
    const before = sheetBefore.current;
    setMealOpen(false);
    sheetBefore.current = null;
    if (before) onRecord(before, (now) => (now.date !== before.date ? `moving to ${dayInSentence(now.date)}` : `moving to ${mealLabel(now.meal).toLowerCase()}`));
  };
  const removeEditing = () => {
    if (!editingItem) return;
    const name = rowName(editingItem);
    const key = editingItem.key;
    onLive((now) => ({ ...now, items: now.items.filter((i) => i.key !== key) }));
    closeEditor(`removing ${lower(name)}`);
    snackbar({ message: `${name.replace(/ \(unspecified\)$/, '')} removed.`, actionLabel: 'Undo', onAction: onUndo });
  };

  const commit = async () => {
    if (submitting.current || !included.length || blocked.length) return;
    submitting.current = true;
    onBusy(true);
    setError(null);
    try {
      const body = { date, meal, items: toRequest(items), key: card.submitKey };
      const recipes = recipesToLog(items);
      // Your recipes go in the same request as the foods, so everything is saved together or nothing is.
      const withRecipes = recipes.length ? { ...body, recipes } : body;
      const ids = planning ? (await plan.addFoods.mutateAsync(withRecipes)).map((e) => e.id)
        : (await logFoods.mutateAsync(withRecipes)).map((e) => e.id);
      haptic.success();
      onSaved({ ids, calories: sum.calories, foods: included.length, meal, date });
      // Logged food is changed in Today, never from Ask, so there's no Undo here.
      snackbar({ message: planning ? `Planned ${ids.length} ${ids.length === 1 ? 'item' : 'items'} for ${when}` : `Logged ${ids.length} ${ids.length === 1 ? 'item' : 'items'} to ${mealLabel(meal).toLowerCase()}${otherDay ? ` on ${dayInSentence(date)}` : ''}` });
    } catch (e) {
      // Nothing was saved: the server saves all foods together or none. The draft and its history are kept.
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      submitting.current = false;
      onBusy(false);
    }
  };

  if (card.saved) return <Receipt card={card} />;

  const day = dayLabel(date).split(',')[0];
  return (
    <AppCard padded={false}>
      {/* The meal and day in one compact line; why the meal was picked is explained in the sheet only. Undo sits beside it. */}
      <View style={{ paddingHorizontal: t.space.sm, paddingTop: t.space.sm, paddingBottom: t.space.xs, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable onPress={() => { haptic.select(); sheetBefore.current = draft; setMealOpen(true); }} accessibilityRole="button" disabled={busy}
            accessibilityLabel={`Meal: ${mealLabel(meal)}, ${dayInSentence(date)}${planning ? ', planned' : ''}`} accessibilityHint="Change the meal or the day"
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: t.sizes.touch, paddingHorizontal: t.space.sm, borderRadius: t.radii.button, flexShrink: 1 }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
            {planning || otherDay ? <CalendarClock size={18} strokeWidth={2} color={t.colors.primary} /> : null}
            <AppText variant="bodyStrong" tone={planning || otherDay ? 'primary' : 'default'} style={{ flexShrink: 1 }}>{day} · {mealLabel(meal)}</AppText>
            <ChevronDown size={18} strokeWidth={2} color={t.colors.textSecondary} />
          </Pressable>
          <View style={{ flex: 1 }} />
          {undoLabel ? <IconButton icon={Undo2} label={`Undo ${undoLabel}`} onPress={onUndo} disabled={busy} /> : null}
        </View>
        {planning ? <AppText variant="caption" tone="secondary" style={{ paddingHorizontal: t.space.sm }}>Planned, not logged as eaten</AppText> : null}
      </View>

      <View>
        {items.map((item) => (
          <ReviewRow key={item.key} item={item} onPress={() => { haptic.select(); openEditor(item.key); }}
            onToggleIncluded={() => onChange({ ...draft, items: replaceItem(items, setIncluded(item, !item.included)) }, `${item.included ? 'excluding' : 'including'} ${lower(rowName(item))}`)}
            onSwitchPreparation={() => { const i = otherPreparationIndex(item); if (i >= 0) { haptic.select(); onChange({ ...draft, items: replaceItem(items, selectMatch(item, i)) }, `switching ${lower(rowName(item))}`); } }} />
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
        ) : items.length && !included.length ? (
          <AppText variant="secondary" tone="secondary" accessibilityLiveRegion="polite">Select at least one food to {planning ? 'plan' : 'log'}.</AppText>
        ) : null}
        {adding ? <AddFoodSearch onCancel={() => setAdding(false)} onPick={(food) => {
          const next = addFood(items, food);
          onChange({ ...draft, items: next }, `adding ${lower(friendlyFoodName(food.name))}`);
          setAdding(false);
          sheetBefore.current = { ...draft, items: next };
          setEditing(next[next.length - 1].key);
        }} /> : null}
        {error ? <AppText variant="secondary" tone="error" accessibilityLiveRegion="polite">{error}</AppText> : null}
        {/* Wraps to two lines on narrow phones or large text rather than squeezing the labels. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
          {!adding ? <SecondaryButton label="Add food" icon={Plus} onPress={() => setAdding(true)} disabled={busy} style={{ flexGrow: 1, flexBasis: 140 }} /> : null}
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

      <FoodEditSheet item={editingItem} onChange={(next) => onLive((now) => ({ ...now, items: replaceItem(now.items, next) }))}
        onClose={() => closeEditor()} onRemove={removeEditing} />
      <BottomSheet visible={mealOpen} onClose={closeMealDay} title="Meal and day"
        footer={<PrimaryButton label="Done" onPress={closeMealDay} fullWidth />}>
        <MealDayPicker meal={meal} date={date} planning={planning} auto={!draft.mealChosen}
          onMeal={(m) => onLive((now) => ({ ...now, meal: m, mealChosen: true }))} onDate={(d) => onLive((now) => ({ ...now, date: d }))} />
      </BottomSheet>
    </AppCard>
  );
}

/**
 * A logged (or planned) meal, folded to one line: "Logged to Lunch · 151 kcal", "2 foods · Today". Opens that day in
 * Today (or the week for a plan). The saved food can't be edited from here.
 */
export function Receipt({ card }: { card: Card }) {
  const t = useTheme();
  const s = card.saved!;
  const kcal = r0(s.calories);
  const foods = `${s.foods} ${s.foods === 1 ? 'food' : 'foods'}`;
  const day = s.date === today() ? 'Today' : dayLabel(s.date).split(',')[0];
  const title = `${card.planning ? 'Planned for' : 'Logged to'} ${mealLabel(s.meal)} · ${kcal} kcal`;
  return (
    <Pressable onPress={() => router.push(card.planning ? '/plan' : { pathname: '/', params: { date: s.date } })} accessibilityRole="button"
      accessibilityLabel={`${mealLabel(s.meal)} ${card.planning ? 'planned' : 'logged'}, ${kcal} calories, ${foods}, ${day}. View in ${card.planning ? 'Week' : 'Today'}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, minHeight: 64, padding: t.space.md, borderRadius: t.radii.card, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
      <Check size={20} strokeWidth={2.2} color={t.colors.success} />
      <View style={{ flex: 1, gap: 2 }} accessibilityLiveRegion="polite">
        <AppText variant="bodyStrong">{title}</AppText>
        <AppText variant="secondary" tone="secondary">{foods} · {day}</AppText>
      </View>
      <ChevronRight size={18} strokeWidth={1.8} color={t.colors.textMuted} />
    </Pressable>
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
      <Pressable onPress={onToggleIncluded} accessibilityRole="checkbox" accessibilityState={{ checked: item.included }} aria-checked={item.included}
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
function FoodEditSheet({ item, onChange, onClose, onRemove }: { item: DraftItem | null; onChange: (i: DraftItem) => void; onClose: () => void; onRemove: () => void }) {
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
        <SecondaryButton label="Remove food" icon={Trash2} tone="danger" fullWidth accessibilityLabel={`Remove ${friendlyFoodName(recipe ? recipe.summary.name : m ? m.food.name : it.group.foodQuery)} from draft`} onPress={onRemove} />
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
