import { useState } from 'react';
import { View } from 'react-native';
import { AppText, FilterChip, IconButton } from '@/components/ds';
import { ChevronLeft, ChevronRight } from '@/components/ds/icons';
import { addDays, dayLabel, meals, today, type Meal } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';

export const mealLabel = (m: Meal) => (m === 'Snack' ? 'Snacks' : m);

/**
 * The meal and day of Ask's open card. Used in the card's own sheet and in the voice sheet, so both change the same
 * card. A log can be today or earlier, a plan today or later (a future day is always a plan). Why the meal was picked
 * ("from the time of day") is explained here only, not on the card.
 */
export function MealDayPicker({ meal, date, planning, auto, onMeal, onDate }: {
  meal: Meal; date: string; planning: boolean;
  /** The meal came from the time of day, not from you. */
  auto: boolean;
  onMeal: (m: Meal) => void; onDate: (d: string) => void;
}) {
  const t = useTheme();
  const now = today();
  const quick = planning
    ? [{ label: 'Today', date: now }, { label: 'Tomorrow', date: addDays(now, 1) }]
    : [{ label: 'Yesterday', date: addDays(now, -1) }, { label: 'Today', date: now }];
  const [picking, setPicking] = useState(!quick.some((q) => q.date === date));
  // Logs can't go past today, plans can't go before it.
  const canStep = (n: number) => (planning ? addDays(date, n) >= now : addDays(date, n) <= now);
  const step = (n: number) => { if (canStep(n)) { haptic.select(); onDate(addDays(date, n)); } };

  return (
    <View style={{ gap: t.space.md }}>
      <View style={{ gap: t.space.sm }}>
        <AppText variant="label" tone="secondary">Meal</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
          {meals.map((m) => <FilterChip key={m} label={mealLabel(m)} selected={m === meal} onPress={() => { haptic.select(); onMeal(m); }} />)}
        </View>
        {auto ? <AppText variant="caption" tone="secondary">Suggested from the time of day. Saying a meal (“for lunch”) sets it too.</AppText> : null}
      </View>
      <View style={{ gap: t.space.sm }}>
        <AppText variant="label" tone="secondary">Day</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
          {quick.map((q) => <FilterChip key={q.label} label={q.label} selected={!picking && q.date === date}
            onPress={() => { haptic.select(); setPicking(false); onDate(q.date); }} />)}
          <FilterChip label="Pick a date" selected={picking} onPress={() => setPicking(true)} />
        </View>
        {picking ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton icon={ChevronLeft} label="Day before" onPress={() => step(-1)} disabled={!canStep(-1)} />
            <AppText variant="bodyStrong" align="center" style={{ flex: 1 }} accessibilityLiveRegion="polite">{dayLabel(date)}</AppText>
            <IconButton icon={ChevronRight} label="Day after" onPress={() => step(1)} disabled={!canStep(1)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
