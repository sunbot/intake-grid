import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useAssistant } from '@/api/hooks';
import type { AssistantResponse } from '@/api/types';
import { AppCard, AppText, BottomSheet, FilterChip, PrimaryButton, SecondaryButton, Skeleton } from '@/components/ds';
import { Info } from '@/components/ds/icons';
import { Composer } from '@/features/ask/Composer';
import { EntryEditsCard } from '@/features/ask/EntryEditsCard';
import { OtherResults } from '@/features/ask/OtherResults';
import { ReviewCard, cardReply, type ReviewHandle } from '@/features/ask/ReviewCard';
import { interpreterLine, nutritionSources, sourceLine } from '@/features/ask/sources';
import { pendingLabel } from '@/features/ask/loading';
import { today } from '@/lib/format';
import { usePersistedState } from '@/lib/persisted';
import { ConversationBar } from '@/features/voice/ConversationBar';
import { DEFAULT_PAUSE_MS } from '@/features/voice/conversation';
import { useConversation } from '@/features/voice/useConversation';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * `joined`: this turn's foods went into an earlier turn's open review card ("and an apple"), with this short reply, so it
 * shows no card of its own. `local`: a correction to the open card ("make that one ounce") answered on the phone.
 */
type Turn = { id: number; text: string; generateIdeas?: boolean; response?: AssistantResponse; error?: string; joined?: string | null; local?: string };

const examples = ['2 eggs and toast for breakfast', 'Plan salmon and rice for Friday dinner', 'What could I eat to hit my protein?', 'What can I make with what I have?'];

/**
 * Ask: say or type what you ate (or want to plan, or are looking for). Foods come back as one review with USDA
 * matches, amounts and calories — nothing is logged until you tap Log all.
 */
export default function AskScreen() {
  const t = useTheme();
  const [text, setText] = useState('');
  const { listen } = useLocalSearchParams<{ listen?: string }>();
  const [listenToken, setListenToken] = useState<string | undefined>(listen);
  useEffect(() => { if (listen) setListenToken(listen); }, [listen]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const assistant = useAssistant();
  const scroll = useRef<ScrollViewInstance>(null);
  // Android draws edge to edge, so the window doesn't resize for the keyboard: pad by its height on both platforms.
  const headerHeight = useHeaderHeight();

  /** Resolves true when an answer came back, false on an error (shown on the turn). */
  // One request at a time. A ref, not `assistant.isPending`: conversation mode sends its next message the moment an
  // answer arrives, before the screen has re-rendered.
  const asking = useRef(false);
  // The review cards on screen, by turn, and the latest one: a follow-up's foods go into it while it's still open.
  const reviews = useRef(new Map<number, ReviewHandle>());
  const lastReview = useRef<number | null>(null);
  // Whether there's a meal card for the voice options' "Meal and day" (state, since refs aren't read while rendering).
  const [hasCard, setHasCard] = useState(false);

  const ask = async (id: number, message: string, generateIdeas?: boolean): Promise<boolean> => {
    setTurns((prev) => prev.map((x) => (x.id === id ? { id, text: message, generateIdeas } : x)));
    let ok = true;
    asking.current = true;
    try {
      const response = await assistant.mutateAsync({ text: message, date: today(), generateIdeas });
      const open = lastReview.current !== null && lastReview.current !== id ? reviews.current.get(lastReview.current) : undefined;
      const joined = open?.join(response, `${id}:`) ?? null;
      if (!joined && response.foodMatches.length) { lastReview.current = id; setHasCard(true); }
      setTurns((prev) => prev.map((x) => (x.id === id ? { ...x, response, joined } : x)));
    } catch (e) {
      ok = false;
      setTurns((prev) => prev.map((x) => (x.id === id ? { ...x, error: e instanceof Error ? e.message : String(e) } : x)));
    } finally {
      asking.current = false;
    }
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100);
    return ok;
  };

  const send = (message: string, generateIdeas?: boolean): Promise<boolean> => {
    const m = message.trim();
    if (!m || asking.current) return Promise.resolve(false);
    const id = Date.now();
    // "Remove the apple", "make that one ounce", "for lunch": changes to the open card are made here, without asking the server.
    const open = lastReview.current !== null ? reviews.current.get(lastReview.current) : undefined;
    const local = generateIdeas ? null : open?.command(m) ?? null;
    setTurns((prev) => [...prev, local ? { id, text: m, local } : { id, text: m }]);
    if (!generateIdeas) setText('');
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return local ? Promise.resolve(true) : ask(id, m, generateIdeas);
  };

  // Conversation mode: keeps listening, sends each finished message here, one at a time (docs/VOICE.md).
  const [pauseMs, setPauseMs] = usePersistedState<number>('intakegrid.voice.pauseMs', DEFAULT_PAUSE_MS);
  const conversation = useConversation({ send: (m) => send(m), pauseMs });
  const conversing = conversation.state.phase !== 'off';
  // Tabs stay mounted when you switch away, so leaving Ask must turn the microphone off explicitly. It never turns
  // back on by itself: coming back shows it paused, with your words and the open card kept, until you tap Resume.
  const { leave } = conversation;
  useFocusEffect(useCallback(() => () => leave(), [leave]));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.colors.background }} behavior="padding" keyboardVerticalOffset={Platform.OS === 'web' ? 0 : headerHeight}>
      <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: t.screenPadding, gap: t.space.lg, flexGrow: 1, justifyContent: turns.length ? 'flex-start' : 'flex-end' }}>
        {turns.length === 0 ? (
          <View style={{ gap: t.space.md }}>
            <View style={{ gap: t.space.xs }}>
              <AppText variant="sectionTitle" accessibilityRole="header">What did you eat?</AppText>
              <AppText variant="secondary" tone="secondary">Say or type it. You’ll review everything before it’s saved.</AppText>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
              {examples.map((e) => <FilterChip key={e} label={e} onPress={() => send(e)} />)}
            </View>
          </View>
        ) : null}

        {turns.map((turn) => (
          <View key={turn.id} style={{ gap: t.space.sm }}>
            <View style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: t.colors.primaryLight, borderRadius: t.radii.card, borderBottomRightRadius: 6, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm }}>
              <AppText variant="body">{turn.text}</AppText>
            </View>
            {turn.local ? (
              <View style={{ borderLeftWidth: 3, borderLeftColor: t.colors.primaryLight, paddingLeft: t.space.md }}>
                <AppText variant="body" tone="secondary" accessibilityLiveRegion="polite">{turn.local}</AppText>
              </View>
            ) : null}
            {!turn.response && !turn.error && !turn.local ? <Thinking text={turn.text} /> : null}
            {turn.error ? (
              <AppCard style={{ gap: t.space.sm }}>
                <AppText variant="body" tone="error" accessibilityLiveRegion="polite">{turn.error}</AppText>
                <View style={{ flexDirection: 'row' }}><SecondaryButton label="Try again" onPress={() => ask(turn.id, turn.text, turn.generateIdeas)} /></View>
              </AppCard>
            ) : null}
            {turn.response ? (
              <Response r={turn.response} joined={turn.joined ?? null}
                reviewRef={(h) => { if (h) reviews.current.set(turn.id, h); else reviews.current.delete(turn.id); }} />
            ) : null}
            {turn.response?.canGenerateIdeas && turn === turns[turns.length - 1] ? (
              <SecondaryButton label="Generate 2 new ideas" disabled={assistant.isPending}
                onPress={() => send(turn.text, true)} />
            ) : null}
          </View>
        ))}
      </ScrollView>

      {conversing ? (
        <ConversationBar state={conversation.state} status={conversation.status} level={conversation.level}
          pauseMs={pauseMs} onPauseMsChange={(ms) => setPauseMs(() => ms)}
          onPause={conversation.pause} onResume={conversation.resume} onSendNow={conversation.sendNow} onEdit={conversation.edit}
          onStop={() => { const words = conversation.close(); if (words) setText(words); }}
          onMealDay={hasCard ? () => { const id = lastReview.current; if (id !== null) setTimeout(() => reviews.current.get(id)?.openMealDay(), 300); } : undefined} />
      ) : (
        <Composer value={text} onChange={setText} onSend={send} sending={assistant.isPending} listenToken={listenToken}
          onConversation={() => { conversation.open(text); setText(''); }} />
      )}
    </KeyboardAvoidingView>
  );
}

function Response({ r, joined, reviewRef }: { r: AssistantResponse; joined: string | null; reviewRef: (h: ReviewHandle | null) => void }) {
  const t = useTheme();
  const [about, setAbout] = useState(false);
  const sources = nutritionSources(r);
  const line = sourceLine(sources);
  const fallback = r.interpreter === 'RulesFallback';
  // One discreet footer: where the numbers come from (only sources really in the answer), details behind ⓘ.
  const footer = `${line ?? 'How this was answered'}${fallback ? ' · Claude unavailable' : ''}`;
  return (
    <View style={{ gap: t.space.sm, borderLeftWidth: 3, borderLeftColor: t.colors.primaryLight, paddingLeft: t.space.md }}>
      {/* A joined follow-up says what it added to the card above; its own reply would point at a card it doesn't have. */}
      <AppText variant="body" tone="secondary" accessibilityLiveRegion={joined ? 'polite' : undefined}>{joined ?? cardReply(r) ?? r.reply}</AppText>
      {!joined && r.foodMatches.length ? <ReviewCard response={r} ref={reviewRef} /> : null}
      <EntryEditsCard response={r} />
      <OtherResults r={r} />
      {joined ? null : (
        <Pressable onPress={() => setAbout(true)} accessibilityRole="button" accessibilityLabel={`${footer}. About this answer`}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: t.sizes.touch, alignSelf: 'flex-start', paddingRight: t.space.sm, borderRadius: t.radii.button }, pressed && { backgroundColor: t.colors.surfaceMuted }]}>
          <AppText variant="caption" tone="secondary">{footer}</AppText>
          <Info size={16} strokeWidth={2} color={t.colors.textSecondary} />
        </Pressable>
      )}
      <BottomSheet visible={about} onClose={() => setAbout(false)} title="About this answer"
        footer={<PrimaryButton label="Done" onPress={() => setAbout(false)} fullWidth />}>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: t.space.md }}>
          <View style={{ gap: 2 }}>
            <AppText variant="label" tone="secondary">Nutrition</AppText>
            <AppText variant="body">{line ? `${line}${sources.includes('USDA') ? ' (FoodData Central)' : ''}. Each food’s details show its exact entry.` : 'This answer has no nutrition numbers.'}</AppText>
          </View>
          <View style={{ gap: 2 }}>
            <AppText variant="label" tone="secondary">Understanding your words</AppText>
            <AppText variant="body">{interpreterLine(r)}. {r.interpreter === 'Claude' || r.usedLanguageModel ? 'Claude only reads what you said and suggests recipes; it never supplies nutrition numbers.' : ''}</AppText>
            {r.interpreterNote && fallback ? <AppText variant="secondary" tone="secondary">{r.interpreterNote}</AppText> : null}
          </View>
          <View style={{ gap: 2 }}>
            <AppText variant="label" tone="secondary">Limits</AppText>
            <AppText variant="secondary" tone="secondary">
              Amounts marked “Assumed amount” weren’t said, so a typical portion is used: check them. Nutrients a food has no data
              for are left out of totals, not counted as zero. Totals here are a preview; what you log is worked out again when it’s saved.
            </AppText>
          </View>
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

function Thinking({ text }: { text: string }) {
  const label = pendingLabel(text);
  const t = useTheme();
  return (
    <AppCard style={{ gap: t.space.sm }} >
      <View accessible accessibilityLabel={label} accessibilityLiveRegion="polite" style={{ gap: t.space.sm }}>
        <AppText variant="secondary" tone="muted">{label}</AppText>
        <Skeleton width="70%" height={14} />
        <Skeleton width="45%" height={14} />
      </View>
    </AppCard>
  );
}
