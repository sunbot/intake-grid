import { useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { AppText, BottomSheet, FilterChip, IconButton, ListRow, PrimaryButton, TextButton } from '@/components/ds';
import { CalendarClock, EllipsisVertical, Mic, MicOff, Pause, Play, Send, Square, WifiOff } from '@/components/ds/icons';
import { useReducedMotion, useTheme } from '@/theme/ThemeProvider';
import { PAUSE_CHOICES, committedText, pauseLabel, transcriptText, type ConversationState, type Status } from './conversation';

/**
 * The conversation-mode bar: one slim row with what's happening (icon + words, never colour alone) and your words
 * (tap to edit), a one-tap Pause (Resume while paused), Send when there's something to send, and ⋯ for the voice sheet
 * (mic status, End voice conversation, the open meal's meal and day, the pause length). It never turns the microphone
 * back on by itself. Reusable: it knows nothing about the screen it sits on (`onMealDay` is optional).
 */
export function ConversationBar({ state, status, level, pauseMs, onPauseMsChange, onPause, onResume, onSendNow, onStop, onEdit, onMealDay }: {
  state: ConversationState;
  status: Status;
  level: number | null;
  pauseMs: number;
  onPauseMsChange: (ms: number) => void;
  onPause: () => void;
  onResume: () => void;
  onSendNow: () => void;
  onStop: () => void;
  onEdit: (text: string) => void;
  /** Opens the open meal's meal and day; leave out when there's no meal card. */
  onMealDay?: () => void;
}) {
  const t = useTheme();
  const reduced = useReducedMotion();
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const words = transcriptText(state.transcript);
  const live = status.kind === 'listening' || status.kind === 'thinking' || status.kind === 'your-turn';
  const resumable = state.phase === 'paused' || state.phase === 'offline' || state.phase === 'blocked';
  const accent = status.kind === 'thinking' ? t.colors.warning : live ? t.colors.primary : t.colors.borderStrong;
  const second = words ? null : status.detail;
  const close = (then: () => void) => { setMenuOpen(false); then(); };

  return (
    <View style={{ paddingHorizontal: t.space.md, paddingTop: t.space.xs, paddingBottom: t.space.md, gap: t.space.xs, backgroundColor: t.colors.background }}>
      {state.notice ? <AppText variant="caption" tone="secondary" accessibilityLiveRegion="polite" style={{ paddingHorizontal: t.space.sm }}>{state.notice}</AppText> : null}
      {state.problem === 'permission' ? (
        Platform.OS === 'web'
          ? <AppText variant="caption" tone="secondary" style={{ paddingHorizontal: t.space.sm }}>Allow the microphone in your browser’s site settings.</AppText>
          : <View style={{ flexDirection: 'row' }}><TextButton label="Open Settings" onPress={() => Linking.openSettings()} /></View>
      ) : null}

      {editing ? (
        <TextInput value={words} onChangeText={onEdit} autoFocus multiline accessibilityLabel="Your words"
          onBlur={() => setEditing(false)}
          style={{ minHeight: 56, color: t.colors.text, fontSize: t.type.body.fontSize, lineHeight: t.type.body.lineHeight,
            padding: t.space.sm, borderRadius: t.radii.button, borderWidth: 1, borderColor: t.colors.primary, backgroundColor: t.colors.surface, textAlignVertical: 'top' }} />
      ) : null}

      <View style={{ borderRadius: 28, backgroundColor: t.colors.surfaceRaised, borderWidth: 1, borderColor: accent, overflow: 'hidden' }}>
        {/* Live regions announce changes; not while listening, so a screen reader's voice isn't written down as yours. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingLeft: 4, paddingRight: 2, gap: t.space.xs }} accessibilityLiveRegion={live ? 'none' : 'polite'}>
          <StatusIcon kind={status.kind} />
          <Pressable onPress={() => { setEditing(true); onEdit(words); }} accessibilityRole="button"
            accessibilityLabel={words ? `Your words: ${words}` : status.label} accessibilityHint="Edit your words. Listening pauses while you edit."
            style={{ flex: 1, minHeight: 48, justifyContent: 'center', paddingVertical: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
              <AppText variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{status.label}</AppText>
              {status.kind === 'listening' && level !== null && !reduced ? <Bars level={level} /> : null}
            </View>
            {words ? (
              <AppText variant="secondary" numberOfLines={2}>
                {committedText(state.transcript)}
                {/* Words the recognizer may still change are dimmer. */}
                {state.transcript.interim ? <AppText variant="secondary" tone="muted">{`${committedText(state.transcript) ? ' ' : ''}${state.transcript.interim}`}</AppText> : null}
              </AppText>
            ) : second ? <AppText variant="caption" tone="secondary" numberOfLines={2}>{second}</AppText> : null}
          </Pressable>
          {/* Pausing is always one tap away; so is carrying on, and only you can turn the microphone back on. */}
          {resumable
            ? <IconButton icon={Play} label="Resume listening" variant="tonal" onPress={() => { setEditing(false); onResume(); }} />
            : <IconButton icon={Pause} label="Pause listening" onPress={onPause} />}
          {words.trim() ? <IconButton icon={Send} label="Send" onPress={() => { setEditing(false); onSendNow(); }} /> : null}
          <IconButton icon={EllipsisVertical} label="Voice options" onPress={() => setMenuOpen(true)} />
        </View>
        {status.countdown ? (
          <View accessible accessibilityRole="progressbar" accessibilityLabel={`Sends in ${status.countdown.secondsLeft} seconds`}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(status.countdown.fraction * 100) }}
            style={{ height: 3, backgroundColor: t.colors.track }}>
            <View style={{ height: 3, width: `${Math.round(status.countdown.fraction * 100)}%`, backgroundColor: t.colors.warning }} />
          </View>
        ) : null}
      </View>

      <BottomSheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Voice"
        footer={<PrimaryButton label="Done" onPress={() => setMenuOpen(false)} fullWidth />}>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: t.space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }} accessible accessibilityLabel={resumable ? 'Microphone paused' : 'Microphone on'}>
            {resumable ? <MicOff size={20} color={t.colors.textSecondary} /> : <Mic size={20} color={t.colors.primary} />}
            <AppText variant="bodyStrong">{resumable ? 'Mic paused' : 'Mic on'}</AppText>
          </View>
          <View>
            {resumable
              ? <ListRow title="Resume listening" hint="The microphone turns back on" icon={Play} onPress={() => close(() => { setEditing(false); onResume(); })} />
              : <ListRow title="Pause listening" hint="The microphone turns off until you resume" icon={Pause} onPress={() => close(onPause)} />}
            {onMealDay ? <ListRow title="Meal and day" hint="Where the open meal will be logged" icon={CalendarClock} onPress={() => close(onMealDay)} /> : null}
            <ListRow title="End voice conversation" hint="Back to typing; the meal you're building stays" icon={Square} onPress={() => close(onStop)} />
          </View>
          <View style={{ gap: t.space.sm }}>
            <AppText variant="bodyStrong">Send after a pause of</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
              {PAUSE_CHOICES.map((ms) => <FilterChip key={ms} label={pauseLabel(ms)} selected={ms === pauseMs} onPress={() => onPauseMsChange(ms)} />)}
            </View>
            <AppText variant="secondary" tone="secondary">
              You can also say “send” at the end, or tap Send. Longer pauses give you more time to think but answer more slowly.
              The microphone turns off when you leave Ask or the app, and after 2 minutes of quiet. It stays off until you tap Resume.
            </AppText>
          </View>
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

/** The state's icon: a mint mic while it's listening (the level shows as bars beside the words), never colour alone. */
function StatusIcon({ kind }: { kind: Status['kind'] }) {
  const t = useTheme();
  const box = (bg: string, child: React.ReactNode) => (
    <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }} importantForAccessibility="no-hide-descendants">{child}</View>
  );
  switch (kind) {
    case 'listening':
    case 'your-turn': return box(t.colors.primaryLight, <Mic size={22} color={t.colors.primary} />);
    case 'thinking': return box(t.colors.warningLight, <Mic size={22} color={t.colors.warningText} />);
    case 'sending':
    case 'starting': return box(t.colors.surfaceMuted, <ActivityIndicator color={t.colors.primary} />);
    case 'paused': return box(t.colors.surfaceMuted, <MicOff size={22} color={t.colors.textSecondary} />);
    case 'offline': return box(t.colors.surfaceMuted, <WifiOff size={22} color={t.colors.textSecondary} />);
    default: return box(t.colors.errorLight, <MicOff size={22} color={t.colors.errorText} />);
  }
}

/** A small waveform sized by the recognizer's level (about -2 for silence to 10 for loud speech). Decorative. */
function Bars({ level }: { level: number }) {
  const t = useTheme();
  const f = Math.max(0, Math.min(1, (level + 2) / 12));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 16 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {[0.4, 0.7, 1, 0.8, 0.5, 0.9, 0.6].map((k, i) => (
        <View key={i} style={{ width: 2, borderRadius: 1, height: 3 + 13 * f * k, backgroundColor: t.colors.primary }} />
      ))}
    </View>
  );
}
