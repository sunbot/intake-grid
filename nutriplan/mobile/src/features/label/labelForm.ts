/**
 * The "From label" form: what was read from a label (or typed), as editable text, and the request to save it. Pure, so the
 * rules are tested: a value read from the label pre-fills its field with any reason to check it; nothing typed is lost when
 * the label is read again; saving needs a name, a serving weight and calories, and sends only the fields you filled.
 * A restaurant item (servingUnit "restaurant") is per item as the restaurant publishes it: it needs the restaurant's name
 * instead of a serving weight, and no weight is ever sent or assumed.
 */
export type LabelValue = { nutrientId: number; amount: number; unit: string; percentDailyValue?: number | null; line: string; check?: string | null };
export type LabelReading = { servingText?: string | null; servingGrams?: number | null; servingMl?: number | null; servingsPerContainer?: number | null; values: LabelValue[]; warnings: string[] };

export const LABEL_FIELDS: { id: number; label: string; unit: string }[] = [
  { id: 1008, label: 'Calories', unit: 'kcal' },
  { id: 1004, label: 'Total fat', unit: 'g' },
  { id: 1258, label: 'Saturated fat', unit: 'g' },
  { id: 1257, label: 'Trans fat', unit: 'g' },
  { id: 1253, label: 'Cholesterol', unit: 'mg' },
  { id: 1093, label: 'Sodium', unit: 'mg' },
  { id: 1005, label: 'Total carbohydrate', unit: 'g' },
  { id: 1079, label: 'Dietary fiber', unit: 'g' },
  { id: 2000, label: 'Total sugars', unit: 'g' },
  { id: 1235, label: 'Added sugars', unit: 'g' },
  { id: 1003, label: 'Protein', unit: 'g' },
  { id: 1114, label: 'Vitamin D', unit: 'µg' },
  { id: 1087, label: 'Calcium', unit: 'mg' },
  { id: 1089, label: 'Iron', unit: 'mg' },
  { id: 1092, label: 'Potassium', unit: 'mg' },
];

export type LabelForm = {
  name: string; brand: string; serving: string; servingText: string;
  /**
   * What the serving size is measured in. "ml" for a drink labelled only by volume: saved per 100 mL, never converted.
   * "restaurant" for a restaurant item: values are per item, with no weight (brand = the restaurant, servingText = how one
   * is counted, e.g. "burger").
   */
  servingUnit: 'g' | 'ml' | 'restaurant';
  /** A restaurant item's nutrition page (optional); only its site is kept. */
  sourceUrl?: string;
  values: Record<number, string>;
  /** Why a field should be checked (from the label reader); cleared once you edit that field. */
  checks: Record<number, string>;
  warnings: string[];
  /** Fields filled from the label (so the screen can say "from the label"). */
  fromLabel: number[];
};

export const emptyForm = (kind: 'label' | 'restaurant' = 'label'): LabelForm => ({
  name: '', brand: '', serving: '', servingText: '', servingUnit: kind === 'restaurant' ? 'restaurant' : 'g', sourceUrl: '',
  values: {}, checks: {}, warnings: [], fromLabel: [],
});

const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

/** Fill the form from a label reading. Fields you already typed are kept unless the label has a value for them. */
export function applyReading(form: LabelForm, r: LabelReading): LabelForm {
  const values = { ...form.values };
  const checks: Record<number, string> = {};
  const fromLabel: number[] = [];
  for (const v of r.values) {
    values[v.nutrientId] = num(v.amount);
    fromLabel.push(v.nutrientId);
    if (v.check) checks[v.nutrientId] = v.check;
  }
  // A restaurant item stays per item: a weight or volume in what was read doesn't turn it into a packaged food.
  if (form.servingUnit === 'restaurant') return { ...form, values, checks, fromLabel, warnings: r.warnings };
  const servingText = r.servingText ? r.servingText.replace(/\s*\(\s*\d+(?:[.,]\d+)?\s*(g|ml)\s*\)\s*/i, ' ').trim() : form.servingText;
  return {
    ...form,
    ...(r.servingGrams != null ? { serving: num(r.servingGrams), servingUnit: 'g' as const }
      : r.servingMl != null ? { serving: num(r.servingMl), servingUnit: 'ml' as const }
      : {}),
    servingText: servingText || form.servingText,
    values, checks, fromLabel, warnings: r.warnings,
  };
}

/** Editing a field means you've checked it: its flag goes away. */
export function editValue(form: LabelForm, id: number, text: string): LabelForm {
  const { [id]: _, ...checks } = form.checks;
  return { ...form, values: { ...form.values, [id]: text }, checks };
}

const parseNum = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() === '' || !Number.isFinite(n) ? null : n;
};

export type SaveRequest = {
  name: string; brand?: string; barcode?: string; servingGrams: number; servingDescription?: string; nutrientsPerServing: Record<number, number>;
  from?: 'photo' | 'text'; servingUnit?: 'ml' | 'restaurant'; sourceUrl?: string;
};

/** The request to save, or what's missing. Only filled fields are sent; nothing is assumed to be zero. */
export function toRequest(form: LabelForm, barcode?: string, from?: 'photo' | 'text'): { ok: true; request: SaveRequest } | { ok: false; error: string } {
  const restaurant = form.servingUnit === 'restaurant';
  if (!form.name.trim()) return { ok: false, error: restaurant ? 'Enter the item’s name.' : 'Enter a name.' };
  if (restaurant && !form.brand.trim()) return { ok: false, error: 'Enter the restaurant’s name.' };
  const grams = restaurant ? 1 : parseNum(form.serving); // a restaurant item has no weight: the server ignores this
  if (grams == null || grams <= 0) return { ok: false, error: `Enter the serving size in ${form.servingUnit === 'ml' ? 'mL' : 'grams'} (the number in brackets on the label).` };
  const nutrients: Record<number, number> = {};
  for (const [id, text] of Object.entries(form.values)) {
    const n = parseNum(text);
    if (text.trim() !== '' && (n == null || n < 0)) return { ok: false, error: `Check ${LABEL_FIELDS.find((f) => f.id === Number(id))?.label ?? 'a value'}: it isn't a number.` };
    if (n != null) nutrients[Number(id)] = n;
  }
  if (nutrients[1008] === undefined) return { ok: false, error: 'Enter the calories.' };
  return {
    ok: true,
    request: {
      name: form.name.trim(), brand: form.brand.trim() || undefined, barcode, servingGrams: grams,
      servingDescription: form.servingText.trim() || undefined, nutrientsPerServing: nutrients, from,
      ...(form.servingUnit === 'ml' ? { servingUnit: 'ml' as const } : {}),
      ...(restaurant ? { servingUnit: 'restaurant' as const, barcode: undefined, ...(form.sourceUrl?.trim() ? { sourceUrl: form.sourceUrl.trim() } : {}) } : {}),
    },
  };
}
