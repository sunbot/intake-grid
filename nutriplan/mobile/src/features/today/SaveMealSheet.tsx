import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { AppText, BottomSheet, PrimaryButton, SecondaryButton } from '@/components/ds';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Name a logged meal and save it as a recipe. Its foods and amounts become the recipe's lines (1 serving = the meal as
 * logged); quick entries and drinks logged in ml come along as lines to fix. The diary itself doesn't change.
 */
export function SaveMealSheet({ visible, suggestedName, count, saving, error, onSave, onClose }: {
  visible: boolean; suggestedName: string; count: number; saving: boolean; error?: string | null;
  onSave: (name: string) => void; onClose: () => void;
}) {
  const t = useTheme();
  const [name, setName] = useState(suggestedName);
  const [shownFor, setShownFor] = useState<string | null>(null);
  // Each opening starts from the suggested name.
  if (visible && shownFor !== suggestedName) { setShownFor(suggestedName); setName(suggestedName); }
  if (!visible && shownFor !== null) setShownFor(null);
  const trimmed = name.trim();
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Save as recipe"
      footer={<>
        <PrimaryButton label="Save recipe" onPress={() => onSave(trimmed)} loading={saving} disabled={!trimmed || saving} fullWidth />
        <SecondaryButton label="Cancel" onPress={onClose} fullWidth />
      </>}>
      <View style={{ gap: t.space.sm }}>
        <AppText variant="secondary" tone="secondary">
          {count} {count === 1 ? 'food becomes' : 'foods become'} the recipe’s ingredients, with the amounts you logged. Your diary stays as it is.
        </AppText>
        <AppText variant="label" tone="secondary">Name</AppText>
        <TextInput value={name} onChangeText={setName} accessibilityLabel="Recipe name" maxLength={200} autoFocus
          placeholderTextColor={t.colors.textMuted} onSubmitEditing={() => { if (trimmed && !saving) onSave(trimmed); }}
          style={[t.type.body, { minHeight: 48, paddingHorizontal: t.space.md, borderRadius: t.radii.button, borderWidth: 1, borderColor: t.colors.border, backgroundColor: t.colors.surfaceMuted, color: t.colors.text }]} />
        {error ? <AppText variant="secondary" tone="error" accessibilityRole="alert">{error}</AppText> : null}
      </View>
    </BottomSheet>
  );
}
