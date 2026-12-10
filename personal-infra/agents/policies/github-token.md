# The agents' GitHub token

A **fine-grained personal access token** (or later a GitHub App) used only by agent runs. Create it yourself; it never goes
into this repo.

| Setting | Value |
|---|---|
| Resource owner | your account |
| Repository access | Only the repos agents work on (e.g. `intake-grid`). Not `personal-infra` |
| Contents | Read and write (branches and commits) |
| Pull requests | Read and write |
| Issues | Read and write (labels and comments) |
| Metadata | Read (required) |
| Everything else | No access: no Administration, Actions, Secrets, Environments, Workflows, Webhooks, Deployments |
| Expiry | 90 days; renew it at the quarterly review ([security/permissions.md](../../security/permissions.md)) |

Where it lives: the `agent` macOS user's keychain (`security add-generic-password -s agent-github-token …`), read by
`run-job.sh` at run time and passed into the container as `GH_TOKEN`. It is not written to disk inside the container.

Branch rulesets on each repo's default branch must **not** list this token's owner as a bypass actor for agent runs.
Because the token belongs to your account, the ruleset's "require approval" can't stop you, but the token's missing
"Administration" scope and the deny rules stop the agent from merging. A GitHub App with its own identity is the cleaner
long-term option once there's an orchestrator.
