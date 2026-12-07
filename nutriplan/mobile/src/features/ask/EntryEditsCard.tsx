import { useState } from 'react';
import { View } from 'react-native';
import { useDeleteEntry, useUpdateEntry } from '@/api/hooks';
import type { AssistantResponse, EntryEdit, EntryEditCandidate } from '@/api/types';
import { AppCard, AppText, SecondaryButton, useSnackbar } from '@/components/ds';
import { ArrowRight, CircleAlert, CircleCheck, Pencil, Trash2 } from '@/components/ds/icons';
import { amountText } from '@/features/quantity/quantity';
import { friendlyFoodName } from '@/lib/foodName';
import { useTheme } from '@/theme/ThemeProvider';
import { changeBody, entryLines, undoBody } from './entryEdits';

type Done = { id: string; label: string };

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/**
 * "Remove the cookie" / "change my rice to 1 cup": the logged entries Ask found, each with what it is now and (for a change)
 * what it would become. Nothing changes until you tap; a removal waits for the Undo window to close, a change can be undone.
 */
export function EntryEditsCard({ response }: { response: AssistantResponse }) {
  const t = useTheme();
  const edits = response.entryEdits ?? [];
  if (!edits.some((e) => e.candidates.length)) return null;
  return (
    <View style={{ gap: t.space.md }}>
      {edits.filter((e) => e.candidates.length).map((e, i) => <EditGroup key={`${e.text}-${i}`} edit={e} />)}
    </View>
  );
}

function EditGroup({ edit }: { edit: EntryEdit }) {
  const t = useTheme();
  const snackbar = useSnackbar();
  const del = useDeleteEntry();
  const update = useUpdateEntry();
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const name = (c: EntryEditCandidate) => friendlyFoodName(c.entry.item.name);

  const remove = (c: EntryEditCandidate) => {
    setDone({ id: c.entry.id, label: `Removed ${name(c)}` });
    snackbar({
      message: `Removed ${name(c)}`,
      actionLabel: 'Undo',
      onAction: () => setDone(null),
      onTimeout: () => del.mutate(c.entry.id, {
        onError: (err) => { setDone(null); snackbar({ message: message(err, "Couldn't remove that entry") }); },
      }),
    });
  };

  const change = (c: EntryEditCandidate) => {
    const body = changeBody(c);
    if (!body) return;
    setBusy(c.entry.id);
    update.mutate(body, {
      onSettled: () => setBusy(null),
      onError: (err) => snackbar({ message: message(err, "Couldn't change that entry") }),
      onSuccess: () => {
        const label = `Changed ${name(c)} to ${amountText(body.amount, body.unit)}`;
        setDone({ id: c.entry.id, label });
        snackbar({
          message: label,
          actionLabel: 'Undo',
          onAction: () => update.mutate(undoBody(c), {
            onSuccess: () => setDone(null),
            onError: (err) => snackbar({ message: message(err, "Couldn't undo that change") }),
          }),
        });
      },
    });
  };

  const shown = done ? edit.candidates.filter((c) => c.entry.id === done.id) : edit.candidates;
  return (
    <View style={{ gap: t.space.sm }}>
      {edit.candidates.length > 1 && !done ? (
        <AppText variant="caption" tone="muted">{`${edit.candidates.length} entries match “${edit.text}”. Pick the one you mean.`}</AppText>
      ) : null}
      {shown.map((c) => {
        const l = entryLines(edit, c, amountText);
        const isDone = done?.id === c.entry.id;
        return (
          <AppCard key={c.entry.id} style={{ gap: t.space.sm }}>
            <AppText variant="cardTitle" numberOfLines={2}>{name(c)}</AppText>
            <AppText variant="caption" tone="muted">{`${c.entry.meal} · ${c.entry.date}`}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap' }}>
              <AppText variant="body" tone="secondary">{l.now}</AppText>
              {l.after ? <>
                <ArrowRight size={18} color={t.colors.textMuted} accessibilityLabel="becomes" />
                <AppText variant="body">{l.after}</AppText>
              </> : null}
            </View>
            {l.problem ? (
              <View style={{ flexDirection: 'row', gap: t.space.xs, alignItems: 'center' }}>
                <CircleAlert size={18} color={t.colors.warning} />
                <AppText variant="caption" tone="secondary" style={{ flex: 1 }}>{l.problem}</AppText>
              </View>
            ) : null}
            {isDone ? (
              <View style={{ flexDirection: 'row', gap: t.space.xs, alignItems: 'center' }} accessibilityLiveRegion="polite">
                <CircleCheck size={18} color={t.colors.success} />
                <AppText variant="body">{done!.label}</AppText>
              </View>
            ) : l.canAct ? (
              <SecondaryButton
                label={l.action}
                icon={edit.action === 'Remove' ? Trash2 : Pencil}
                tone={edit.action === 'Remove' ? 'danger' : 'default'}
                loading={busy === c.entry.id}
                onPress={() => (edit.action === 'Remove' ? remove(c) : change(c))}
                fullWidth
              />
            ) : null}
          </AppCard>
        );
      })}
    </View>
  );
}
