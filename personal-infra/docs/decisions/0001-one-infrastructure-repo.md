# 0001. One personal infrastructure repo, separate from app repos

- Status: accepted
- Date: 2026-12-10
- Decider: owner

## Context
Infrastructure notes and scripts lived on a feature branch of `intake-grid`. They describe machines, accounts and services that
serve every project, not one app. App repos are public; infrastructure details (host names, network layout) needn't be.

## Decision
Keep all personal infrastructure in one **private** repo, `personal-infra`, organised by technology (`mac/`, `linux/`,
`ansible/`, …). App repos keep only what deploys that app (its Dockerfile, its CI, its Render settings).

## Consequences
- One place to look, one CI, one set of conventions. Each folder still deploys on its own.
- Private repo: Actions minutes count against the free allowance. The checks here are short lint jobs.
- App repos stay free of home-lab details, so making one public leaks nothing about the lab.

## Alternatives considered
- Infrastructure inside each app repo: duplicated, and it ties the lab to whichever app came first.
- Several small repos (one per folder): more overhead than one person needs; revisit if a module becomes reusable by others.
