# Voice input

Two ways to speak to Ask. Both use the phone's (or browser's) own speech recognizer through `expo-speech-recognition`:
free, no paid audio API, on-device where the phone has the language installed. Answers are text only.

| | Tap-to-talk mic | Conversation mode |
|---|---|---|
| Start | Mic button (also Today's mic) | **Conversation** button (waveform) next to the mic |
| Listening | One utterance; ends at the recognizer's own end of speech | Continuous: silence ends a segment, not the session |
| Sends | When the recognizer finishes | After your pause (configurable), when you say "send", or Send |
| Code | `components/VoiceButton.tsx` | `features/voice/*` |

## Conversation mode

- **When a message is finished.** The recognizer never decides. Our timer starts at your last word: after 1 s of
  quiet the bar shows "Still listening · sends in N s" with a filling bar, and any new word resets it. Pause choices:
  2, 3 (default), 5, 8, 10 s, or "Only when I say" (never by timer). Saying "send" or "send it" at the very end sends at
  once (the word is removed); Send always works. The choice is saved on the device (`intakegrid.voice.pauseMs`).
- **One message at a time.** Words said while an answer is pending are finished by the same timer and queued; they
  go the moment the answer arrives. The same words within 10 s are sent once (double taps, a recognizer repeating
  itself), except commands the screen marks as repeatable (`isRepeatable`; in Ask, "undo" and "redo": saying "undo"
  twice steps back twice). Food requests keep the protection. Filler-only messages ("um") aren't sent.
  - Exception: words the screen marks as urgent go at once (`isUrgent`; in Ask, "scratch that", "undo", "cancel that"), so
    "scratch that" cancels the request it's waiting behind instead of undoing something older. The cancelled answer is
    then ignored; words queued in between come back to edit (not sent by themselves). Each send has an id, so a late
    answer to a cancelled or discarded message can't complete a newer one (review 121-B).
  - **Start over discards** the queue and unsent words, ignores the answer in flight and turns the microphone off
    (`discard`); it never turns it back on. A cancelled or discarded message doesn't count as sent, so repeating it at
    once isn't dropped as a duplicate (#123 review). Undo or Restore brings the words back once, to edit, still paused (121-A, 121-D).
- **Words are never dropped.** If the recognizer stops by itself, its current guess is kept and listening restarts;
  a repeat of the last words across the restart is removed; nothing is sent during a restart. A failed send puts the
  words back and waits for a tap (no retry loop). Pausing, going offline, a permission problem and Stop all keep the
  words (Stop hands them to the normal text box).
- **Microphone off** when you leave Ask, when the app goes to the background (it stays off until you tap Resume), after
  2 minutes of quiet, and after 5 failed restarts in a row ("The microphone keeps stopping"). It never turns back on by
  itself: coming back to Ask shows it paused, with your words and the open card kept, until you tap Resume (owner's
  privacy rule, 2026-12-18; build 60 briefly resumed on return).
- **The bar** (2026-12-18, refined from the owner's mockup): one slim ~56 dp row at the bottom with a mint mic icon, the
  status and your words (tap to edit) with a small live waveform while listening, a one-tap **Pause** (Resume while
  paused), Send when there's something to send, and ⋯ for the Voice sheet: mic status, Pause/Resume, **Meal and day** of
  the open card (opens the card's own sheet), **End voice conversation** (back to typing; the card is kept, unsent words
  go to the text box), the pause length, and Done.
- **States** (icon + words, never colour alone): Listening, take your time · Still listening · sends in N s ·
  Working on it… · Your turn · Paused, your words are kept · Offline, your words are kept · Microphone is off · The phone’s speech service is blocked ·
  Voice input isn't available here. Live announcements are off while listening, so a screen reader's voice isn't
  written down as yours.
- **Editing.** Tap your words to edit; listening pauses. Send sends the edit and listening carries on; Resume carries on
  without sending.
- **Each message is a normal Ask message.** Nothing is logged without a tap, as before. A follow-up that only names
  more foods ("and an apple") adds them to the review card that's still open (see LOGGING.md, "Follow-ups add to the
  open card"). Changing a food on the open card by voice ("make that two") isn't done yet.

### Code

- `features/voice/conversation.ts`: the transcript builder and the state machine, pure (no React or speech library).
  Every timing case is in `conversation.test.ts` with a fake clock and recognizer.
- `features/voice/engine.ts`: the recognizer adapter (`SpeechEngine`): continuous, interim results, punctuation,
  food words, on-device when `getSupportedLocales` lists the language as installed (falls back to the platform recognizer if the on-device service refuses, including Android's "insufficient permissions", error 9). "Microphone is off" means Intake Grid's own permission is denied; a refusal by the phone's speech service (Speech Services by Google / the Google app) is shown separately, with the phone's message. Another
  engine (for example a local streaming model) only has to implement `SpeechEngine`.
- `features/voice/useConversation.ts`: connects them; 250 ms clock while listening, `AppState` for backgrounding.
- `features/voice/ConversationBar.tsx`: the slim bar. Reusable: the screen passes `send(text) → Promise<boolean>`.
- Browser tests: `mobile/e2e/voice.e2e.mjs` drive a fake `webkitSpeechRecognition`.

### Platforms

- Android 13+: continuous mode streams the microphone to the recognizer as a segmented session (no beeps).
  Android 12 and older: continuous mode is emulated with long silence limits that Google's recognizer may ignore,
  so expect automatic restarts.
- iOS: continuous; server recognition may be time-limited, which restarts handle; on-device for English is preferred.
- Web (Chrome, Edge, Safari): Chrome's recognition runs on Google's servers (not on-device) and ends on network loss;
  restarts and "Offline" handle it. Firefox has no speech recognition: the bar says voice isn't available.

## Tap-to-talk fixes (same release)

Words typed before tapping the mic stay in front of what you say; the mic stops when you leave the screen or the app;
"Didn't catch that" when nothing was heard; it ignores recognition it didn't start (conversation mode, another screen's mic).

## Checks on a phone (not possible in CI)

1. Ask → Conversation. Say "two eggs", stay quiet 2 s: "Still listening · sends in 1 s", nothing sent. Say "and toast",
   stay quiet: one message "two eggs and toast" after 3 s; then "Your turn".
2. Settings (…) → 10 s. Pause 5 s mid-sentence: nothing sent, the microphone stays on (Android's green dot stays).
   Pause 10 s: sent.
3. "Only when I say": talk with long pauses for a minute; nothing is sent until "… send" or Send.
4. Say two sentences with a pause between them: one message.
5. While "Working on it…", say another item: it's sent right after the answer, not before.
6. Switch to another app for a few seconds: the green microphone dot goes off; back in Ask the bar says Paused and
   stays off until Resume. Leave Ask (another tab): the dot goes off.
7. Airplane mode, then speak: either on-device recognition carries on, or the bar says Offline and keeps the words.
   A send while offline: "Couldn't send…", words back.
8. Leave it listening in silence for 2 minutes: "Paused after 2 minutes of quiet", microphone off.
9. TalkBack on: the bar's states are announced when not listening, and TalkBack's speech isn't transcribed.
10. Tap-to-talk: type "two eggs", tap the mic, say "and toast": "two eggs and toast" is sent.
11. Web (Chrome on the computer): conversation mode works, pauses don't send early, closing the tab or switching tabs
    stops the microphone indicator.

## Android microphone permission (fixed 2026-12-18)

Until build 54, voice never worked in the APK: expo-image-picker's `"microphonePermission": false` in `app.json` makes its
plugin strip `RECORD_AUDIO` from the manifest (`tools:node="remove"`), whatever other libraries ask for, so Android refused the
microphone without asking. The web build was unaffected. That option is gone, and `src/features/voice/permissions.test.ts`
fails if a plugin option strips the microphone again. Check a new APK with
`unzip -p IntakeGrid.apk AndroidManifest.xml | strings -el | grep RECORD_AUDIO`.
