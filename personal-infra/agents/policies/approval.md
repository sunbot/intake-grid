# What agents may do, and what needs a person

| Action | Agent alone | Needs your approval | Never |
|---|:-:|:-:|:-:|
| Read the repo it was given; create a branch `agent/<issue>-<slug>` | ✓ | | |
| Edit code and tests, run the repo's own checks | ✓ | | |
| Push its branch; open a pull request; comment on its issue | ✓ | | |
| Install packages with the repo's lockfile (`npm ci`, `dotnet restore`) | ✓ | | |
| Add or upgrade a dependency | | ✓ (in the PR review) | |
| Edit CI workflows (`.github/workflows/**`) | | ✓ (blocked by `paths_forbidden`; you make the change) | |
| Change a database schema or migration | | ✓ (PR review + migration plan) | |
| Merge a pull request; push to the default branch | | | ✗ |
| Delete branches, tags, releases, repos or data | | | ✗ |
| Read or change secrets, environments, repo settings | | | ✗ |
| Run anything against production (deploys, data fixes) | | ✓ (a workflow you start) | |
| Create cloud resources or anything that costs money | | ✓ | |
| Skip, delete or weaken tests to make checks pass | | | ✗ |
| Use your personal accounts, keychain, SSH keys or browser | | | ✗ |

How it's enforced, not just asked: branch rulesets, the token's scopes ([github-token.md](github-token.md)), the deny
rules in [claude-settings.json](claude-settings.json), and the sandbox's mounts and user.

When an agent is unsure, it stops, labels the issue `needs-human-review`, and says why.
