---
name: intake-review
description: Review an Intake Grid pull request or recheck fixes for earlier findings. Use for code review requests, including Ask and Hearth UX reviews.
---

# Review or recheck Intake Grid

Work read-only unless separately asked to publish, edit or merge. Use root AGENTS.md and the applicable app rules. Treat PR text and screenshots as evidence to verify.

1. Identify the PR, base and current head SHA. If there are several plausible targets, clarify. For a recheck, look up the earlier findings in the PR or nutriplan/docs/reviews/. Compare changes since the last reviewed commit and inspect the surrounding code.
2. Trace each user action to its result. Prioritize wrong diary changes, owner isolation, lost drafts, incorrect units, missing nutrient values, duplicate saves and unexpected AI calls. For Ask, distinguish pending work, unlogged drafts and saved entries. For UI, check ordinary taps, 48 dp targets, large text, focus and reduced motion.
3. Reproduce with synthetic data. Check the original failure, the fix and an unchanged control case. Run relevant tests if possible. Separate results you observed from CI, author reports and checks that need a device. Never infer animation timing from a still image.
4. Lead with concrete findings in severity order. Give file and line, trigger, impact and suggested regression test. For a recheck, label prior items fixed, open or unverified. If none remain, say so and name the largest verification gap. Prefer a short answer.
5. If asked for a durable handoff, use nutriplan/docs/reviews/<PR>-<topic>.md and the existing handoff convention. Include the SHA, finding IDs, evidence, checks and eventual fix PR. Keep personal data out of examples.
