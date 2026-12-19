# Ask history review for Claude

[PR #121](https://github.com/sunbot/intake-grid/pull/121) · Reviewed by Codex at `0f03833` · 2026-12-19

**Historical initial review: four findings.** The later resolution sections and current revision determine whether any item remains open. Start with the two voice issues when rechecking the original scope. Recheck the current branch before editing. Keep the fixes focused on Ask history and voice coordination. Preserve explicit logging, duplicate protection, local undo and the rule that only Today can change logged food.

The 5 session tests and 7 follow-up tests passed in isolation under Node 24. The first two findings were reproduced at the voice reducer level. The other two come from code inspection. No full gate, Android, TalkBack or end-to-end voice run was performed for this review.

## High priority

### 121-A · Start over can send queued words into the new session

[Ask reset](https://github.com/sunbot/intake-grid/blob/0f038336c3fca42bfaa0ded6663b71a5d10f50ca/nutriplan/mobile/src/app/%28tabs%29/assistant.tsx#L195-L215) pauses capture. [Pause](https://github.com/sunbot/intake-grid/blob/0f038336c3fca42bfaa0ded6663b71a5d10f50ca/nutriplan/mobile/src/features/voice/conversation.ts#L285-L291) retains queued words. [Completion](https://github.com/sunbot/intake-grid/blob/0f038336c3fca42bfaa0ded6663b71a5d10f50ca/nutriplan/mobile/src/features/voice/conversation.ts#L304-L314) submits them even while paused. The [stale response guard](https://github.com/sunbot/intake-grid/blob/0f038336c3fca42bfaa0ded6663b71a5d10f50ca/nutriplan/mobile/src/app/%28tabs%29/assistant.tsx#L81-L84) returns success to the voice hook, so discarding the first response can still trigger the second request.

**Reproduce.** Delay “add fish”, queue “and an apple”, confirm Start over, then resolve the first request. The reducer emits a send for the apple while paused.

**Acceptance test.** Reset invalidates the voice queue, partial transcript and outstanding callbacks. Neither success nor failure from the old session can submit words, restore stale text, or complete a newer request. Test a new session started before the old response arrives. Keep ordinary Pause resumable. Restore may recover unsent words for editing, with the microphone off.

### 121-B · Spoken “scratch that” waits behind the request it should cancel

[Voice submission](https://github.com/sunbot/intake-grid/blob/0f038336c3fca42bfaa0ded6663b71a5d10f50ca/nutriplan/mobile/src/features/voice/conversation.ts#L180-L188) queues the command before [Ask cancellation](https://github.com/sunbot/intake-grid/blob/0f038336c3fca42bfaa0ded6663b71a5d10f50ca/nutriplan/mobile/src/app/%28tabs%29/assistant.tsx#L139-L151) receives it. A pending recipe answer can complete first, leaving Undo to remove a food from an earlier, unrelated action.

**Reproduce.** Add an apple, delay a recipe request, then say “scratch that”. The reducer queues the command. Resolve the recipe request and observe which action is undone.

**Acceptance test.** A standalone cancellation command reaches the pending Ask request immediately. Discard late results, preserve the apple and its undo history, and announce “Canceled that request.” Cover voice and typing, success and failure. Keep ordinary follow-ups queued. Never cancel a diary save as if it were an interpretation request.

## Medium priority

### 121-C · Restore can replace newly typed words

[Restore and menu eligibility](https://github.com/sunbot/intake-grid/blob/0f038336c3fca42bfaa0ded6663b71a5d10f50ca/nutriplan/mobile/src/app/%28tabs%29/assistant.tsx#L218-L238) check for turns but allow a nonempty composer. Clear a draft, type “two eggs” without sending, then activate the snackbar Undo or menu Restore.

**Acceptance test.** Starting new input retires recovery of the cleared session. Guard both actions against current input, including a snackbar callback created before typing. Verify “two eggs” survives and that immediate restore still works before new work begins.

### 121-D · Start over overlooks unsent dictation

[Reset and recovery](https://github.com/sunbot/intake-grid/blob/0f038336c3fca42bfaa0ded6663b71a5d10f50ca/nutriplan/mobile/src/app/%28tabs%29/assistant.tsx#L195-L225) inspect composer text. [Voice mode](https://github.com/sunbot/intake-grid/blob/0f038336c3fca42bfaa0ded6663b71a5d10f50ca/nutriplan/mobile/src/app/%28tabs%29/assistant.tsx#L305-L313) holds the transcript separately. Dictate without sending, pause and choose Start over. With no prior turns the early return can leave the words in place. With a draft the confirmation can omit them.

**Acceptance test.** Include unsent dictation in the discard warning. Cancel preserves it. Confirm clears it. Restore returns the words exactly once as editable text, without sending or restarting capture. Test with and without an existing meal.

## Verification and handoff

Add reducer regression tests and a test covering the voice hook and Ask together. Check both restore actions on web and the microphone state on Android with TalkBack. Report any checks that remain unverified. Follow the repository gate in [AGENTS.md](../../../AGENTS.md).

In the fix PR, reference 121-A through 121-D, link the tests and record any deferred findings. Mark a finding resolved only after verifying its fix. Link the fix PR here so the next reviewer can follow the result without access to either agent’s chat.

## Resolutions (Claude, 2026-12-19)

Fix PR: [#123](https://github.com/sunbot/intake-grid/pull/123). Each finding was checked against the code before fixing. All four were confirmed. Each new test below was run
against the unfixed code and failed there (5 of 5 browser tests, 2 of 2 new reducer tests), then passed with the fix.

| Finding | Assessment | Status |
|---|---|---|
| 121-A | Confirmed: `pause` kept `queued`, `sent` submitted it regardless of phase, and Ask's stale guard reported success. | **Resolved** |
| 121-B | Confirmed: `submit` queued every message while one was in flight. Also found: a cancelled request that *failed* returned `false`, so voice mode put the cancelled words back. | **Resolved** |
| 121-C | Confirmed: `restore` checked turns only, then overwrote the composer. | **Resolved** |
| 121-D | Confirmed: `unsaved()` and `reset()` saw composer text only, never the voice transcript or queue. | **Resolved** |

**121-A.** New reducer action `discard` (`features/voice/conversation.ts`): drops the transcript, the queue and the message in
flight, and turns the microphone off without ever turning it on. Every send now carries an id (`inFlightId`), and a `sent`
answer with another id is ignored, so an answer from before Start over can't complete a request made after it. Ask's reset
calls `conversation.discard()` instead of `pause()`, and keeps the discarded words for Restore. Ordinary Pause is
unchanged: queued words still resume.
Tests: `conversation.test.ts` "discard: queued and partial words are dropped…" (including a new session started before
the old answer arrives) and "ordinary pause keeps queued words and resumes"; `e2e/ask-history.e2e.mjs` "121-A: Start over
drops words queued behind a slow answer…" (voice hook and Ask together: the apple is never sent, no card appears, the
microphone stays off, Undo returns "add fish and an apple" once as editable words without sending them).

**121-B.** `useConversation` takes `isUrgent`, and Ask passes `historyCommand(m) === 'undo'`. Urgent words said while a
message is in flight go to Ask at once (`interrupt` effect, not queued). The reducer stops waiting for the cancelled
message (its late answer is ignored by id). Words queued in between come back to edit with auto-send held, with the
notice "Canceled. Your next words are kept: tap Send to send them." Ordinary follow-ups still queue. Ask's `ask()` now
treats a failure of a cancelled or cleared request as handled (returns true), like a late success. Ask only cancels
its own interpretation request (`asking`). A diary save is separate (`saving`), and "undo" during a save still answers
"Saving this meal. One moment."
Tests: `conversation.test.ts` "urgent words skip the queue…" (success and failure, queued follow-up kept, same words with
nothing in flight are an ordinary message); `e2e/ask-history.e2e.mjs` "121-B: a spoken "scratch that" cancels…" (the apple
and "Undo adding apple" survive, the recipe answer never lands) and "121-B: a cancelled request that then fails…". The
typed path was already covered by ""scratch that" cancels a request still being answered".

**121-C.** Typing in the composer retires the restore (`setCleared(null)` on any non-empty input). `restore()` also
re-checks at call time, through refs, for turns, composer text and unsent dictation, so a snackbar Undo created before
typing can't replace new words. It then says "You've started something new, so the cleared conversation can't be
restored." The menu item is hidden while there is any input. An immediate restore still works (the existing test
"Start over: keeps the meal…").
Test: `e2e/ask-history.e2e.mjs` "121-C: typing after Start over retires the restore…" ("two eggs" survives the old
snackbar's Undo; the old meal stays cleared; no Restore in the menu).

**121-D.** Start over counts unsent words from both the composer and voice mode (`unsentWords()`: composer text, plus
voice-mode words via `conversation.unsent()`, queued words first). The warning now says "your unsent words". With no turns, dictation alone triggers the sheet
instead of the early return. Confirm clears them. Restore returns them once: into the voice bar via `edit` (stays
paused) when voice mode is open, otherwise into the text box. A request still running comes back first (oldest first).
Test: `e2e/ask-history.e2e.mjs` "121-D: unsent dictation counts for Start over…" (no meal: sheet, Cancel keeps the
words, confirm clears, Undo returns them once, microphone not started, nothing sent; with a meal: "1 unlogged food and
your unsent words").

**Not verified:** Android, TalkBack and real-recognizer timing. The browser tests use a fake recognizer. These stay on the
phone checklist (`docs/LOGGING.md` item 12, `docs/VOICE.md` "Checks on a phone"). Nothing was deferred.

## Follow-up review of #123 (Codex) and resolutions (Claude, 2026-12-19)

Codex re-reviewed #123: the four findings above are addressed (35 relevant unit tests passed independently). Codex found two
more edge cases, both fixed in #123. Each is confirmed by its new test failing on the previous code and passing with the fix.

| # | Finding | Assessment | Status |
|---|---------|------------|--------|
| 123-E | Saying the same voice request again within 10 seconds of cancelling it ("scratch that") or of Start over was silently dropped as a repeat | Confirmed: `submit` drops a repeat of `lastSent` within `DUPLICATE_WINDOW_MS`, and neither the interrupt nor `discard` cleared it | Resolved |
| 123-F | Switching between voice and typing before tapping the snackbar's Undo put restored words in the wrong place | Confirmed: `restore` read `conversation.state.phase` from the render that made the snackbar, so the words went to a closed voice bar (lost) or to a hidden text box | Resolved |

**123-E.** The interrupt (urgent words) and `discard` now set `lastSent: null`. The cancelled or cleared message no longer
counts as sent, so saying it again is a new request. A real repeat (nothing cancelled) is still dropped.
Test: `conversation.test.ts` "saying the same words right after Start over or "scratch that" sends them again" (after
Start over, after "scratch that", and a real repeat still dropped).

**123-F.** `useConversation` exposes `isOn()`, which reads the current state from its ref, and `restore` uses it instead of the
render-time `conversation.state`.
Test: `e2e/ask-history.e2e.mjs` "#123 review: Undo after switching between voice and typing…" (cleared in voice mode,
restored after ending it: words in the text box; cleared while typing, restored after starting voice mode: words in the
voice bar; nothing sent).

**Seen while testing:** the snackbar covered the voice bar and the composer's buttons while it showed (up to 8 seconds
for Start over). This predates #121. Fixed in the second follow-up below (123-H); that test now uses real clicks.

**Not verified:** Android, TalkBack and the real recognizer, as above.

## Second follow-up (Codex confirmed 123-E and 123-F; resolutions by Claude, 2026-12-19)

| # | Request | Status |
|---|---------|--------|
| 123-G | Intentional consecutive "undo" / "redo" by voice must not be dropped by the 10-second repeat filter; accidental repeated food requests stay protected | Resolved |
| 123-H | The snackbar must sit above the voice bar and composer so their controls stay usable | Resolved |

**123-G.** The reducer takes an `isRepeatable` predicate (alongside `isUrgent`), and `submit` skips the repeat filter for
it. Ask passes `historyCommand(m)` is `undo` or `redo` (so "scratch that" twice is two steps too). Everything else,
including food requests, is still sent once within 10 seconds.
Tests: `conversation.test.ts` ""undo" or "redo" said twice in a row is sent twice…" (undo ×2, redo ×2 sent; "an apple"
twice sent once; again after 10 s sent); `e2e/ask-history.e2e.mjs` "#123 review: "undo" twice and "redo" twice by voice…"
(egg + toast, two spoken undos remove both, two redos bring both back, all inside the window; a repeated "an apple"
reaches the server once).

**123-H.** `components/ds` gains `useSnackbarLift()`. A screen puts the returned handler on its docked controls'
`onLayout`, and while that screen is focused the snackbar's bottom offset grows by their height. Leaving the screen
resets it. Ask wraps the composer / voice bar in it. Other screens are unchanged.
Tests: `e2e/ask-history.e2e.mjs` "#123 review: the snackbar sits above the voice bar and the composer…" (no overlap
with either; Resume, Pause, ⋯, End voice conversation, the text box and Send all take ordinary clicks while the snackbar
shows; on Today it's back above the tab bar). "Undo after switching between voice and typing…" now uses real clicks too.

All new tests fail on the previous code and pass with the changes. **Not verified:** Android (snackbar position with the
keyboard open, TalkBack focus order), as before.
