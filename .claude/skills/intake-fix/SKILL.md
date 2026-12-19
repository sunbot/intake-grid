---
name: intake-fix
description: Implement a requested Intake Grid bug fix or address review findings with regression tests. Use for changes to app behavior, including voice, food logging and mobile UI.
---

# Fix an Intake Grid bug

Follow root AGENTS.md and the applicable app rules. Work on your own branch. Check the in-flight list first. Keep the change limited to the requested outcome.

1. Confirm the exact failure on the current revision, using a synthetic example. For a review handoff, verify each finding independently. State expected behavior and what must remain unchanged.
2. Trace the smallest relevant path. For Ask, start in nutriplan/mobile/src/app/(tabs)/assistant.tsx and features under nutriplan/mobile/src/features/ask or voice. For a correction, test a named food against a different last-added row, ambiguity, Undo and a logged meal. For async work, include late success and failure. Never use real diary data.
3. Add a failing regression test where feasible. Fix the cause. Preserve deterministic nutrition, user scoping, explicit saving and the existing Hearth components. Check the root rules before changes involving units, AI, migrations or other sensitive areas.
4. Run focused checks first. From nutriplan/mobile, use npm test for app logic and npm run typecheck and npm run lint for TypeScript changes. For UI, use npm run e2e:build followed by npm run e2e, with ordinary clicks and assertions on visible results. For backend work use the validation section of nutriplan/docs/AGENT_REFERENCE.md. Follow the full gate and review requirements before merging.
5. Check the diff for unrelated edits. Update affected feature docs, roadmap and status when behavior changes. Report what changed, tests actually run, outstanding phone checks and PR link. Keep the summary short.
