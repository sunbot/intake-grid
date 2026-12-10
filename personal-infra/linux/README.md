# Linux

| Path | What |
|---|---|
| [proxmox/](proxmox/README.md) | Installing Proxmox VE on the server, storage, the VM template, backups |
| [ubuntu/bootstrap.sh](ubuntu/bootstrap.sh) | One-shot setup for an Ubuntu VM or machine when Ansible isn't used: idempotent, `--check` mode |
| [ubuntu/cloud-init.example.yaml](ubuntu/cloud-init.example.yaml) | First-boot config for VMs cloned from the template |

Ansible ([../ansible](../ansible/)) is the main way to configure Linux hosts. The bootstrap script is for a single machine, or for
getting a host to the point where Ansible can reach it.
