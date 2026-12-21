# Deploying AP Autopilot

The whole system runs on one Oracle Cloud **Always Free** Ampere A1 VM
(4 OCPU, 24 GB RAM, 100 GB disk) with Docker Compose. Nothing here needs a
paid service. The steps below are meant to be run by the repository owner;
they create a real cloud account and real resources, so read each one before
running it.

```
            Internet
               │ 80/443
        ┌──────▼──────┐   127.0.0.1 only (SSH tunnel)
        │    Caddy    │   ┌─────────────┐ ┌─────────┐
        │ web + TLS   │   │ Temporal UI │ │ Grafana │
        └──────┬──────┘   └──────┬──────┘ └────┬────┘
          /api │                 │             │
        ┌──────▼──────┐   ┌──────▼──────┐ ┌────▼──────────────────────┐
        │     api     │──▶│  Temporal   │ │ otel-collector → Tempo    │
        └──────┬──────┘   └──────▲──────┘ │ Prometheus  (optional)    │
               │          ┌──────┴──────┐ └───────────────────────────┘
               │          │   worker    │──▶ extractor ──▶ LLM provider
               │          └──────┬──────┘
               └───────▶ Postgres ◀┘  (app DB + Temporal DBs)
```

| Piece                    | Where                                                       |
| ------------------------ | ----------------------------------------------------------- |
| VM, network, firewall    | `infra/terraform/oci/`                                      |
| Production stack         | `infra/docker-compose.prod.yml`                             |
| Secrets (on the VM only) | `infra/prod.env`, from `infra/prod.env.example`             |
| Images                   | `ghcr.io/matfsouza/ap-autopilot-{api,worker,web,extractor}` |
| Image builds             | `.github/workflows/release.yml`, on `v*` tags               |
| Backups                  | `infra/scripts/backup.sh`                                   |
| Load test                | `infra/k6/upload.js`                                        |

## 1. Create the Oracle Cloud account

1. Sign up at <https://signup.cloud.oracle.com>. A card is asked for
   identity checks; Always Free resources are not charged.
2. Pick the **home region** carefully: Always Free A1 capacity only exists
   there and it cannot be changed later. `sa-saopaulo-1` or `sa-vinhedo-1`
   keep latency low for Brazilian users.
3. Optional but recommended: upgrade to **Pay As You Go**. Always Free
   resources stay free, A1 capacity is easier to get, and idle instances are
   no longer reclaimed. Set a budget alert of a few dollars under
   _Billing → Budgets_ so any mistake is noticed early.

## 2. API key for Terraform

On your machine:

```bash
# Installs the CLI; any method from Oracle's docs works.
pip install oci-cli
oci setup config
```

`oci setup config` asks for the user and tenancy OCIDs (console, _Profile_
menu), the region, and generates a key pair in `~/.oci/`. Upload the public
key under _My profile → API keys → Add API key_. Check it with:

```bash
oci iam region list --output table
```

The private key stays in `~/.oci/`; Terraform reads it from there and it is
never written to this repository.

## 3. Create the VM with Terraform

```bash
cd infra/terraform/oci
cp terraform.tfvars.example terraform.tfvars
```

Fill in `terraform.tfvars`:

- `region`: the home region.
- `compartment_ocid`: the tenancy OCID is fine for a personal account.
- `ssh_public_key`: contents of `~/.ssh/id_ed25519.pub`.
- `ssh_allowed_cidr`: your public IP as `/32` (`curl -s ifconfig.me`).
  Port 22 accepts nothing else. Update it and re-apply if your IP changes.

```bash
terraform init
terraform plan -out tfplan    # read it: 1 VCN, 1 subnet, 1 instance, 1 reserved IP, ...
terraform apply tfplan
terraform output
```

If apply fails with `Out of host capacity`, retry later or set
`availability_domain_number = 2` (or 3). cloud-init needs about five minutes
after the instance is up; `ssh ubuntu@<ip> cloud-init status --wait` blocks
until it is done.

## 4. DNS

Create an `A` record for the hostname you will use (for example
`ap.example.com`) pointing at `terraform output public_ip`. Any DNS provider
works; Cloudflare's free plan is fine, with the record set to **DNS only**
so Caddy can complete the ACME challenge itself. Wait until
`dig +short ap.example.com` returns the IP before the first deploy.

## 5. First deploy

### 5.1 Publish the images

Images are built by `release.yml` when a version tag is pushed:

```bash
git tag v0.1.0 && git push origin v0.1.0
```

The first publish creates the four packages on GHCR as **private**. Either
make them public (_GitHub → Packages → package → Settings → Change
visibility_), or log the VM in with a token that has only `read:packages`:
`docker login ghcr.io -u matfsouza`.

Building on the VM instead also works (`up -d --build` below), it just takes
longer the first time.

### 5.2 Secrets

```bash
ssh ubuntu@<ip>
cd /opt/ap-autopilot
git checkout v0.1.0
cp infra/prod.env.example infra/prod.env
chmod 600 infra/prod.env
for v in POSTGRES_PASSWORD AP_DB_PASSWORD TEMPORAL_DB_PASSWORD JWT_SECRET \
         GRAFANA_ADMIN_PASSWORD GRAFANA_DB_PASSWORD; do
  sed -i "s|^$v=.*|$v=$(openssl rand -hex 32)|" infra/prod.env
done
nano infra/prod.env    # SITE_ADDRESS, IMAGE_TAG, LLM provider and key, payment provider
```

`infra/prod.env` is git-ignored and should exist only on the VM. Keep a copy
in a password manager: without `JWT_SECRET` every session is invalidated, and
without the database passwords the backups are still usable but the stack
will not start against the old volume.

The database roles are created on the **first** start of an empty Postgres
volume (`infra/postgres/init/01-roles.sh`). Changing a password later means
`ALTER ROLE ... PASSWORD` inside Postgres as well as editing `prod.env`.

### 5.3 Start the stack

```bash
cd /opt/ap-autopilot
alias apc='docker compose --env-file infra/prod.env -f infra/docker-compose.prod.yml'
apc pull
apc up -d
apc ps
```

Start-up order is handled by healthchecks: Postgres, then the Temporal
schema job and the app migrations, then Temporal and its namespace job, then
the extractor, api, worker and finally Caddy. The one-shot jobs
(`temporal-schema`, `temporal-namespace`, `migrate`) should show
`Exited (0)`; they run again, harmlessly, on every `up`.

Check it from your machine:

```bash
curl -sI https://ap.example.com | head -1          # HTTP/2 200
curl -s https://ap.example.com/api/v1/auth/me       # 401 problem+json: the API answers
```

### 5.4 Demo data (optional)

The seed creates a demo tenant with three users and a few weeks of invoices.
It needs the dev dependencies, so it runs from the build stage of the image:

```bash
docker build -f infra/docker/node.Dockerfile --target build -t ap-build .
source infra/prod.env
docker run --rm --user node --network ap-autopilot_default \
  -v ap-autopilot_blobs:/data/blobs \
  -e DATABASE_URL="postgres://ap:$AP_DB_PASSWORD@postgres:5432/ap_autopilot" \
  -e BLOB_DIR=/data/blobs -e TEMPORAL_ADDRESS=temporal:7233 \
  -e SEED_PASSWORD="$(openssl rand -base64 18)" \
  -w /app ap-build npx tsx services/api/seed/index.ts
```

Write down the `SEED_PASSWORD` you used; the users are listed in
`services/api/seed/data.ts`. `--user node` matters: the blob volume belongs
to the app user, and files written as root break later uploads.

## 6. Observability

The OpenTelemetry Collector, Tempo, Prometheus and Grafana run only with the
`observability` profile. They add roughly 1.5 GB of RAM.

```bash
# in infra/prod.env
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318

apc --profile observability up -d
```

Grafana and the Temporal UI listen on the VM's loopback only. Open a tunnel
(`terraform output tunnel` prints it) and browse to:

- <http://localhost:3000>: Grafana, user `admin`, password
  `GRAFANA_ADMIN_PASSWORD`. Dashboard _AP Autopilot_.
- <http://localhost:8080>: Temporal UI.

The dashboard has two sources. Business numbers (invoices processed,
auto-approval rate, SLO, extraction latency, LLM cost) are read from
Postgres through the `ops` views, with a read-only role that cannot see
supplier data. Latency, error rate and workflow failures come from
Prometheus (span metrics from the collector and Temporal's own metrics).
Click a spike in a latency panel and use _Explore → Tempo_ to find the
slow trace.

## 7. Backups

`infra/scripts/backup.sh` writes `pg_dump` custom-format files for the app
database and both Temporal databases to `/var/backups/ap-autopilot` and keeps
14 days.

```bash
sudo crontab -e
# 15 3 * * * /opt/ap-autopilot/infra/scripts/backup.sh >> /var/log/ap-backup.log 2>&1
```

A backup on the same disk does not survive losing the VM. Copy the dumps
off it as well; the Always Free tier includes 20 GB of Object Storage:

```bash
oci os bucket create --name ap-backups --compartment-id <ocid>
# then, after backup.sh in the same cron line:
oci os object sync --bucket-name ap-backups --src-dir /var/backups/ap-autopilot
```

(`oci setup config` on the VM needs its own API key; give that user a policy
limited to this bucket.)

Uploaded documents live in the `ap-autopilot_blobs` volume. Back it up the
same way if the documents matter beyond the demo:
`docker run --rm -v ap-autopilot_blobs:/b:ro -v /var/backups/ap-autopilot:/out alpine tar czf /out/blobs-$(date +%F).tgz -C /b .`

### Restore

```bash
apc stop api worker temporal
apc exec -T postgres dropdb -U postgres --force ap_autopilot
apc exec -T postgres createdb -U postgres -O ap ap_autopilot
apc exec -T postgres pg_restore -U postgres -d ap_autopilot < /var/backups/ap-autopilot/ap_autopilot-<stamp>.dump
# same for temporal and temporal_visibility (owner: temporal) if workflow history matters
apc up -d
```

Practise this once on a scratch VM or locally before you need it.

## 8. Upgrades and rollback

Every deploy pins an image tag:

```bash
cd /opt/ap-autopilot
git fetch --tags && git checkout v0.2.0         # compose files and scripts
sed -i 's/^IMAGE_TAG=.*/IMAGE_TAG=v0.2.0/' infra/prod.env
infra/scripts/backup.sh                         # always, before migrations run
apc pull && apc up -d
```

To roll back, check out the previous tag, set `IMAGE_TAG` back and run
`apc up -d` again. Migrations only move forward: if the bad release applied
a migration the old code cannot run against, restore the backup taken just
before the upgrade (section 7) instead of only switching the tag.

Temporal itself is upgraded by bumping both `temporalio/server` and
`temporalio/admin-tools` in the compose file, one minor version at a time;
the `temporal-schema` job applies the schema changes before the new server
starts.

## 9. Load test

`infra/k6/upload.js` signs in once, uploads unique documents at a fixed
arrival rate, follows every tenth one until it gets a decision, and checks
the targets from the README:

| Target from the README              | How the script checks it                                            |
| ----------------------------------- | ------------------------------------------------------------------- |
| Throughput ≥ 1,000 invoices/hour    | `RATE_PER_MINUTE` (default 20, i.e. 1,200/h) with no failed uploads |
| 95% of invoices processed in < 60 s | `invoice_time_to_decision` p95 < 60 s                               |
| Upload latency                      | `http_req_duration{name:upload}` p95 < 1 s                          |

These are **targets**. Results get published in the README only after a run
against the real VM, with the date, provider and settings used.

```bash
# from your machine, against the deployed stack
k6 run -e BASE_URL=https://ap.example.com \
       -e EMAIL=ana@demo.dev -e PASSWORD='<seed password>' \
       infra/k6/upload.js

# or without installing k6
docker run --rm -i -v "$PWD:/repo:ro" -w /repo/infra/k6 grafana/k6 run \
  -e BASE_URL=https://ap.example.com -e EMAIL=ana@demo.dev -e PASSWORD='<seed password>' upload.js
```

Useful knobs: `RATE_PER_MINUTE`, `DURATION` (default `10m`), `FOLLOW_EVERY`,
`FIXTURE` (path to the document to upload, relative to the script).

Things to know before reading the numbers:

- With `LLM_PROVIDER=fake`, documents the extractor has no golden answer for
  end in `needs_review`; that is still a decision, so the timing is valid for
  the pipeline but says nothing about model latency. With a real provider
  the run costs money: estimate `uploads × cost per invoice` from the
  dashboard first.
- The API rate limit is `RATE_LIMIT_PER_MINUTE` per client IP (default 300).
  Going above about 250 uploads per minute from one machine measures the
  limiter, not the system.
- Watch the Grafana dashboard during the run; the SLO and extraction latency
  panels are the server-side view of the same numbers.

## 10. Troubleshooting

| Symptom                            | Look at                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| Browser shows a certificate error  | `apc logs web`: DNS not pointing at the VM yet, or port 80 blocked                          |
| `api` never becomes healthy        | `apc logs api migrate`; a bad `prod.env` value fails config validation with a clear message |
| `temporal` restarts                | `apc logs temporal temporal-schema`; usually the Temporal DB password                       |
| Uploads accepted but nothing moves | `apc logs worker extractor`; Temporal UI → namespace `default` → workflows                  |
| SSH times out                      | Your IP changed: update `ssh_allowed_cidr` and `terraform apply`                            |
| Disk filling up                    | `docker system df`; Prometheus keeps 30 days / 8 GB, Tempo 7 days                           |
