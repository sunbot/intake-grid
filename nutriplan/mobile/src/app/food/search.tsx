import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { addBrandedFood, useBrandedSearch, useFoodSearch, useRecipes } from '@/api/hooks';
import type { BrandedFood } from '@/api/types';
import { AppText, EmptyState, NO_WEB_OUTLINE, SecondaryButton, Skeleton, TextButton } from '@/components/ds';
import { ChefHat, ChevronDown, ChevronUp, PenLine, ScanBarcode, Search, Utensils } from '@/components/ds/icons';
import { VoiceButton } from '@/components/VoiceButton';
import { FoodResultRow } from '@/features/foods/FoodResultRow';
import { brandedNotice, brandedRow, localRow, packagedFirst, recipeMatches, recipeRow, recipeSection, withoutSaved } from '@/features/foods/foodRows';
import { SEARCH_PAUSE_MS, useDebounced } from '@/lib/useDebounced';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Type or speak a food or one of your recipes. Your foods and USDA's generic foods come first, immediately; your recipes
 * wait in one compact row below them ("Your recipes · 2 match", tap to open; open by themselves when nothing else matched);
 * packaged products from USDA's branded
 * database load in their own section once you pause typing, so the list never reshuffles under your finger and a slow
 * or unavailable USDA never blocks your own foods.
 */
export default function FoodSearch() {
  const t = useTheme();
  const params = useLocalSearchParams<{ date: string; meal: string; mode: string; recipeId?: string }>();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const settled = useDebounced(text, 500);
  const localText = useDebounced(text, SEARCH_PAUSE_MS);
  const local = useFoodSearch(localText);
  // Still typing (a search is about to start): don't claim "no matches" from older results.
  const localBusy = local.isFetching || text.trim() !== localText.trim();
  const branded = useBrandedSearch(settled);
  // Choosing an ingredient (for a line, or a new one): by weight, so no per-100 ml branded drinks; never the recipe itself.
  const forRecipe = params.mode === 'ingredient' || params.mode === 'add-ingredient';
  // Your recipes are searched after a short pause, and only once there's something to search for.
  const recipeText = useDebounced(text.trim(), 250);
  const recipeSearch = useRecipes(recipeText, recipeText.length >= 2);
  // In a recipe's ingredient search the recipe itself isn't offered (the server refuses loops either way).
  const recipes = recipeMatches(recipeText.length >= 2 ? recipeSearch.data ?? [] : [], recipeText, forRecipe ? params.recipeId : undefined);
  const RECIPES_SHOWN = 5;
  const [recipesOpen, setRecipesOpen] = useState(false); // you opened the recipes row (stays open while you refine the search)
  const [opening, setOpening] = useState<string | null>(null);
  // A short local list keeps the packaged-products section in view; the rest is one tap away.
  const [showAll, setShowAll] = useState<string | null>(null);
  const LOCAL_SHOWN = 8;
  const [openError, setOpenError] = useState<string | null>(null);
  // Recipe ingredients are matched by weight; drinks labelled per 100 ml can't be, so branded search is for logging and planning.
  const showBranded = !forRecipe;

  const open = (id: string) => router.push({ pathname: '/food/[id]', params: { ...params, id } });
  // The chosen recipe is `id`; in ingredient mode `recipeId` stays the recipe being edited.
  const openRecipe = (id: string) => router.push({ pathname: '/recipe/amount', params: { ...params, id } });
  const openBranded = async (b: BrandedFood) => {
    if (b.localFoodId) return open(b.localFoodId);
    setOpening(b.sourceId);
    setOpenError(null);
    try { open((await addBrandedFood(b.sourceId)).id); }
    catch (e) { setOpenError(e instanceof Error ? e.message : 'Couldn’t open that product.'); }
    finally { setOpening(null); }
  };

  const localFoods = local.data ?? [];
  const brandedFoods = withoutSaved(branded.data?.results ?? [], localFoods);
  const notice = brandedNotice(branded.data?.failure);
  const brandFirst = showBranded && packagedFirst(settled, localFoods, branded.data?.results ?? []);
  const waitingForPause = showBranded && text.trim().length >= 3 && text !== settled;

  // Foods count as "found" once your foods or (when searched) packaged products match; settled once both have answered.
  const othersFound = localFoods.length + (showBranded ? brandedFoods.length : 0);
  const othersSettled = !!local.data && !localBusy && (!showBranded || text.trim().length < 3 || ((!!branded.data || branded.isError) && !branded.isFetching && !waitingForPause));
  const section = recipeSection(recipes, { found: othersFound, settled: othersSettled }, recipesOpen);
  const recipesBlock = section.state === 'none' ? null : section.state === 'collapsed' ? (
    <Pressable onPress={() => setRecipesOpen(true)} accessibilityRole="button" accessibilityState={{ expanded: false }}
      accessibilityLabel={`${section.title}: ${section.preview}. Show your recipes`}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: t.space.md, paddingVertical: t.space.sm, paddingHorizontal: t.space.md, borderRadius: t.radii.card, borderWidth: 1, borderColor: t.colors.border, backgroundColor: t.colors.surface }}>
      <ChefHat size={20} strokeWidth={1.8} color={t.colors.textMuted} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong">{section.title}</AppText>
        <AppText variant="caption" tone="muted" numberOfLines={1}>{section.preview}</AppText>
      </View>
      <ChevronDown size={20} strokeWidth={1.8} color={t.colors.textMuted} />
    </Pressable>
  ) : (
    <View>
      <Pressable onPress={() => setRecipesOpen(false)} accessibilityRole="button" accessibilityState={{ expanded: true }} accessibilityLabel="Your recipes. Tap to hide"
        style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        <AppText variant="label" tone="secondary" accessibilityRole="header" style={{ flex: 1 }}>Your recipes</AppText>
        {othersFound > 0 ? <ChevronUp size={20} strokeWidth={1.8} color={t.colors.textMuted} /> : null}
      </Pressable>
      {(showAll === `r:${text}` ? recipes : recipes.slice(0, RECIPES_SHOWN)).map((r) => <FoodResultRow key={r.id} row={recipeRow(r)} onPress={() => openRecipe(r.id)} />)}
      {showAll !== `r:${text}` && recipes.length > RECIPES_SHOWN ? <TextButton label={`Show ${recipes.length - RECIPES_SHOWN} more recipes`} onPress={() => setShowAll(`r:${text}`)} /> : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <View style={{ padding: t.screenPadding, paddingBottom: t.space.sm, gap: t.space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
          {/* Focus shows as the field's accent border, not the browser's rectangular outline on the input (#84). */}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: t.space.sm, minHeight: 48, paddingHorizontal: t.space.md, borderRadius: t.radii.button,
            backgroundColor: t.colors.surfaceMuted, borderWidth: 1, borderColor: focused ? t.colors.primary : 'transparent' }}>
            <Search size={18} strokeWidth={2} color={t.colors.textMuted} />
            <TextInput value={text} onChangeText={setText} placeholder="Foods, your recipes or brands" placeholderTextColor={t.colors.textMuted}
              autoFocus returnKeyType="search" accessibilityLabel="Search foods and recipes" maxLength={100}
              onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
              style={[t.type.body, { flex: 1, minHeight: 48, color: t.colors.text }, NO_WEB_OUTLINE]} />
          </View>
          <VoiceButton onText={setText} onFinal={setText} />
        </View>
        <View style={{ flexDirection: 'row', gap: t.space.sm }}>
          <SecondaryButton label="Scan barcode" icon={ScanBarcode} onPress={() => router.replace({ pathname: '/scan', params })} style={{ flex: 1 }} />
          <SecondaryButton label="From label" icon={PenLine} onPress={() => router.push({ pathname: '/custom-food', params })} style={{ flex: 1 }} />
        </View>
        {/* Restaurant items are counted per item with no weight, so they're for logging and planning, never recipes. */}
        {!forRecipe ? <TextButton label="Ate out? Add a restaurant item" icon={Utensils} tone="secondary" onPress={() => router.push({ pathname: '/custom-food', params: { ...params, kind: 'restaurant' } })} /> : null}
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: t.screenPadding, paddingBottom: t.space.huge, gap: t.space.lg }}>
        {/* Brand searches that your foods don't cover show packaged products first; everything else, your foods first. */}
        {brandFirst ? <>
        {showBranded && text.trim().length >= 3 ? (
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingVertical: t.space.sm }}>
              <AppText variant="label" tone="secondary" accessibilityRole="header" style={{ flex: 1 }}>Packaged products (USDA)</AppText>
              {waitingForPause || branded.isFetching ? <ActivityIndicator size="small" color={t.colors.textMuted} accessibilityLabel="Searching USDA" /> : null}
            </View>
            {notice ? <AppText variant="secondary" tone="secondary" accessibilityLiveRegion="polite" style={{ paddingBottom: t.space.sm }}>{notice}</AppText> : null}
            {branded.error ? <AppText variant="secondary" tone="secondary" accessibilityLiveRegion="polite">{branded.error instanceof Error ? branded.error.message : 'Branded search failed.'} Your own foods still work.</AppText> : null}
            {openError ? <AppText variant="secondary" tone="error" accessibilityLiveRegion="polite" style={{ paddingBottom: t.space.sm }}>{openError}</AppText> : null}
            {brandedFoods.map((b) => <FoodResultRow key={b.sourceId} row={brandedRow(b)} busy={opening === b.sourceId} onPress={() => openBranded(b)} />)}
            {branded.data && !branded.isFetching && !notice && brandedFoods.length === 0 ? <AppText variant="secondary" tone="muted" style={{ paddingVertical: t.space.sm }}>No packaged products match. Try the brand and product name.</AppText> : null}
            {branded.data?.attribution && brandedFoods.length ? <AppText variant="caption" tone="muted" style={{ paddingTop: t.space.sm }}>{branded.data.attribution}</AppText> : null}
          </View>
        ) : null}

        {text.trim().length < 2 ? (
          <AppText variant="secondary" tone="secondary">Search generic foods (chicken breast, rice) or a brand and product (Chobani greek yogurt, Dave’s Killer Bread).</AppText>
        ) : (
          <View>
            <AppText variant="label" tone="secondary" accessibilityRole="header" style={{ paddingVertical: t.space.sm }}>Your foods & USDA</AppText>
            {localBusy && !local.data ? <Skeleton width="100%" height={64} /> : null}
            {(showAll === text ? localFoods : localFoods.slice(0, LOCAL_SHOWN)).map((f) => <FoodResultRow key={f.id} row={localRow(f)} onPress={() => open(f.id)} />)}
            {showAll !== text && localFoods.length > LOCAL_SHOWN ? <TextButton label={`Show ${localFoods.length - LOCAL_SHOWN} more`} onPress={() => setShowAll(text)} /> : null}
            {!localBusy && local.data && localFoods.length === 0 ? <AppText variant="secondary" tone="muted" style={{ paddingVertical: t.space.sm }}>No matches in your foods.</AppText> : null}
          </View>
        )}
        {recipesBlock}

        </> : <>
        {text.trim().length < 2 ? (
          <AppText variant="secondary" tone="secondary">Search generic foods (chicken breast, rice) or a brand and product (Chobani greek yogurt, Dave’s Killer Bread).</AppText>
        ) : (
          <View>
            <AppText variant="label" tone="secondary" accessibilityRole="header" style={{ paddingVertical: t.space.sm }}>Your foods & USDA</AppText>
            {localBusy && !local.data ? <Skeleton width="100%" height={64} /> : null}
            {(showAll === text ? localFoods : localFoods.slice(0, LOCAL_SHOWN)).map((f) => <FoodResultRow key={f.id} row={localRow(f)} onPress={() => open(f.id)} />)}
            {showAll !== text && localFoods.length > LOCAL_SHOWN ? <TextButton label={`Show ${localFoods.length - LOCAL_SHOWN} more`} onPress={() => setShowAll(text)} /> : null}
            {!localBusy && local.data && localFoods.length === 0 ? <AppText variant="secondary" tone="muted" style={{ paddingVertical: t.space.sm }}>No matches in your foods.</AppText> : null}
          </View>
        )}
        {recipesBlock}

        {showBranded && text.trim().length >= 3 ? (
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingVertical: t.space.sm }}>
              <AppText variant="label" tone="secondary" accessibilityRole="header" style={{ flex: 1 }}>Packaged products (USDA)</AppText>
              {waitingForPause || branded.isFetching ? <ActivityIndicator size="small" color={t.colors.textMuted} accessibilityLabel="Searching USDA" /> : null}
            </View>
            {notice ? <AppText variant="secondary" tone="secondary" accessibilityLiveRegion="polite" style={{ paddingBottom: t.space.sm }}>{notice}</AppText> : null}
            {branded.error ? <AppText variant="secondary" tone="secondary" accessibilityLiveRegion="polite">{branded.error instanceof Error ? branded.error.message : 'Branded search failed.'} Your own foods still work.</AppText> : null}
            {openError ? <AppText variant="secondary" tone="error" accessibilityLiveRegion="polite" style={{ paddingBottom: t.space.sm }}>{openError}</AppText> : null}
            {brandedFoods.map((b) => <FoodResultRow key={b.sourceId} row={brandedRow(b)} busy={opening === b.sourceId} onPress={() => openBranded(b)} />)}
            {branded.data && !branded.isFetching && !notice && brandedFoods.length === 0 ? <AppText variant="secondary" tone="muted" style={{ paddingVertical: t.space.sm }}>No packaged products match. Try the brand and product name.</AppText> : null}
            {branded.data?.attribution && brandedFoods.length ? <AppText variant="caption" tone="muted" style={{ paddingTop: t.space.sm }}>{branded.data.attribution}</AppText> : null}
          </View>
        ) : null}

        </>}
        {text.trim().length >= 2 && !localBusy && localFoods.length === 0 && recipes.length === 0 && (!showBranded || (branded.data && brandedFoods.length === 0)) ? (
          <EmptyState title="Nothing found" body="Try fewer words, scan the barcode, or add it from the label." />
        ) : null}
      </ScrollView>
    </View>
  );
}
