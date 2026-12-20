terraform {
  required_version = ">= 1.9"

  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "~> 9.16"
    }
  }

  # State stays local by default; see README.md to move it to Object Storage.
}

# Credentials come from ~/.oci/config (written by `oci setup config`), so no
# key material ever lands in tfvars or state inputs.
provider "oci" {
  config_file_profile = var.oci_profile
  region              = var.region
}
