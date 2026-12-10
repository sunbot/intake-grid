# Docker Compose stacks

One folder per stack; each deploys on its own with `docker compose up -d` from its folder.

| Stack | What | Tier |
|---|---|---|
| [postgres-dev/](postgres-dev/) | Disposable Postgres 16 for app development and tests (same setup as Intake Grid's local Compose file) | personal or lab |
| [../monitoring/](../monitoring/) | OpenTelemetry Collector, Prometheus, Grafana | personal |

Conventions for new stacks:
- `compose.yaml` plus `.env.example`; the real `.env` is git-ignored and holds anything secret.
- Pin image tags (a major version at least). Never `latest` for something that stores data.
- Named volumes for data; publish ports on `127.0.0.1` unless another host must reach it, then on the tailnet address only.
- A `healthcheck` for anything others depend on.
- One stack per concern. Stacks talk over published ports or an explicitly shared network, never by reaching into each other's volumes.
- A short README: what it's for, its tier, how to back it up, how to remove it.
