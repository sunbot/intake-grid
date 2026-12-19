---
name: intake-plan
description: Plan a bounded Intake Grid feature or substantial refactor before implementation; use for requirements and design decisions.
---

# intake-plan

Follow root AGENTS.md and applicable app rules. Use only relevant context.

Read current requirements, affected source, relevant docs and open PRs. Do not edit implementation.
1. Define the user outcome, non-goals, current behavior and acceptance criteria including failure states.
2. Trace UI/API/domain/data boundaries and existing reusable components or services. Compare simple alternatives and trade-offs; identify migrations, backwards compatibility, nutrition, ownership, privacy, cost and device risks.
3. Propose a minimal vertical slice, likely files, regression tests, and verification commands. Flag unanswered product decisions and approvals. Do not invent implementation details.
4. Return a concise plan with explicit owner decisions and handoff to intake-fix/implementation. Ask for approval before risky or scope-changing work.
