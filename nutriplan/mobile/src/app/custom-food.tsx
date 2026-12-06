import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useCreateFood, useReadLabel } from '@/api/hooks';
import { AppCard, AppText, PrimaryButton, SecondaryButton, useSnackbar } from '@/components/ds';
import { CircleAlert, ScanText } from '@/components/ds/icons';
import { LABEL_FIELDS, applyReading, editValue, emptyForm, toRequest, type LabelForm } from '@/features/label/labelForm';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Add a packaged food from its Nutrition Facts label. Values are per serving, as printed. Label text (recognised from a
 * photo, or pasted) fills the form, with anything doubtful marked to check; nothing is saved until you press Save food.
 * The server converts to per-100 g and flags the food if calories don't match the macros.
 */
export default function CustomFood() {
  const t = useTheme();
  const snackbar = useSnackbar(); // alerts don't show on web; the snackbar works everywhere
  const params = useLocalSearchParams<{ barcode?: string; date?: string; meal?: string; mode?: string }>();
  const [form, setForm] = useState<LabelForm>(emptyForm);
  const [labelText, setLabelText] = useState('');
  const [showText, setShowText] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = useCreateFood();
  const read = useReadLabel();

  const readText = async () => {
    setError(null);
    try {
      const reading = await read.mutateAsync(labelText);
      setForm((f) => applyReading(f, reading));
      setShowText(false);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  const save = async () => {
    const r = toRequest(form, params.barcode);
    if (!r.ok) { setError(r.error); return; }
    setError(null);
    try {
      const food = await create.mutateAsync(r.request);
      router.replace({ pathname: '/food/[id]', params: { ...params, id: food.id } });
    } catch (e) {
      snackbar({ message: e instanceof Error ? e.message : 'Could not save' });
    }
  };

  const flagged = Object.keys(form.checks).length;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.colors.background }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: t.screenPadding, gap: t.space.lg, paddingBottom: t.space.huge }}>
      {params.barcode ? <AppText variant="secondary" tone="secondary">Barcode {params.barcode} wasn’t found. Enter the label once and it’ll scan instantly next time.</AppText> : null}

      <AppCard style={{ gap: t.space.sm }}>
        <AppText variant="cardTitle">Read the label</AppText>
        <AppText variant="secondary" tone="secondary">Paste the label text to fill the form. You check every value before anything is saved.</AppText>
        {showText ? (
          <>
            <TextInput value={labelText} onChangeText={setLabelText} multiline accessibilityLabel="Label text" placeholder={'Serving size 2/3 cup (55g)\nCalories 230\nTotal Fat 8g 10%\n…'}
              placeholderTextColor={t.colors.textMuted} textAlignVertical="top"
              style={[t.type.body, { minHeight: 140, padding: t.space.md, borderRadius: t.radii.button, borderWidth: 1, borderColor: t.colors.border, backgroundColor: t.colors.surfaceMuted, color: t.colors.text }]} />
            <PrimaryButton label="Fill in from this text" icon={ScanText} onPress={readText} loading={read.isPending} disabled={!labelText.trim() || read.isPending} fullWidth />
          </>
        ) : <SecondaryButton label="Paste label text" icon={ScanText} onPress={() => setShowText(true)} fullWidth />}
      </AppCard>

      {form.warnings.length || flagged ? (
        <View style={{ gap: t.space.xs, padding: t.space.md, borderRadius: t.radii.button, backgroundColor: t.colors.warningLight }} accessibilityLiveRegion="polite">
          <AppText variant="bodyStrong">{flagged ? `${flagged} ${flagged === 1 ? 'value' : 'values'} to check against the label` : 'Check against the label'}</AppText>
          {form.warnings.map((w) => <AppText key={w} variant="secondary" tone="secondary">{w}</AppText>)}
        </View>
      ) : null}

      <AppCard style={{ gap: t.space.md }}>
        <Field label="Name" value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} />
        <Field label="Brand" value={form.brand} onChange={(v) => setForm((f) => ({ ...f, brand: v }))} />
        <View style={{ flexDirection: 'row', gap: t.space.sm }}>
          <Field label="Serving size (g)" value={form.serving} numeric onChange={(v) => setForm((f) => ({ ...f, serving: v }))} />
          <Field label="Serving (e.g. 2/3 cup)" value={form.servingText} onChange={(v) => setForm((f) => ({ ...f, servingText: v }))} />
        </View>
      </AppCard>

      <AppCard style={{ gap: t.space.md }}>
        <AppText variant="cardTitle">Per serving</AppText>
        {LABEL_FIELDS.map((f) => (
          <Field key={f.id} label={f.label} unit={f.unit} numeric value={form.values[f.id] ?? ''} check={form.checks[f.id]}
            onChange={(v) => setForm((x) => editValue(x, f.id, v))} />
        ))}
        <AppText variant="caption" tone="muted">Leave a value empty if the label doesn’t list it: it stays unknown, not zero.</AppText>
      </AppCard>

      {error ? <AppText variant="secondary" tone="error" accessibilityRole="alert">{error}</AppText> : null}
      <PrimaryButton label="Save food" onPress={save} loading={create.isPending} fullWidth />
    </ScrollView>
  );
}

function Field({ label, value, onChange, unit, numeric, check }: { label: string; value: string; onChange: (v: string) => void; unit?: string; numeric?: boolean; check?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 4, flex: 1, minWidth: 0 }}>
      <AppText variant="label" tone="secondary">{label}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: t.radii.button, borderWidth: 1,
        borderColor: check ? t.colors.warning : t.colors.border, backgroundColor: t.colors.surfaceMuted, paddingHorizontal: t.space.md }}>
        <TextInput value={value} onChangeText={onChange} keyboardType={numeric ? 'decimal-pad' : 'default'} accessibilityLabel={label}
          style={[t.type.body, { flex: 1, minWidth: 0, color: t.colors.text }]} />
        {unit ? <AppText variant="secondary" tone="muted">{unit}</AppText> : null}
      </View>
      {check ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
          <CircleAlert size={16} color={t.colors.warning} style={{ marginTop: 2 }} />
          <AppText variant="caption" tone="warning" style={{ flex: 1 }}>{check}</AppText>
        </View>
      ) : null}
    </View>
  );
}
