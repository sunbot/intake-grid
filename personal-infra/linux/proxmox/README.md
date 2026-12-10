# Proxmox VE on the home server

Proxmox VE is free and open source (AGPL). The paid subscription only adds the enterprise update repository and support;
the no-subscription repository is fine for a home lab.

## Hardware

What matters most, in order: **RAM** (every VM reserves its own), **fast NVMe** for VM disks, a **second disk** for local
backups, then cores. A good starting point:

| Part | Starting point | Why |
|---|---|---|
| CPU | 8+ cores, x86-64 with virtualisation (VT-x/AMD-V, VT-d/IOMMU) | Several VMs at once; IOMMU for passthrough later |
| RAM | 64 GB (32 GB minimum), with free slots to grow | k3s + monitoring + agents + a couple of lab VMs |
| Disk 1 | 1–2 TB NVMe | VM disks (ZFS or LVM-thin) |
| Disk 2 | 2–4 TB SSD or HDD | Proxmox Backup Server datastore, restic repository |
| Network | 2.5 GbE | Backups and image pulls |
| Power | Idle draw under ~25 W if possible | It runs all day |

Used business mini PCs and small towers fit this well. A GPU can be added later for local models only if needed.

## Install checklist (Stage 2)

- [ ] Firmware: virtualisation and IOMMU on; boot from the installer USB
- [ ] Install Proxmox VE on disk 1. Filesystem: ZFS (single disk) for snapshots and checksums, or ext4/LVM-thin if RAM is tight
- [ ] Static address outside the DHCP pool ([../../docs/networking.md](../../docs/networking.md))
- [ ] Switch to the no-subscription repository; `apt update && apt full-upgrade`
- [ ] Create a non-root admin user with 2FA (TOTP or WebAuthn) for the web UI; keep `root@pam` for emergencies
- [ ] Install Tailscale on the host (tag `tag:server`); reach the web UI at `https://pve:8006` over the tailnet only
- [ ] Add disk 2 as a directory or ZFS pool for backups
- [ ] Create the Ubuntu template (below)
- [ ] Create VMs: `svc-personal` (4 vCPU, 8 GB), `lab-01` (4 vCPU, 8–16 GB), later `agent-01` (4 vCPU, 8 GB, recreated often)
- [ ] Scheduled backups of `svc-personal` (nightly) to disk 2; Proxmox Backup Server when ready
- [ ] An API token for Terraform with a limited role on the lab pool only ([../../terraform/README.md](../../terraform/README.md))

## VM template

```bash
# On the Proxmox host. Ubuntu 24.04 LTS cloud image; VM id 9000 is the template.
wget https://cloud-images.ubuntu.com/noble/current/noble-server-cloudimg-amd64.img
qm create 9000 --name ubuntu-2404-template --memory 2048 --cores 2 --net0 virtio,bridge=vmbr0 --agent enabled=1
qm importdisk 9000 noble-server-cloudimg-amd64.img local-zfs
qm set 9000 --scsihw virtio-scsi-pci --scsi0 local-zfs:vm-9000-disk-0 --ide2 local-zfs:cloudinit --boot order=scsi0 --serial0 socket --vga serial0
qm set 9000 --cicustom "user=local:snippets/cloud-init.yaml"   # from ../ubuntu/cloud-init.example.yaml, with your SSH key
qm template 9000
```

Then `qm clone 9000 <id> --name lab-01 --full` and resize the disk as needed. Check the image's checksum against Ubuntu's
`SHA256SUMS` before importing.

## Resource pools

Create pools `personal`, `lab` and `agents` and put each VM in its tier's pool. Terraform's token gets rights on `lab`
only, so an experiment can't touch personal VMs.

## Alternatives

| Option | When it's better |
|---|---|
| Incus (LXD fork) on Ubuntu | You prefer the command line and system containers; lighter than Proxmox |
| Plain Ubuntu + KVM/libvirt | You want the server itself to be a normal Linux box you manage with Ansible |
| XCP-ng | You want Xen experience |
