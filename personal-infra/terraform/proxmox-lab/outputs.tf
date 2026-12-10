output "lab_vms" {
  description = "Created lab VMs and their first IPv4 address (once the guest agent reports it)"
  value = {
    for name, vm in proxmox_virtual_environment_vm.lab :
    name => try(vm.ipv4_addresses[1][0], "pending")
  }
}
