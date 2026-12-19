---
name: intake-model-eval
description: Evaluate an Intake Grid parser or AI provider using synthetic benchmark cases, accuracy, latency and cost.
---

# intake-model-eval

Follow root AGENTS.md and applicable app rules. Use only relevant context.

Read current benchmark code under mobile/src/features/benchmark and the relevant AI interpreter, cost limits and docs. Use the existing scoring implementation and synthetic dataset.
1. Pin revision, model/config, dataset version, reference date, platform/device and run size; compare the same cases and metric definitions, not unrelated datasets.
2. Report full-message hits, invalid responses, per-field and per-category denominators, p50/p95 latency and representative misses. Include failure/timeout cases; distinguish observed cost from estimates.
3. Preserve nutrition invariants and compare against the rule baseline; isolate test-only changes. Never use actual diaries or log requests into production.
4. Do not run paid requests, change default models, budgets, dataset or scoring criteria without owner approval. If unavailable, state that and propose a reproducible evaluation plan.
5. Summarize chosen trade-offs, remaining risks, whether evidence supports a change and exactly what was measured.
