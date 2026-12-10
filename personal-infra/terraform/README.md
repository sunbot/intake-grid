# Terraform / OpenTofu experiments

Infrastructure-as-code practice, starting where it's free: the Proxmox server. The code works with Terraform or OpenTofu
(fully open source); the commands below use `tofu`.

| Folder | What | Costs |
|---|---|---|
| [proxmox-lab/](proxmox-lab/) | Clones lab VMs from the Ubuntu template into the `lab` pool | Free |

Rules:
- **Lab pool only.** The Proxmox API token used here has rights on the `lab` resource pool only, so an experiment can't touch
  personal VMs ([docs/decisions/0002](../docs/decisions/0002-workload-tiers.md)).
- **No paid cloud resources** without the owner's approval. A future cloud folder starts with a budget alert and `tofu plan` only.
- **No employer accounts** ([ADR 0005](../docs/decisions/0005-no-employer-resources.md)).
- **State stays out of git** (`*.tfstate` is ignored). Local state is fine for a lab; a remote backend comes when there's a
  second machine applying changes.
- Secrets come from environment variables (`TF_VAR_…`, `PROXMOX_VE_API_TOKEN`), never from committed `.tfvars`.

```bash
cd proxmox-lab
cp terraform.tfvars.example terraform.tfvars    # git-ignored
export PROXMOX_VE_API_TOKEN='terraform@pve!lab=…'   # from your password manager
tofu init && tofu plan
tofu apply      # creates the VMs
tofu destroy    # removes them; the point of a lab
```

Status: written without a Terraform binary in reach, so `tofu validate` hasn't run yet. Run it first.
