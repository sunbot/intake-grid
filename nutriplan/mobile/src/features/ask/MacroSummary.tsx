import { View } from 'react-native';
import { AppText } from '@/components/ds';
import { useTheme } from '@/theme/ThemeProvider';

const r0 = (n: number) => Math.round(n);

/** Protein, carbs and fat in grams: a coloured dot and the word for each, so it never relies on colour alone. */
export function MacroSummary({ protein, carbs, fat }: { protein: number; carbs: number; fat: number }) {
  const t = useTheme();
  const parts = [
    { label: 'Protein', value: protein, color: t.colors.protein },
    { label: 'Carbs', value: carbs, color: t.colors.carbs },
    { label: 'Fat', value: fat, color: t.colors.fat },
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: t.space.lg, rowGap: 2 }} accessible
      accessibilityLabel={parts.map((p) => `${p.label} ${r0(p.value)} grams`).join(', ')}>
      {parts.map((p) => (
        <View key={p.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.color }} />
          <AppText variant="secondary" tone="secondary" numeric>{p.label} <AppText variant="secondary" numeric style={{ fontWeight: '600' }}>{r0(p.value)} g</AppText></AppText>
        </View>
      ))}
    </View>
  );
}
