# ADR-001: AI interprets requests; nutrition is deterministic

Status: Existing decision, recorded 2026-12-19.

**Context:** Language-model responses may be incomplete or inaccurate. Intake Grid needs traceable, repeatable nutrient calculations and explicit user control.

**Decision:** AI can interpret intent and propose recipes, not invent nutrient values, silently log food or guess density. Use verified food data, user-entered labels, known measures and deterministic rules. Unknown is not zero.

**Alternatives:** LLM-generated nutrient estimates as authoritative values (rejected); entirely rule-based interpretation (available as a fallback, less flexible).

**Consequences:** Food resolution and quantity validation are necessary. Test units, missing data, source provenance, ambiguity and explicit confirmation independently of the model.

Evidence: [app rules](../../CLAUDE.md), [architecture](../ARCHITECTURE.md), [logging](../LOGGING.md).
