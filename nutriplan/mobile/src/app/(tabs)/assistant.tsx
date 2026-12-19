import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useAssistant } from '@/api/hooks';
import type { AssistantResponse } from '@/api/types';
import { AppCard, AppText, BottomSheet, FilterChip, IconButton, ListRow, PrimaryButton, SecondaryButton, Skeleton, TextButton, useSnackbar, useSnackbarLift } from '@/components/ds';
import { Ellipsis, History, Info, Redo2, RotateCcw } from '@/components/ds/icons';
import { Composer } from '@/features/ask/Composer';
import { EntryEditsCard } from '@/features/ask/EntryEditsCard';
import { OtherResults } from '@/features/ask/OtherResults';
import { ReviewCard, addingLabel, aimsAtSaved, applyCommand, cardReply, joinCard, newCard, soFar, type ReviewHandle } from '@/features/ask/ReviewCard';
import { historyCommand } from '@/features/ask/followUp';

import { mealLabel } from '@/features/ask/MealDayPicker';
import {
  addCard, change, emptySession, lastStep, latestCard, live, markSaved, nextStep, openCard, record, redo, startOverMessage, undo, unsaved,
  type Card, type Session, type Turn,
} from '@/features/ask/session';
import { interpreterLine, nutritionSources, sourceLine } from '@/features/ask/sources';
import { pendingLabel } from '@/features/ask/loading';
import { today } from '@/lib/format';
import { usePersistedState } from '@/lib/persisted';
import { ConversationBar } from '@/features/voice/ConversationBar';
import { DEFAULT_PAUSE_MS, transcriptText } from '@/features/voice/conversation';
import { useConversation } from '@/features/voice/useConversation';
import { useTheme } from '@/theme/ThemeProvider';

/** Words that cancel a request still being answered: they skip voice mode's queue. */
const isCancelWord = (m: string) => historyCommand(m) === 'undo';
/** Undo and Redo said twice in a row mean two steps, so they're exempt from voice mode's repeat filter. */
const isHistoryStep = (m: string) => { const c = historyCommand(m); return c === 'undo' || c === 'redo'; };

const examples = ['2 eggs and toast for breakfast', 'Plan salmon and rice for Friday dinner', 'What could I eat to hit my protein?', 'What can I make with what I have?'];

/** What Start over put aside, so Undo can bring it back (until new work starts). */
type Cleared = { session: Session; text: string };

/**
 * Ask: say or type what you ate (or want to plan, or are looking for). Foods come back as one meal draft with USDA
 * matches, amounts and calories, shown under the latest reply that changed it. Nothing is logged until you tap Log.
 * Undo, redo and Start over work on the session (`features/ask/session.ts`), the same for voice, typing and touch.
 */
export default function AskScreen() {
  const t = useTheme();
  const snackbar = useSnackbar();
  const liftSnackbar = useSnackbarLift();   // keeps the snackbar above the composer / voice bar
  const navigation = useNavigation();
  const [text, setTextState] = useState('');
  // The composer's words, also read by callbacks made earlier (the Start over snackbar's Undo).
  const textRef = useRef('');
  const setText = (v: string) => { textRef.current = v; setTextState(v); };
  const { listen } = useLocalSearchParams<{ listen?: string }>();
  const [listenToken, setListenToken] = useState<string | undefined>(listen);
  useEffect(() => { if (listen) setListenToken(listen); }, [listen]);
  const assistant = useAssistant();
  const scroll = useRef<ScrollViewInstance>(null);
  // Android draws edge to edge, so the window doesn't resize for the keyboard: pad by its height on both platforms.
  const headerHeight = useHeaderHeight();

  // The session, read synchronously through the ref (an answer can arrive before the screen re-renders).
  const [session, setSessionState] = useState<Session>(emptySession);
  const sessionRef = useRef(session);
  const update = useCallback((f: (s: Session) => Session) => { sessionRef.current = f(sessionRef.current); setSessionState(sessionRef.current); }, []);
  const turns = session.turns;
  const setTurn = (id: number, f: (x: Turn) => Turn) => update((s) => ({ ...s, turns: s.turns.map((x) => (x.id === id ? f(x) : x)) }));

  // One request at a time: the turn being answered. A ref, since conversation mode sends its next message the moment an
  // answer arrives. `epoch` changes on Start over, so a late answer from before it is ignored.
  const asking = useRef<number | null>(null);
  const [pending, setPending] = useState(false);
  const epoch = useRef(0);
  // A card being saved: no undo, correction or Start over until it's done.
  const saving = useRef<number | null>(null);
  const reviews = useRef(new Map<number, ReviewHandle>());
  const [cleared, setClearedState] = useState<Cleared | null>(null);
  const clearedRef = useRef<Cleared | null>(null);
  const setCleared = (c: Cleared | null) => { clearedRef.current = c; setClearedState(c); };
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Follow the conversation to its newest message with one smooth scroll once the new content is laid out, rather than
  // on timers that race the layout (two timed scrolls plus a card moving made the screen jump). A request stays open
  // briefly, so a reply and the card moving under it are followed together.
  const followUntil = useRef(0);
  const followFrame = useRef<number | null>(null);
  const scrollToEnd = () => { followUntil.current = Date.now() + 800; };
  const followEnd = () => {
    if (Date.now() > followUntil.current) return;
    if (followFrame.current !== null) cancelAnimationFrame(followFrame.current);
    followFrame.current = requestAnimationFrame(() => { followFrame.current = null; scroll.current?.scrollToEnd({ animated: true }); });
  };
  const totalOf = (id: number) => soFar(sessionRef.current.cards[id]?.draft.items ?? []);

  const ask = async (id: number, message: string, generateIdeas?: boolean): Promise<boolean> => {
    setTurn(id, () => ({ id, text: message, generateIdeas }));
    const mine = epoch.current;
    asking.current = id;
    setPending(true);
    try {
      const response = await assistant.mutateAsync({ text: message, date: today(), generateIdeas });
      const turn = sessionRef.current.turns.find((x) => x.id === id);
      if (epoch.current !== mine || !turn || turn.canceled) return true;   // canceled or cleared: a late answer changes nothing
      const open = generateIdeas ? null : openCard(sessionRef.current);
      const joined = open ? joinCard(open, response, `${id}:`) : null;
      if (open && joined) {
        update((s) => change(s, open.id, joined.after, joined.label, id));
        setTurn(id, (x) => ({ ...x, response, reply: joined.reply, card: open.id }));
      } else if (response.foodMatches.length) {
        const card = newCard(id, response);
        // After a logged meal, a follow-up starts a separate draft, and says so.
        const prev = latestCard(sessionRef.current);
        const again = prev?.saved && !card.planning && !prev.planning && prev.saved.meal === card.draft.meal && prev.saved.date === card.draft.date;
        const name = mealLabel(card.draft.meal).toLowerCase();
        update((s) => addCard(s, card, addingLabel(response)));
        setTurn(id, (x) => ({ ...x, response, card: id,
          reply: again ? `Started a new ${name} entry with ${response.foodMatches.map((g) => g.text.replace(/^(and|also|plus|with)\s+/i, '')).join(' and ')}. Your previous ${name} is already logged.` : undefined }));
      } else {
        setTurn(id, (x) => ({ ...x, response }));
      }
      scrollToEnd();
      return true;
    } catch (e) {
      // Cancelled or cleared: the failure is as stale as a late answer would be. Report it handled, so voice mode doesn't
      // put the cancelled words back.
      if (epoch.current !== mine || sessionRef.current.turns.find((x) => x.id === id)?.canceled) return true;
      setTurn(id, (x) => ({ ...x, error: e instanceof Error ? e.message : String(e) }));
      scrollToEnd();
      return false;
    } finally {
      if (asking.current === id) { asking.current = null; setPending(false); }
    }
  };

  /** A reply worked out on the phone, as its own turn. */
  const localTurn = (id: number, message: string, reply: string, extra?: Partial<Turn>) =>
    update((s) => ({ ...s, turns: [...s.turns, { id, text: message, reply, ...extra }] }));

  const doUndo = (anchor?: number): { reply: string; card?: number } => {
    if (saving.current !== null) return { reply: 'Saving this meal. One moment.' };
    const r = undo(sessionRef.current, anchor);
    if (!r) return { reply: 'No meal changes to undo.' };
    update(() => r.session);
    return { reply: `Undid ${r.step.label}. ${totalOf(r.step.card)}`, card: r.step.card };
  };
  const doRedo = (anchor?: number): { reply: string; card?: number } => {
    if (saving.current !== null) return { reply: 'Saving this meal. One moment.' };
    const r = redo(sessionRef.current, anchor);
    if (!r) return { reply: 'Nothing to redo.' };
    update(() => r.session);
    return { reply: `Redid ${r.step.label}. ${totalOf(r.step.card)}`, card: r.step.card };
  };
  /** The Undo button on the card and the snackbars: no turn, the card stays where it is. */
  const undoByTap = () => { const r = doUndo(); snackbar(r.card !== undefined ? { message: r.reply, actionLabel: 'Redo', onAction: redoByTap } : { message: r.reply }); };
  const redoByTap = () => { const r = doRedo(); snackbar(r.card !== undefined ? { message: r.reply, actionLabel: 'Undo', onAction: undoByTap } : { message: r.reply }); };

  const send = (message: string, generateIdeas?: boolean): Promise<boolean> => {
    const m = message.trim();
    if (!m) return Promise.resolve(false);
    const history = generateIdeas ? null : historyCommand(m);
    if (history === 'reset') { if (!generateIdeas) setText(''); startOver(); return Promise.resolve(true); }
    const id = Date.now();
    if (asking.current !== null) {
      // "Scratch that" while an answer is on its way cancels that request; the meal stays as it was.
      if (history !== 'undo') return Promise.resolve(false);
      const pendingId = asking.current;
      asking.current = null;
      setPending(false);
      update((s) => ({ ...s, turns: [...s.turns.map((x) => (x.id === pendingId ? { ...x, canceled: true } : x)), { id, text: m, reply: 'Canceled that request.' }] }));
      setText('');
      scrollToEnd();
      return Promise.resolve(true);
    }
    setCleared(null);   // new work ends the chance to restore a cleared conversation
    if (!generateIdeas) setText('');
    scrollToEnd();
    if (history === 'undo' || history === 'redo') {
      const r = history === 'undo' ? doUndo(id) : doRedo(id);
      localTurn(id, m, r.reply, r.card !== undefined ? { card: r.card } : undefined);
      return Promise.resolve(true);
    }
    if (history === 'unclear') {
      localTurn(id, m, 'Do you mean the last change to the meal? Say “undo”, or tap Undo on the meal card.');
      return Promise.resolve(true);
    }
    // "Remove the apple", "make that one ounce", "for lunch": changes to the open card are made here, without asking the server.
    const open = generateIdeas ? null : openCard(sessionRef.current);
    if (open) {
      const c = saving.current === open.id ? { reply: 'Saving this meal. One moment.' } : applyCommand(open, m);
      if (c) {
        if (c.after && c.label) update((s) => change(s, open.id, c.after!, c.label!, id));
        localTurn(id, m, c.reply, { card: open.id });
        return Promise.resolve(true);
      }
    } else {
      const last = latestCard(sessionRef.current);
      if (last?.saved && aimsAtSaved(last, m)) {
        localTurn(id, m, last.planning ? 'That meal is already planned. You can change it in Week.' : 'That meal is already logged. You can change it in Today.',
          { link: { label: last.planning ? 'View in Week' : 'View in Today', date: last.saved.date, planning: last.planning } });
        return Promise.resolve(true);
      }
    }
    update((s) => ({ ...s, turns: [...s.turns, { id, text: m }] }));
    return ask(id, m, generateIdeas);
  };

  // Conversation mode: keeps listening, sends each finished message here, one at a time (docs/VOICE.md).
  const [pauseMs, setPauseMs] = usePersistedState<number>('intakegrid.voice.pauseMs', DEFAULT_PAUSE_MS);
  // "Scratch that" mustn't wait behind the request it cancels (review 121-B): voice hands it over at once.
  const conversation = useConversation({ send: (m) => send(m), pauseMs, isUrgent: isCancelWord, isRepeatable: isHistoryStep });
  const conversing = conversation.state.phase !== 'off';
  // Tabs stay mounted when you switch away, so leaving Ask must turn the microphone off explicitly. It never turns
  // back on by itself: coming back shows it paused, with your words and the open card kept, until you tap Resume.
  const { leave } = conversation;
  useFocusEffect(useCallback(() => () => leave(), [leave]));

  /** Typed and dictated words not sent yet, read now (callbacks can outlive a render). */
  const unsentWords = () => [textRef.current.trim(), conversation.unsent()].filter(Boolean).join(' ');

  /** Start over: straight away when nothing unlogged would be lost (with Undo), otherwise after the confirmation sheet. */
  const startOver = () => {
    setMenuOpen(false);
    if (saving.current !== null) { snackbar({ message: 'Saving a meal. Start over when it’s done.' }); return; }
    const u = unsaved(sessionRef.current, unsentWords());
    if (!u.foods && !u.pending && !u.typed) reset();
    else setConfirmReset(true);
  };
  const reset = () => {
    setConfirmReset(false);
    const before = sessionRef.current;
    if (!before.turns.length && !unsentWords()) return;
    const hadDraft = Object.values(before.cards).some((c) => !c.saved && c.draft.items.length);
    // Typed words and unsent dictation both go aside (review 121-D). Voice mode drops its queue and ignores the answer
    // it was waiting for, so nothing from the old conversation can be sent into the new one (121-A). The microphone
    // goes off and stays off.
    const words = [textRef.current.trim(), conversation.discard()].filter(Boolean).join(' ');
    setCleared({ session: before, text: words });
    epoch.current++;
    asking.current = null;
    setPending(false);
    update(() => emptySession);
    setText('');
    snackbar({ message: hadDraft ? 'Conversation and draft cleared.' : 'Conversation cleared.', actionLabel: 'Undo', onAction: restore, durationMs: 8000 });
  };
  /** Brings back the cleared conversation and drafts. A request that was still running comes back as text to send again. */
  const restore = () => {
    const c = clearedRef.current;
    setMenuOpen(false);
    if (!c) { snackbar({ message: 'You’ve started something new, so the cleared conversation can’t be restored.' }); return; }
    // New work since clearing (a message, typed or spoken words) retires the restore, even from an older snackbar (121-C).
    if (sessionRef.current.turns.length || unsentWords()) {
      setCleared(null);
      snackbar({ message: 'You’ve started something new, so the cleared conversation can’t be restored.' });
      return;
    }
    const stillPending = c.session.turns.filter((x) => !x.response && !x.error && !x.reply && !x.canceled);
    update(() => ({ ...c.session, turns: c.session.turns.filter((x) => !stillPending.includes(x)) }));
    // The words come back once, to edit: in the voice bar if it's open (it stays paused), otherwise in the text box.
    const words = [...stillPending.map((x) => x.text), c.text.trim()].filter(Boolean).join(' ');   // oldest first
    if (words && conversation.isOn()) conversation.edit(words);   // read now: this may run from an older snackbar
    else if (words) setText(words);
    setCleared(null);
    const drafts = Object.values(c.session.cards).some((x) => !x.saved);
    snackbar({ message: drafts ? 'Meal and conversation restored.' : 'Conversation restored.' });
  };

  // "⋯" in the header: Start over, Redo and Restore (microphone settings stay in the voice bar's own menu).
  useEffect(() => {
    navigation.setOptions({ headerRight: () => <IconButton icon={Ellipsis} label="Conversation options" onPress={() => setMenuOpen(true)} /> });
  }, [navigation]);

  const redoNext = nextStep(session);
  const undoNext = lastStep(session);
  const voiceWords = transcriptText(conversation.state.transcript) || conversation.state.queued || '';
  const canRestore = !!cleared && !turns.length && !text.trim() && !voiceWords;
  const u = unsaved(session, [text, voiceWords].join(' '));
  const openId = openCard(session)?.id ?? null;

  // Cards are siblings of the turns, keyed by card, so moving one under a newer reply reorders it instead of remounting it
  // (which reset its sheets and made it flicker). The negative margin keeps it as close to its reply as before.
  const renderCard = (card: Card) => (
    <View key={`card-${card.id}`} style={{ marginTop: t.space.sm - t.space.lg }}>
    <ReviewCard card={card} undoLabel={undoNext?.card === card.id ? undoNext.label : null}
      ref={(h) => { if (h) reviews.current.set(card.id, h); else reviews.current.delete(card.id); }}
      onChange={(after, label) => update((s) => change(s, card.id, after, label))}
      onLive={(f) => update((s) => (s.cards[card.id] ? live(s, card.id, f(s.cards[card.id].draft)) : s))}
      onRecord={(before, label) => update((s) => (s.cards[card.id] ? record(s, card.id, before, label(s.cards[card.id].draft)) : s))}
      onUndo={undoByTap}
      onSaved={(saved) => update((s) => markSaved(s, card.id, saved))}
      onBusy={(b) => { saving.current = b ? card.id : null; }} />
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.colors.background }} behavior="padding" keyboardVerticalOffset={Platform.OS === 'web' ? 0 : headerHeight}>
      <ScrollView ref={scroll} style={noAnchor} keyboardShouldPersistTaps="handled" onContentSizeChange={followEnd}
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

        {turns.flatMap((turn) => {
          const anchored = Object.values(session.cards).filter((c) => c.anchor === turn.id);
          // A logged meal folds the turns that built it into its receipt; unrelated answers stay.
          if (turn.folded) return anchored.map(renderCard);
          return [
            <View key={`turn-${turn.id}`} style={{ gap: t.space.sm }}>
              <View style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: t.colors.primaryLight, borderRadius: t.radii.card, borderBottomRightRadius: 6, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm }}>
                <AppText variant="body">{turn.text}</AppText>
              </View>
              {turn.canceled ? <AppText variant="secondary" tone="muted">Canceled</AppText> : null}
              {turn.reply && !turn.response ? (
                <View style={{ borderLeftWidth: 3, borderLeftColor: t.colors.primaryLight, paddingLeft: t.space.md, gap: t.space.xs }}>
                  <AppText variant="body" tone="secondary" accessibilityLiveRegion="polite">{turn.reply}</AppText>
                  {turn.link ? (() => { const link = turn.link; return (
                    <View style={{ flexDirection: 'row' }}>
                      <TextButton label={link.label} onPress={() => router.push(link.planning ? '/plan' : { pathname: '/', params: { date: link.date } })} />
                    </View>
                  ); })() : null}
                </View>
              ) : null}
              {!turn.response && !turn.error && !turn.reply && !turn.canceled ? <Thinking text={turn.text} /> : null}
              {turn.error ? (
                <AppCard style={{ gap: t.space.sm }}>
                  <AppText variant="body" tone="error" accessibilityLiveRegion="polite">{turn.error}</AppText>
                  <View style={{ flexDirection: 'row' }}><SecondaryButton label="Try again" disabled={pending} onPress={() => ask(turn.id, turn.text, turn.generateIdeas)} /></View>
                </AppCard>
              ) : null}
              {turn.response ? <Response r={turn.response} reply={turn.reply ?? null} /> : null}
            </View>,
            ...anchored.map(renderCard),
            ...(turn.response?.canGenerateIdeas && turn === turns[turns.length - 1] ? [
              <View key={`ideas-${turn.id}`} style={{ marginTop: t.space.sm - t.space.lg }}>
                <SecondaryButton label="Generate 2 new ideas" disabled={pending} onPress={() => send(turn.text, true)} />
              </View>,
            ] : []),
          ];
        })}
      </ScrollView>

      <View onLayout={liftSnackbar}>
      {conversing ? (
        <ConversationBar state={conversation.state} status={conversation.status} level={conversation.level}
          pauseMs={pauseMs} onPauseMsChange={(ms) => setPauseMs(() => ms)}
          onPause={conversation.pause} onResume={conversation.resume} onSendNow={conversation.sendNow} onEdit={conversation.edit}
          onStop={() => { const words = conversation.close(); if (words) setText(words); }}
          onMealDay={openId !== null ? () => setTimeout(() => reviews.current.get(openId)?.openMealDay(), 300) : undefined} />
      ) : (
        <Composer value={text} onChange={(v) => { setText(v); if (v.trim()) setCleared(null); }} onSend={send} sending={pending && historyCommand(text) !== 'undo'} listenToken={listenToken}
          onConversation={() => { conversation.open(text); setText(''); }} />
      )}
      </View>

      <BottomSheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Conversation options">
        <View style={{ gap: t.space.xs }}>
          <ListRow icon={RotateCcw} title="Start over" hint="Clear this conversation. Logged meals won’t change." onPress={startOver} />
          {redoNext ? <ListRow icon={Redo2} title="Redo last change" hint={`Redo ${redoNext.label}`} onPress={() => { setMenuOpen(false); redoByTap(); }} /> : null}
          {canRestore ? <ListRow icon={History} title="Restore cleared conversation" onPress={restore} /> : null}
        </View>
      </BottomSheet>
      <BottomSheet visible={confirmReset} onClose={() => setConfirmReset(false)} title="Start over?"
        footer={<>
          <SecondaryButton label="Start over" tone="danger" onPress={reset} fullWidth />
          <SecondaryButton label={u.foods ? 'Keep meal' : 'Cancel'} onPress={() => setConfirmReset(false)} fullWidth />
        </>}>
        <AppText variant="body" tone="secondary">{startOverMessage(u)}</AppText>
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}

/** An answer from Ask. `reply`: a short reply worked out on the phone instead of Ask's own (a follow-up that joined the open card). */
function Response({ r, reply }: { r: AssistantResponse; reply: string | null }) {
  const t = useTheme();
  const [about, setAbout] = useState(false);
  const sources = nutritionSources(r);
  const line = sourceLine(sources);
  const fallback = r.interpreter === 'RulesFallback';
  // One discreet footer: where the numbers come from (only sources really in the answer), details behind ⓘ.
  const footer = `${line ?? 'How this was answered'}${fallback ? ' · Claude unavailable' : ''}`;
  return (
    <View style={{ gap: t.space.sm, borderLeftWidth: 3, borderLeftColor: t.colors.primaryLight, paddingLeft: t.space.md }}>
      <AppText variant="body" tone="secondary" accessibilityLiveRegion={reply ? 'polite' : undefined}>{reply ?? cardReply(r) ?? r.reply}</AppText>
      <EntryEditsCard response={r} />
      <OtherResults r={r} />
      {reply && r.foodMatches.length ? null : (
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

/**
 * The conversation only grows at the bottom and follows itself (`followEnd`), so the browser's scroll anchoring is off: when
 * the review card moves under a new reply, Chrome loses its anchor and snaps the list to the top before our scroll starts.
 * Web only (a CSS property React Native doesn't know).
 */
const noAnchor = Platform.OS === 'web' ? ({ flex: 1, overflowAnchor: 'none' } as unknown as { flex: number }) : { flex: 1 };
