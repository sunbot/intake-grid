---
name: intake-architecture-review
description: Independently review Intake Grid system design, dependencies, boundaries, technical debt and migration risks.
---

# intake-architecture-review

Follow root AGENTS.md and applicable app rules. Use only relevant context.

Read ARCHITECTURE.md, AGENT_REFERENCE.md and relevant decision records; verify against source. Work read-only.
1. Map data/control flow and dependencies across UI, API, Application, Domain and Infrastructure. Check that the domain is dependency-free and rules are not duplicated in UI/endpoints.
2. Examine ownership scoping, nutrition snapshots and units, state/async behavior, transaction and migration semantics, AI/provider boundaries and cost. Trace actual callers and error paths.
3. Compare alternatives and reject speculative abstractions, unnecessary rewrites and duplicated engines. State trade-offs, blast radius, backwards compatibility and tests.
4. Report actionable evidence (file/line, trigger, impact, smallest change) separately from preferences. Recommend an ADR only for significant decisions; do not change code during review.
