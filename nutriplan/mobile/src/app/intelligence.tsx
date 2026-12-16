import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ApiError } from '@/api/client';
import { useIntelligence } from '@/api/hooks';
import type { CountedPlant, IntelligenceWeek, MarkerSummary } from '@/api/types';
import { AppCard, AppText, Badge, EmptyState, SecondaryButton, Skeleton } from '@/components/ds';
import { ChevronDown, ChevronUp, Info, Leaf } from '@/components/ds/icons';
import { categoryRows, coverageText, markerHeadline, markerNotes, minimumReason, plantHeadline, windowText } from '@/features/intelligence/intelligence';
import { today as todayIso } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Plant variety and omega-3 over the last 7 days. A draft: the plant mapping hasn't been reviewed by a qualified nutrition
 * professional, so this shows counts and USDA amounts only — no targets, scores or health claims.
 */
export default function IntelligenceScreen() {
  const t = useTheme();
  const { date = todayIso() } = useLocalSearchParams<{ date?: string }>();
  const q = useIntelligence(date);

  if (q.isLoading) return <View style={{ padding: t.screenPadding, gap: t.space.md }}><Skeleton width="100%" height={120} radius={20} /><Skeleton width="100%" height={220} radius={20} /></View>;
  if (q.error || !q.data) {
    const notYet = q.error instanceof ApiError && q.error.status === 404;
    const updateApp = q.error instanceof ApiError && q.error.status === 426;   // the server serves a newer schema than this app
    if (updateApp) return <EmptyState title="Update Intake Grid" body="This version of the app can’t show the server’s plant variety and omega-3 totals correctly. Install the latest version to see them." />;
    return <EmptyState title={notYet ? 'Not on this server yet' : 'Couldn’t load plant variety'}
      body={notYet ? 'The server hasn’t been updated with this feature yet. It will appear once the update is deployed.' : q.error instanceof Error ? q.error.message : 'Check your connection and try again.'}
      action={<SecondaryButton label="Try again" onPress={() => q.refetch()} />} />;
  }
  const w = q.data;
  return (
    <ScrollView contentContainerStyle={{ padding: t.screenPadding, gap: t.space.lg, paddingBottom: t.space.huge }}>
      <DraftNotice w={w} />
      <Plants w={w} />
      <Omega3 w={w} />
      <About w={w} />
    </ScrollView>
  );
}

function DraftNotice({ w }: { w: IntelligenceWeek }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.space.xs }} testID="draft-notice">
      <View style={{ flexDirection: 'row', gap: t.space.sm, flexWrap: 'wrap' }}>
        <Badge label="Draft" tone="warning" icon={Info} />
        <AppText variant="secondary" tone="secondary">{windowText(w.from, w.to)}</AppText>
      </View>
      <AppText variant="caption" tone="muted">
        Not yet reviewed by a nutrition professional. These are counts and USDA amounts only, not advice or targets.
      </AppText>
    </View>
  );
}

function Plants({ w }: { w: IntelligenceWeek }) {
  const t = useTheme();
  const reason = minimumReason(w);
  const rows = categoryRows(w.byCategory);
  return (
    <AppCard style={{ gap: t.space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        <Leaf size={20} color={t.colors.textMuted} />
        <AppText variant="cardTitle" accessibilityRole="header">Plant variety</AppText>
      </View>
      <AppText variant="sectionTitle" testID="plant-headline">{plantHeadline(w)}</AppText>
      <AppText variant="secondary" tone="secondary">
        Different vegetables, fruits, beans, whole grains, nuts, seeds, herbs and spices you logged in the last 7 days. Each counts once, however often you ate it.
      </AppText>
      {reason ? <AppText variant="secondary" testID="plant-minimum">{reason}</AppText> : null}
      {rows.length ? (
        <View style={{ gap: t.space.sm }}>
          {rows.map((r) => <CategoryGroup key={r.id} label={r.label} plants={w.plants.filter((p) => p.category === r.id)} />)}
        </View>
      ) : null}
      {w.fungiAndAlgae.length ? (
        <AppText variant="secondary" tone="secondary">
          Also eaten, counted apart from plants: {w.fungiAndAlgae.map((p) => p.name).join(', ')}.
        </AppText>
      ) : null}
      {w.unclassified.length ? <Expandable title={`Couldn’t be checked (${w.unclassified.length} ${w.unclassified.length === 1 ? 'food or ingredient' : 'foods or ingredients'})`} items={w.unclassified} /> : null}
    </AppCard>
  );
}

function CategoryGroup({ label, plants }: { label: string; plants: CountedPlant[] }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open}
        accessibilityLabel={`${label}: ${plants.length}. ${open ? 'Hide' : 'Show'} which`}
        style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        <AppText variant="body" style={{ flex: 1 }}>{label}</AppText>
        <AppText variant="bodyStrong" numeric>{plants.length}</AppText>
        {open ? <ChevronUp size={20} color={t.colors.textMuted} /> : <ChevronDown size={20} color={t.colors.textMuted} />}
      </Pressable>
      {open ? plants.map((p) => (
        <View key={p.id} style={{ paddingVertical: 4, paddingLeft: t.space.sm }}>
          <AppText variant="secondary">{p.name}</AppText>
          <AppText variant="caption" tone="muted">From {p.from.join(', ')}</AppText>
        </View>
      )) : null}
    </View>
  );
}

function Expandable({ title, items }: { title: string; items: string[] }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open}
        style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        <AppText variant="secondary" tone="secondary" style={{ flex: 1 }}>{title}</AppText>
        {open ? <ChevronUp size={20} color={t.colors.textMuted} /> : <ChevronDown size={20} color={t.colors.textMuted} />}
      </Pressable>
      {open ? items.map((x) => <AppText key={x} variant="caption" tone="muted" style={{ paddingLeft: t.space.sm, paddingVertical: 2 }}>{x}</AppText>) : null}
    </View>
  );
}

function Omega3({ w }: { w: IntelligenceWeek }) {
  const t = useTheme();
  return (
    <AppCard style={{ gap: t.space.md }}>
      <AppText variant="cardTitle" accessibilityRole="header">Omega-3 fats</AppText>
      <AppText variant="secondary" tone="secondary">
        Totals for the last 7 days from USDA’s values for what you weighed. Lab measurements and USDA calculations are added up; values USDA copied from similar foods are shown apart.
      </AppText>
      {w.markers.map((m) => <MarkerRow key={m.id} m={m} />)}
      {w.notWeighed.length ? <Expandable title={`No gram weight, not included (${w.notWeighed.length})`} items={w.notWeighed} /> : null}
    </AppCard>
  );
}

function MarkerRow({ m }: { m: MarkerSummary }) {
  const t = useTheme();
  const coverage = coverageText(m);
  return (
    <View style={{ gap: 4, paddingTop: t.space.xs }} testID={`marker-${m.id}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.space.sm, flexWrap: 'wrap' }}>
        <AppText variant="bodyStrong">{m.name}</AppText>
        <AppText variant="bodyStrong" numeric>{markerHeadline(m)}</AppText>
      </View>
      {coverage ? <AppText variant="caption" tone="secondary">{coverage}</AppText> : null}
      {markerNotes(m).map((n) => <AppText key={n} variant="caption" tone="muted">{n}</AppText>)}
    </View>
  );
}

function About({ w }: { w: IntelligenceWeek }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.space.xs }}>
      <AppText variant="label" tone="secondary" accessibilityRole="header">Where this comes from</AppText>
      <AppText variant="caption" tone="muted">
        USDA FoodData Central: {Object.values(w.datasets).join(', ')}. Plant mapping {w.rulesVersion}. Recipes are counted by their current ingredients; foods you entered yourself and branded foods can’t be checked yet.
      </AppText>
    </View>
  );
}
