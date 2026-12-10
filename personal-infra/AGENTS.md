# Instructions for AI agents working in this repo

This is a personal infrastructure repo: docs, bootstrap scripts, Ansible, OpenTofu, Compose stacks, K3s experiments.

## Do

- Read [README.md](README.md) and [docs/roadmap.md](docs/roadmap.md) first. Work on one roadmap item at a time.
- Keep every module deployable on its own, and every script idempotent with a `--check` / dry-run mode where practical.
- Add a `*.example` file for any new config that needs secrets; real values never enter the repo.
- Run `scripts/check.sh` before committing, and say which checks were skipped.
- Record a decision that changes direction as an ADR in [docs/decisions](docs/decisions/).

## Don't, without the owner's explicit approval

Everything in [agents/policies/approval.md](agents/policies/approval.md), including:

- Creating anything that costs money (cloud resources, domains, paid plans).
- Running `tofu apply`, `ansible-playbook` without `--check`, or any script against a real host.
- Touching production (Neon, Render, app stores) or other repositories.
- Deleting data, branches or repositories; force-pushing; changing repository settings.
- Weakening a security control (ACLs, firewall rules, branch protection, the agent sandbox).

## Never

- Commit secrets, tokens, personal details, real hostnames or IP addresses.
- Use employer accounts or resources.
- Run untrusted code on persistent self-hosted machines.
