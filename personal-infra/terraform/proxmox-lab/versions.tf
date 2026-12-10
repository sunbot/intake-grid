terraform {
  required_version = ">= 1.6"
  required_providers {
    proxmox = {
      # Open-source Proxmox provider (MPL-2.0). Pin a version once you've run `tofu init` and checked the lock file.
      source  = "bpg/proxmox"
      version = ">= 0.66"
    }
  }
}

provider "proxmox" {
  endpoint = var.proxmox_endpoint
  # The API token is read from the PROXMOX_VE_API_TOKEN environment variable; never put it in a file in this repo.
  insecure = var.proxmox_insecure_tls
}
