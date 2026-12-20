output "public_ip" {
  description = "Point the DNS A record of SITE_ADDRESS here."
  value       = oci_core_public_ip.app.ip_address
}

output "ssh" {
  description = "Log in to finish the first deploy (docs/deploy.md)."
  value       = "ssh ubuntu@${oci_core_public_ip.app.ip_address}"
}

output "tunnel" {
  description = "Temporal UI on :8080 and Grafana on :3000, reachable only through SSH."
  value       = "ssh -N -L 8080:127.0.0.1:8080 -L 3000:127.0.0.1:3000 ubuntu@${oci_core_public_ip.app.ip_address}"
}

output "image" {
  description = "Ubuntu image the instance booted from."
  value       = data.oci_core_images.ubuntu.images[0].display_name
}
