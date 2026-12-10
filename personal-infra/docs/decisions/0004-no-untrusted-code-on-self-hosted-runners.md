# 0004. Untrusted public pull requests never run on persistent self-hosted machines

- Status: accepted
- Date: 2026-12-10
- Decider: owner

## Context
A self-hosted GitHub Actions runner executes whatever the workflow in a pull request says. On a public repo, anyone can open
a pull request. A persistent runner on the Mac or the server would give strangers code execution on the home network, and
whatever it leaves behind persists to the next job.

## Decision
- Public repos use **GitHub-hosted runners only** (free for public repos).
- A self-hosted runner may serve **private repos only**, as an **ephemeral** runner (a fresh VM or container per job,
  destroyed afterwards), in the agents tier, with no personal data or production secrets.
- Agent jobs started by the owner (issues labelled `agent-ready`) are not pull requests from strangers, and they still run
  in a sandbox.

## Consequences
- iOS builds for a public repo use Expo EAS or the owner's own Xcode, not a public self-hosted runner.
- Changing a repo from private to public means removing its self-hosted runners first (`docs/operations.md` checklist).

## Alternatives considered
- "Require approval for outside contributors" on a persistent runner: one mistaken approval is enough to compromise it.
