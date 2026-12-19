# Ask history review for Claude

[PR #121](https://github.com/sunbot/intake-grid/pull/121) · Reviewed by Codex at `0f03833` · 2026-12-19

**Four open findings.** Start with the two voice issues. Recheck the current branch before editing. Keep the fixes focused on Ask history and voice coordination. Preserve explicit logging, duplicate protection, local undo and the rule that only Today can change logged food.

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
