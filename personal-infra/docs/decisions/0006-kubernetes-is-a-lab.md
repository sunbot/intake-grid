# 0006. Kubernetes (k3s) is a learning lab, not the platform for existing apps

- Status: accepted
- Date: 2026-12-10
- Decider: owner

## Context
Learning Kubernetes is a goal. Intake Grid is one container on Render with a managed database; moving it to Kubernetes adds
work and failure modes without solving a problem it has.

## Decision
Run k3s in the experimental tier for learning. Existing apps are not moved onto it for consistency's sake. An app moves only
if it gains a need Kubernetes meets better (several services scaling independently, for example), recorded in a new ADR.

## Consequences
- The lab cluster can be destroyed and rebuilt freely.
- Kubernetes skills are practised on sample apps and copies, not on production.

## Alternatives considered
- Managed Kubernetes in a personal cloud account: costs money; a later option for managed-cluster practice ($, needs approval).
