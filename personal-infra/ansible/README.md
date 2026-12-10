# Ansible

Configuration for every Linux host, by tier. Each role works on its own; `playbooks/site.yml` applies them by group.

| Role | Does | Hosts |
|---|---|---|
| `base` | Packages, automatic security updates, SSH keys only (refuses if no key is installed), ufw | all |
| `docker` | Docker Engine + Compose plugin from Docker's repository | personal, lab |
| `tailscale` | Installs Tailscale and prints the join command with the host's tier tag (joining is manual) | all |

```bash
pip install ansible-core            # or: brew install ansible
cp inventory/hosts.example.yml inventory/hosts.yml   # git-ignored; your host names
ansible-playbook playbooks/site.yml --check --diff    # dry run
ansible-playbook playbooks/site.yml --limit lab-01
```

Only `ansible.builtin` modules are used, so nothing beyond `ansible-core` is needed (ufw is driven by its own command).

No secrets in the inventory. If a role ever needs one, use `ansible-vault` with the vault password in your password
manager, or look it up at run time; never commit it unencrypted.
