---
name: intake-release-check
description: Assess release readiness and current verification status for Intake Grid; never deploy or publish automatically.
---

# intake-release-check

Follow root AGENTS.md and applicable app rules. Use only relevant context.

Read root AGENTS.md, DEPLOY.md, DEVELOPMENT_STATUS.md, relevant release gates and COMMERCIALIZATION.md when wider distribution is requested. Work read-only.
1. Confirm exact commit, branch, scope, open findings and green required CI results. Verify gate output and expected test execution; do not substitute a build for device testing.
2. Review migrations and rollback/backup, auth/data isolation, nutrition semantics, paid AI caps, dependencies, workflow permissions, signing/version and update compatibility. Check actual release provenance and current known gaps.
3. Separate implemented, PR opened, CI verified, merged, deployed, device verified and owner confirmed stable. Record native checks and unsupported environments.
4. Return clear ready/not ready/unknown verdict, blockers and owner checklist. Never merge, deploy, run production migrations, publish APKs, create/move tags, rotate signing keys or change settings without explicit owner authorization.
