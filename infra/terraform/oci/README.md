# Oracle Cloud Always Free VM

One Ampere A1 instance (4 OCPU, 24 GB by default) in its own VCN, with a
reserved public IP, ready to run `infra/docker-compose.prod.yml`. Everything
here fits the Always Free tier. The full walkthrough, from account creation
to the first deploy, is in [docs/deploy.md](../../../docs/deploy.md).

## What it creates

| Resource              | Notes                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| VCN `10.20.0.0/16`    | Internet gateway and a route table for the public subnet                                       |
| Subnet `10.20.1.0/24` | Public, with a single security list                                                            |
| Security list         | 22/tcp from `ssh_allowed_cidr` only; 80/tcp, 443/tcp, 443/udp open                             |
| `VM.Standard.A1.Flex` | Ubuntu 24.04 (aarch64), legacy IMDS disabled, in-transit encryption                            |
| Reserved public IP    | Survives instance replacement, so DNS does not change                                          |
| cloud-init            | Docker from Docker's apt repo, unattended upgrades, SSH hardening, repo in `/opt/ap-autopilot` |

Grafana and the Temporal UI are not exposed: they bind to 127.0.0.1 on the VM
and are reached through the SSH tunnel printed by `terraform output tunnel`.

## Usage

Prerequisites: Terraform >= 1.9, and an API signing key in `~/.oci/config`
(`oci setup config`, or the console under _My profile → API keys_).

```bash
cd infra/terraform/oci
cp terraform.tfvars.example terraform.tfvars   # git-ignored
terraform init
terraform plan -out tfplan
terraform apply tfplan
terraform output
```

`Out of host capacity` on apply is common for A1 in busy regions. Retry later
or set `availability_domain_number` to another domain.

## Inputs

| Name                         | Default                  | Description                                   |
| ---------------------------- | ------------------------ | --------------------------------------------- |
| `region`                     | (required)               | Home region of the tenancy                    |
| `compartment_ocid`           | (required)               | Compartment or tenancy OCID                   |
| `ssh_public_key`             | (required)               | OpenSSH public key for the `ubuntu` user      |
| `ssh_allowed_cidr`           | (required)               | Only source allowed on port 22; not 0.0.0.0/0 |
| `oci_profile`                | `DEFAULT`                | Profile in `~/.oci/config`                    |
| `availability_domain_number` | `1`                      | 1-based availability domain                   |
| `ocpus` / `memory_gb`        | `4` / `24`               | Capped at the free-tier limits                |
| `boot_volume_gb`             | `100`                    | Up to 200 GB is free                          |
| `repo_url` / `repo_ref`      | this repository / `main` | What cloud-init clones                        |
| `name`                       | `ap-autopilot`           | Prefix for names and the hostname             |

## Outputs

`public_ip`, `ssh`, `tunnel` and `image` (the Ubuntu build in use).

## Notes

- **State** is local (`terraform.tfstate`, git-ignored). It holds no secrets
  but losing it means importing resources by hand. To share it, create an
  Object Storage bucket and switch to the `oci` backend
  (`terraform { backend "oci" { bucket = "...", namespace = "..." } }`), then
  run `terraform init -migrate-state`.
- **Image and user data changes are ignored** after creation so a new Ubuntu
  build never replaces a running server. To rebuild on purpose:
  `terraform apply -replace=oci_core_instance.app`. The reserved IP stays.
- **Idle reclamation**: Oracle may reclaim Always Free instances that stay
  nearly idle for a week. A running stack with the worker polling Temporal is
  usually enough; upgrading the account to Pay As You Go removes the rule
  while still charging nothing for Always Free resources.
