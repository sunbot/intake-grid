# k3s on a lab VM

On `lab-01` (Ubuntu, from the Proxmox template, Ansible `base` applied):

```bash
# Read the script before running it (it's the official installer).
curl -sfL https://get.k3s.io -o k3s-install.sh && less k3s-install.sh
sudo INSTALL_K3S_CHANNEL=stable sh k3s-install.sh --write-kubeconfig-mode 0600 --secrets-encryption
sudo k3s kubectl get nodes
```

- Allow the API on the tailnet only: `sudo ufw allow in on tailscale0 to any port 6443 proto tcp`.
- Copy `/etc/rancher/k3s/k3s.yaml` to your workstation as `~/.kube/lab.yaml`, replace `127.0.0.1` with `lab-01`, and keep it out
  of git. It is an admin credential for the lab cluster only.
- Add an agent node later: on the server, `sudo cat /var/lib/rancher/k3s/server/node-token`; on the new VM, run the installer
  with `K3S_URL=https://lab-01:6443 K3S_TOKEN=<token>`.

Remove it completely (the lab is meant to be rebuilt): `sudo /usr/local/bin/k3s-uninstall.sh`, or delete and re-clone the VM.
