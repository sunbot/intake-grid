# Operations

Short runbooks. Each says what to check before, how to do it, and how to undo it.

## Routine

| When | Task | How |
|---|---|---|
| Weekly (automatic) | OS security updates | `unattended-upgrades` on Ubuntu (Ansible `base` role); macOS automatic security updates |
| Monthly | Proxmox and VM updates | Proxmox web UI → Updates, after a VM backup; `ansible-playbook playbooks/site.yml` |
| Monthly | Check backups ran | `restic snapshots`, Neon dump folder, Proxmox Backup Server task log |
| Quarterly | Restore drill | [backup/README.md](../backup/README.md#restore-drills) |
| Quarterly | Review tokens and access | [security/permissions.md](../security/permissions.md) review list |
| Quarterly | Review spend | Each provider's billing page; caps still in place |

## Add a new VM

1. Clone the Ubuntu cloud-init template in Proxmox ([linux/proxmox/README.md](../linux/proxmox/README.md#vm-template)) or create it with
   Terraform ([terraform/proxmox-lab](../terraform/proxmox-lab/)).
2. Name it by tier (`svc-…`, `lab-…`, `agent-…`) and give it the matching Tailscale tag.
3. Add it to `ansible/inventory/hosts.yml` under its tier group.
4. `ansible-playbook playbooks/site.yml --limit <name> --check`, then without `--check`.

## Make a private repo public

1. Remove any self-hosted runner from it ([ADR 0004](decisions/0004-no-untrusted-code-on-self-hosted-runners.md)).
2. Scan history for secrets (`gitleaks detect`).
3. Check workflows use `pull_request` (not `pull_request_target`) for untrusted code, with minimal `permissions:`.

## Something is compromised

1. Revoke first: remove the device from the tailnet, revoke its GitHub and API tokens ([security/permissions.md](../security/permissions.md)).
2. Isolate: shut down the VM or container; keep its disk for inspection if it matters.
3. Rotate every secret the machine could read.
4. Rebuild from this repo (template + Ansible), restore data from a backup taken before the incident.
5. Write down what happened in `docs/incidents/YYYY-MM-DD.md`.
