# ADR-003: Shared agent guidance and reviewed PRs

Status: Accepted (2026-12-19), with the owner's adjustment that an agent may merge its own PR when the owner tells it to.

**Context:** Claude Code and Codex work on the same repository. Duplicated instructions and direct-to-master changes can introduce conflicting policies or unreviewed risk.

**Decision:** Root AGENTS.md owns shared policy; Claude imports it and Codex skill wrappers point to the shared skill bodies. Every change uses a branch, PR, green CI and an owner-authorized merge (the owner merges or tells an agent to, including the implementing agent); independent review is tied to the current head SHA.

**Alternatives:** Direct pushes for small edits (less friction, but weaker traceability); duplicate full skill instructions (drift risk).

**Consequences:** Keep changes small. Required CI must run for every PR; owner enables repository rules separately. Use the durable review-note convention only when needed.

Evidence: [agent workflows](../AGENT_WORKFLOWS.md), [root rules](../../../AGENTS.md), PRs #104 and #124.
