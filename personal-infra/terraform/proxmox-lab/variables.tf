variable "proxmox_endpoint" {
  description = "Proxmox API URL, reached over the tailnet, e.g. https://pve:8006/"
  type        = string
}

variable "proxmox_insecure_tls" {
  description = "Accept Proxmox's self-signed certificate. Set false once the host has a trusted certificate."
  type        = bool
  default     = true
}

variable "node_name" {
  description = "Proxmox node name"
  type        = string
  default     = "pve"
}

variable "template_vm_id" {
  description = "VM id of the Ubuntu cloud-init template (linux/proxmox/README.md)"
  type        = number
  default     = 9000
}

variable "pool_id" {
  description = "Resource pool the VMs go into. Keep it 'lab': the API token only has rights there."
  type        = string
  default     = "lab"
}

variable "datastore_id" {
  description = "Storage for VM disks"
  type        = string
  default     = "local-zfs"
}

variable "ssh_public_key" {
  description = "Public key for the admin user (public only)"
  type        = string
}

variable "vms" {
  description = "Lab VMs to create, by name"
  type = map(object({
    vm_id     = number
    cores     = number
    memory_mb = number
    disk_gb   = number
  }))
  default = {
    "lab-tf-01" = { vm_id = 301, cores = 2, memory_mb = 4096, disk_gb = 32 }
  }
}
