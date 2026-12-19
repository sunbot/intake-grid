# ADR-004: Deterministic V2 gap recommendations

Status: Existing decision, recorded 2026-12-19.

**Context:** V1 minimized nutrient error and could suggest implausibly small portions or overshoot calories.

**Decision:** Use V2 GapRecommender with situation-specific hard constraints, reliable nutrient data, real portions and coherent food combinations. At or over target do not suggest additions. Keep thresholds in GapFillPolicy; use the existing recommender for future goals.

**Alternatives:** Restore the former global weighted-error optimizer or create a second recommender (rejected); LLM-generated meal suggestions without deterministic validation (not acceptable).

**Consequences:** Test portion sizes, limits, missing nutrient data, candidate roles, paging/rotation and macro preferences. Consult current policy for the precise thresholds.

Evidence: [Fill the Gaps V2](../FILL_THE_GAPS.md), [architecture](../ARCHITECTURE.md).
