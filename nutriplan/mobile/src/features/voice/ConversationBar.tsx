import { useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, TextInput, View } from 'react-native';
import { AppText, BottomSheet, FilterChip, IconButton, PrimaryButton, SecondaryButton, TextButton } from '@/components/ds';
import { AudioLines, Ellipsis, Mic, MicOff, Pause, Play, Send, WifiOff, X } from '@/components/ds/icons';
import { useReducedMotion, useTheme } from '@/theme/ThemeProvider';
import { PAUSE_CHOICES, committedText, pauseLabel, transcriptText, type ConversationState, type Status } from './conversation';

/**
 * The conversation-mode dock: what's happening (icon + words, never colour alone), your words (tap to edit), and
 * Pause/Resume, Send and Stop. Reusable: it knows nothing about the screen it sits on.
 */
export function ConversationBar({ state, status, level, pauseMs, onPauseMsChange, onPause, onResume, onSendNow, onStop, onEdit }: {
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
}) {
  const t = useTheme();
  const [editing, setEditing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const words = transcriptText(state.transcript);
  const live = status.kind === 'listening' || status.kind === 'thinking' || status.kind === 'your-turn';
  const resumable = state.phase === 'paused' || state.phase === 'offline' || state.phase === 'blocked';
  const accent = status.kind === 'thinking' ? t.colors.warning : live ? t.colors.primary : t.colors.border;

  return (
    <View style={{ paddingHorizontal: t.screenPadding, paddingTop: t.space.sm, paddingBottom: t.space.md, backgroundColor: t.colors.background, borderTopWidth: 1, borderTopColor: t.colors.cardBorder }}>
      <View style={{ gap: t.space.sm, padding: t.space.md, borderRadius: t.radii.card, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: accent }}>
        {/* Live regions announce changes; not while listening, so a screen reader's voice isn't written down as yours. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md }} accessibilityLiveRegion={live ? 'none' : 'polite'}>
          <StatusIcon kind={status.kind} level={level} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="bodyStrong" accessibilityRole="header">{status.label}</AppText>
            {status.detail ? <AppText variant="secondary" tone="secondary">{status.detail}</AppText> : null}
          </View>
          <IconButton icon={Ellipsis} label="Conversation settings" onPress={() => setSettingsOpen(true)} />
        </View>

        {status.countdown ? (
          <View accessible accessibilityRole="progressbar" accessibilityLabel={`Sends in ${status.countdown.secondsLeft} seconds`}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(status.countdown.fraction * 100) }}
            style={{ height: 4, borderRadius: 2, backgroundColor: t.colors.track, overflow: 'hidden' }}>
            <View style={{ height: 4, width: `${Math.round(status.countdown.fraction * 100)}%`, backgroundColor: t.colors.warning }} />
          </View>
        ) : null}

        {editing ? (
          <TextInput value={words} onChangeText={onEdit} autoFocus multiline accessibilityLabel="Your words"
            onBlur={() => setEditing(false)}
            style={{ minHeight: 56, color: t.colors.text, fontSize: t.type.body.fontSize, lineHeight: t.type.body.lineHeight,
              padding: t.space.sm, borderRadius: t.radii.button, borderWidth: 1, borderColor: t.colors.primary, textAlignVertical: 'top' }} />
        ) : (
          <Pressable onPress={() => { setEditing(true); onEdit(words); }} accessibilityRole="button"
            accessibilityLabel={words ? `Your words: ${words}` : 'Your words will appear here'} accessibilityHint="Edit your words. Listening pauses while you edit."
            style={{ minHeight: 56, justifyContent: 'center', padding: t.space.sm, borderRadius: t.radii.button, backgroundColor: t.colors.surfaceMuted }}>
            {words ? (
              <AppText variant="body">
                {committedText(state.transcript)}
                {/* Words the recognizer may still change are dimmer. */}
                {state.transcript.interim ? <AppText variant="body" tone="muted">{`${committedText(state.transcript) ? ' ' : ''}${state.transcript.interim}`}</AppText> : null}
              </AppText>
            ) : (
              <AppText variant="body" tone="muted">Say what you ate, or ask a question.</AppText>
            )}
          </Pressable>
        )}

        {state.notice ? <AppText variant="secondary" tone="secondary" accessibilityLiveRegion="polite">{state.notice}</AppText> : null}
        {state.problem === 'permission' ? (
          Platform.OS === 'web'
            ? <AppText variant="secondary" tone="secondary">Allow the microphone in your browser’s site settings.</AppText>
            : <View style={{ flexDirection: 'row' }}><TextButton label="Open Settings" onPress={() => Linking.openSettings()} /></View>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm }}>
          {resumable
            ? <SecondaryButton label="Resume" icon={Play} onPress={() => { setEditing(false); onResume(); }} />
            : <SecondaryButton label="Pause" icon={Pause} onPress={onPause} disabled={state.phase === 'starting'} />}
          <PrimaryButton label="Send" icon={Send} onPress={() => { setEditing(false); onSendNow(); }} disabled={!words.trim()} />
          <View style={{ flex: 1 }} />
          <TextButton label="Stop" icon={X} tone="secondary" onPress={onStop} />
        </View>
      </View>

      <BottomSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} title="Conversation">
        <View style={{ gap: t.space.sm }}>
          <AppText variant="bodyStrong">Send after a pause of</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
            {PAUSE_CHOICES.map((ms) => <FilterChip key={ms} label={pauseLabel(ms)} selected={ms === pauseMs} onPress={() => onPauseMsChange(ms)} />)}
          </View>
          <AppText variant="secondary" tone="secondary">
            You can also say “send” at the end, or tap Send. Longer pauses give you more time to think but answer more slowly.
            The microphone turns off when you leave Ask or the app, and after 2 minutes of quiet.
          </AppText>
        </View>
      </BottomSheet>
    </View>
  );
}

/** The state's icon. While listening, bars follow the microphone level (a still icon with reduced motion, or on web). */
function StatusIcon({ kind, level }: { kind: Status['kind']; level: number | null }) {
  const t = useTheme();
  const reduced = useReducedMotion();
  const box = (bg: string, child: React.ReactNode) => (
    <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }} importantForAccessibility="no-hide-descendants">{child}</View>
  );
  switch (kind) {
    case 'listening':
      return box(t.colors.primaryLight, level === null || reduced ? <AudioLines size={22} color={t.colors.primary} /> : <Bars level={level} />);
    case 'thinking': return box(t.colors.warningLight, <Mic size={22} color={t.colors.warningText} />);
    case 'your-turn': return box(t.colors.primaryLight, <Mic size={22} color={t.colors.primary} />);
    case 'sending':
    case 'starting': return box(t.colors.surfaceMuted, <ActivityIndicator color={t.colors.primary} />);
    case 'paused': return box(t.colors.surfaceMuted, <Pause size={22} color={t.colors.textSecondary} />);
    case 'offline': return box(t.colors.surfaceMuted, <WifiOff size={22} color={t.colors.textSecondary} />);
    default: return box(t.colors.errorLight, <MicOff size={22} color={t.colors.errorText} />);
  }
}

/** Five bars sized by the recognizer's level (about -2 for silence to 10 for loud speech). */
function Bars({ level }: { level: number }) {
  const t = useTheme();
  const f = Math.max(0, Math.min(1, (level + 2) / 12));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, height: 24 }}>
      {[0.55, 0.85, 1, 0.85, 0.55].map((k, i) => (
        <View key={i} style={{ width: 3, borderRadius: 2, height: 4 + 20 * f * k, backgroundColor: t.colors.primary }} />
      ))}
    </View>
  );
}
