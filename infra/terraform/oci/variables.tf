variable "oci_profile" {
  description = "Profile in ~/.oci/config holding the API signing key."
  type        = string
  default     = "DEFAULT"
}

variable "region" {
  description = "Home region of the tenancy (Always Free A1 capacity lives there), e.g. sa-saopaulo-1."
  type        = string
}

variable "compartment_ocid" {
  description = "Compartment for every resource. The tenancy OCID works for a personal account."
  type        = string

  validation {
    condition     = can(regex("^ocid1\\.(compartment|tenancy)\\.", var.compartment_ocid))
    error_message = "compartment_ocid must be a compartment or tenancy OCID."
  }
}

variable "ssh_public_key" {
  description = "Public key allowed to log in as the ubuntu user."
  type        = string

  validation {
    condition     = can(regex("^(ssh-ed25519|ecdsa-sha2-nistp256|ssh-rsa) ", var.ssh_public_key))
    error_message = "ssh_public_key must be an OpenSSH public key."
  }
}

variable "ssh_allowed_cidr" {
  description = "The only network allowed to reach port 22, e.g. your home IP as 203.0.113.7/32."
  type        = string

  validation {
    condition     = can(cidrhost(var.ssh_allowed_cidr, 0)) && var.ssh_allowed_cidr != "0.0.0.0/0"
    error_message = "ssh_allowed_cidr must be a CIDR block and cannot be 0.0.0.0/0."
  }
}

variable "availability_domain_number" {
  description = "1-based availability domain. Try another one if A1 capacity is out in the first."
  type        = number
  default     = 1
}

variable "ocpus" {
  description = "Ampere A1 OCPUs. Always Free covers 4 in total."
  type        = number
  default     = 4

  validation {
    condition     = var.ocpus >= 1 && var.ocpus <= 4
    error_message = "ocpus must be between 1 and 4 to stay in the free tier."
  }
}

variable "memory_gb" {
  description = "Ampere A1 memory. Always Free covers 24 GB in total."
  type        = number
  default     = 24

  validation {
    condition     = var.memory_gb >= 6 && var.memory_gb <= 24
    error_message = "memory_gb must be between 6 and 24 to stay in the free tier."
  }
}

variable "boot_volume_gb" {
  description = "Boot volume size. Always Free covers 200 GB of block storage in total."
  type        = number
  default     = 100

  validation {
    condition     = var.boot_volume_gb >= 50 && var.boot_volume_gb <= 200
    error_message = "boot_volume_gb must be between 50 and 200."
  }
}

variable "repo_url" {
  description = "Repository cloned onto the VM; it holds the compose files."
  type        = string
  default     = "https://github.com/matfsouza/ap-autopilot.git"
}

variable "repo_ref" {
  description = "Branch or tag checked out on first boot."
  type        = string
  default     = "main"
}

variable "name" {
  description = "Prefix for resource names and the VM hostname."
  type        = string
  default     = "ap-autopilot"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,14}$", var.name))
    error_message = "name must be lowercase letters, digits and dashes, up to 15 characters."
  }
}
