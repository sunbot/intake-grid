# ADR-002: Preserve diary and plan snapshots

Status: Existing decision, recorded 2026-12-19.

**Context:** Foods, labels and nested recipes change over time. Recalculating earlier entries from the latest recipe would rewrite history.

**Decision:** Store nutrition snapshots at logging/planning time. Editing source data does not silently alter historical entries. Explicit amount edits scale the entry's own snapshot.

**Alternatives:** Recalculate history dynamically (rejected); require a full duplicate food record per entry (unnecessary).

**Consequences:** Persist snapshot data and ownership; test edits, nested recipe propagation and historical display.

Evidence: [architecture](../ARCHITECTURE.md), [logging](../LOGGING.md), [recipes](../RECIPES.md).
