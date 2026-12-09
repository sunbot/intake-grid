import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useCreateFood, useReadLabel } from '@/api/hooks';
import { AppCard, AppText, FilterChip, PrimaryButton, SecondaryButton, useSnackbar } from '@/components/ds';
import { Camera, CircleAlert, ImageIcon, ScanText } from '@/components/ds/icons';
import { recognizeLabelText } from '@/features/label/recognizeText';
import { LABEL_FIELDS, applyReading, editValue, emptyForm, toRequest, type LabelForm } from '@/features/label/labelForm';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Add a packaged food from its Nutrition Facts label. Values are per serving, as printed. Label text (recognised from a
 * photo, or pasted) fills the form, with anything doubtful marked to check; nothing is saved until you press Save food.
 * The server converts to per-100 g and flags the food if calories don't match the macros.
 *
 * Or a restaurant item (kind=restaurant): the numbers the restaurant publishes for one item, typed in or read from a
 * photo or screenshot of its nutrition page. It's kept per item with no weight, so it can be logged but never weighed.
 */
export default function CustomFood() {
  const t = useTheme();
  const snackbar = useSnackbar(); // alerts don't show on web; the snackbar works everywhere
  const params = useLocalSearchParams<{ barcode?: string; date?: string; meal?: string; mode?: string; kind?: 'label' | 'restaurant' }>();
  const [form, setForm] = useState<LabelForm>(() => emptyForm(params.kind === 'restaurant' && !params.barcode ? 'restaurant' : 'label'));
  const restaurant = form.servingUnit === 'restaurant';
  // Switching keeps what you typed; only how the serving is measured changes.
  const setKind = (kind: 'label' | 'restaurant') =>
    setForm((f) => ({ ...f, servingUnit: kind === 'restaurant' ? 'restaurant' : f.servingUnit === 'restaurant' ? 'g' : f.servingUnit }));
  const [labelText, setLabelText] = useState('');
  const [showText, setShowText] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = useCreateFood();
  const read = useReadLabel();

  const [recognizing, setRecognizing] = useState(false);
  // How the form was filled, kept with the food: a photo read stays "photo" even if you then correct the text.
  const [readFrom, setReadFrom] = useState<'photo' | 'text' | undefined>();

  // A photo of the label: its text is recognised on the device, shown for you to correct, and read into the form.
  const fromPhoto = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { setError('Camera permission is needed to photograph the label. You can choose a photo or paste the text instead.'); return; }
      }
      const pick = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (pick.canceled || !pick.assets?.[0]) return;
      setRecognizing(true);
      const text = await recognizeLabelText(pick.assets[0].uri);
      setLabelText(text);
      setShowText(true);
      if (!text.trim()) { setError('No text was found in that photo. Try again closer, with the label flat and well lit.'); return; }
      await readText(text, 'photo');
    } catch (e) {
      setError(`Couldn’t read that photo (${e instanceof Error ? e.message : String(e)}). Try again, or paste the text.`);
    } finally { setRecognizing(false); }
  };

  const readText = async (text = labelText, from: 'photo' | 'text' = 'text') => {
    setError(null);
    try {
      const reading = await read.mutateAsync(text);
      setForm((f) => applyReading(f, reading));
      setReadFrom((was) => (was === 'photo' ? was : from));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  const save = async () => {
    const r = toRequest(form, params.barcode, readFrom);
    if (!r.ok) { setError(r.error); return; }
    setError(null);
    try {
      const food = await create.mutateAsync(r.request);
      const { kind: _kind, ...rest } = params;
      router.replace({ pathname: '/food/[id]', params: { ...rest, id: food.id } });
    } catch (e) {
      snackbar({ message: e instanceof Error ? e.message : 'Could not save' });
    }
  };

  const flagged = Object.keys(form.checks).length;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.colors.background }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: t.screenPadding, gap: t.space.lg, paddingBottom: t.space.huge }}>
      <Stack.Screen options={{ title: restaurant ? 'New restaurant item' : 'New food from label' }} />
      {params.barcode ? <AppText variant="secondary" tone="secondary">Barcode {params.barcode} wasn’t found. Enter the label once and it’ll scan instantly next time.</AppText> : (
        <View style={{ flexDirection: 'row', gap: t.space.sm, flexWrap: 'wrap' }} accessibilityRole="radiogroup" accessibilityLabel="What are you adding">
          <FilterChip label="Packaged food" selected={!restaurant} onPress={() => setKind('label')} />
          <FilterChip label="Restaurant item" selected={restaurant} onPress={() => setKind('restaurant')} />
        </View>
      )}

      <AppCard style={{ gap: t.space.sm }}>
        <AppText variant="cardTitle">{restaurant ? 'Read the restaurant’s numbers' : 'Read the label'}</AppText>
        <AppText variant="secondary" tone="secondary">{restaurant
          ? 'Use the restaurant’s own nutrition page or app. Photograph or screenshot it to fill the form, or type the numbers in. You check every value before anything is saved.'
          : 'Photograph the Nutrition Facts panel (flat, well lit, filling the frame) to fill the form. You check every value before anything is saved.'}</AppText>
        <View style={{ flexDirection: 'row', gap: t.space.sm }}>
          <PrimaryButton label="Take photo" icon={Camera} onPress={() => { void fromPhoto('camera'); }} loading={recognizing} disabled={recognizing || read.isPending} style={{ flex: 1 }} />
          <SecondaryButton label="Choose photo" icon={ImageIcon} onPress={() => { void fromPhoto('library'); }} disabled={recognizing || read.isPending} style={{ flex: 1 }} />
        </View>
        {recognizing ? <AppText variant="secondary" tone="secondary" accessibilityLiveRegion="polite">Reading the label…</AppText> : null}
        {showText ? (
          <>
            <TextInput value={labelText} onChangeText={setLabelText} multiline accessibilityLabel="Label text" placeholder={'Serving size 2/3 cup (55g)\nCalories 230\nTotal Fat 8g 10%\n…'}
              placeholderTextColor={t.colors.textMuted} textAlignVertical="top"
              style={[t.type.body, { minHeight: 140, padding: t.space.md, borderRadius: t.radii.button, borderWidth: 1, borderColor: t.colors.border, backgroundColor: t.colors.surfaceMuted, color: t.colors.text }]} />
            <AppText variant="caption" tone="muted">Text read from the photo. Fix anything misread, then fill in again.</AppText>
            <PrimaryButton label="Fill in from this text" icon={ScanText} onPress={() => { void readText(); }} loading={read.isPending} disabled={!labelText.trim() || read.isPending} fullWidth />
          </>
        ) : <SecondaryButton label={restaurant ? 'Paste text' : 'Paste label text'} icon={ScanText} onPress={() => setShowText(true)} fullWidth />}
      </AppCard>

      {form.warnings.length || flagged ? (
        <View style={{ gap: t.space.xs, padding: t.space.md, borderRadius: t.radii.button, backgroundColor: t.colors.warningLight }} accessibilityLiveRegion="polite">
          <AppText variant="bodyStrong">{flagged ? `${flagged} ${flagged === 1 ? 'value' : 'values'} to check against the label` : 'Check against the label'}</AppText>
          {form.warnings.map((w) => <AppText key={w} variant="secondary" tone="secondary">{w}</AppText>)}
        </View>
      ) : null}

      <AppCard style={{ gap: t.space.md }}>
        {restaurant ? <>
          <Field label="Restaurant (e.g. Five Guys)" value={form.brand} onChange={(v) => setForm((f) => ({ ...f, brand: v }))} />
          <Field label="Item (e.g. Little Cheeseburger)" value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} />
          <Field label="Counted as (e.g. burger, order; optional)" value={form.servingText} onChange={(v) => setForm((f) => ({ ...f, servingText: v }))} />
          <Field label="Nutrition page address (optional)" value={form.sourceUrl ?? ''} url onChange={(v) => setForm((f) => ({ ...f, sourceUrl: v }))} />
          <AppText variant="caption" tone="muted">Saved for you only, per item with no weight: you log it as a number of items. It can’t be used in recipes.</AppText>
        </> : <>
        <Field label="Name" value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} />
        <Field label="Brand" value={form.brand} onChange={(v) => setForm((f) => ({ ...f, brand: v }))} />
        <View style={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }} accessibilityRole="radiogroup" accessibilityLabel="Serving measured in">
          <AppText variant="label" tone="secondary">Serving measured in</AppText>
          <FilterChip label="grams" selected={form.servingUnit === 'g'} onPress={() => setForm((f) => ({ ...f, servingUnit: 'g' }))} />
          <FilterChip label="mL (drinks)" selected={form.servingUnit === 'ml'} onPress={() => setForm((f) => ({ ...f, servingUnit: 'ml' }))} />
        </View>
        <View style={{ flexDirection: 'row', gap: t.space.sm }}>
          <Field label={form.servingUnit === 'ml' ? 'Serving size (mL)' : 'Serving size (g)'} value={form.serving} numeric onChange={(v) => setForm((f) => ({ ...f, serving: v }))} />
          <Field label="Serving (e.g. 2/3 cup)" value={form.servingText} onChange={(v) => setForm((f) => ({ ...f, servingText: v }))} />
        </View>
        </>}
      </AppCard>

      <AppCard style={{ gap: t.space.md }}>
        <AppText variant="cardTitle">{restaurant ? 'Per item, as the restaurant lists it' : 'Per serving'}</AppText>
        {LABEL_FIELDS.map((f) => (
          <Field key={f.id} label={f.label} unit={f.unit} numeric value={form.values[f.id] ?? ''} check={form.checks[f.id]}
            onChange={(v) => setForm((x) => editValue(x, f.id, v))} />
        ))}
        <AppText variant="caption" tone="muted">Leave a value empty if {restaurant ? 'the restaurant doesn’t' : 'the label doesn’t'} list it: it stays unknown, not zero.</AppText>
      </AppCard>

      {error ? <AppText variant="secondary" tone="error" accessibilityRole="alert">{error}</AppText> : null}
      <PrimaryButton label={restaurant ? 'Save restaurant item' : 'Save food'} onPress={save} loading={create.isPending} fullWidth />
    </ScrollView>
  );
}

function Field({ label, value, onChange, unit, numeric, check, url }: { label: string; value: string; onChange: (v: string) => void; unit?: string; numeric?: boolean; check?: string; url?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ gap: 4, flex: 1, minWidth: 0 }}>
      <AppText variant="label" tone="secondary">{label}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: t.radii.button, borderWidth: 1,
        borderColor: check ? t.colors.warning : t.colors.border, backgroundColor: t.colors.surfaceMuted, paddingHorizontal: t.space.md }}>
        <TextInput value={value} onChangeText={onChange} keyboardType={numeric ? 'decimal-pad' : url ? 'url' : 'default'} accessibilityLabel={label}
          autoCapitalize={url ? 'none' : undefined} autoCorrect={url ? false : undefined}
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
