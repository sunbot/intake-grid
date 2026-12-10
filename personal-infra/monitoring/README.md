# Monitoring

One Compose stack in the personal tier: an OpenTelemetry Collector receiving OTLP, Prometheus storing metrics (it also
accepts OTLP directly), node-exporter for the host, and Grafana with Prometheus already wired in.

```bash
cp .env.example .env          # set GRAFANA_ADMIN_PASSWORD
docker compose up -d
```

| Port (localhost only) | Service |
|---|---|
| 3000 | Grafana |
| 9090 | Prometheus |
| 4317 / 4318 | OTLP gRPC / HTTP into the collector |

Ports are bound to `127.0.0.1`. Reach Grafana from other devices with `tailscale serve 3000` on the host (tailnet only),
never with a router port forward.

## Growing it

| Step | When |
|---|---|
| node-exporter on every Linux host, added to `prometheus/prometheus.yml` by tailnet name | Stage 2 |
| Import Grafana's "Node Exporter Full" dashboard | Stage 2 |
| Send traces from a local Intake Grid run: set `OTEL_EXPORTER_OTLP_ENDPOINT=http://<host>:4318` | Stage 3 (needs OpenTelemetry in the API; production is unchanged) |
| Add Tempo (traces) or Loki (logs) as their own services | When you need to search traces or logs |
| Alertmanager with a push notifier (ntfy, self-hosted) | When something needs to wake you |

Free alternative with no hardware: Grafana Cloud's free tier, using the same collector with a different exporter.

Image tags are pinned to versions current at writing (December 2026 or earlier); update them deliberately.

## Backup

Prometheus data is disposable (rebuilt by scraping). Grafana dashboards you create by hand live in the `grafana-data`
volume: export them to JSON under `grafana/dashboards/` and provision them, so the repo is the backup.
