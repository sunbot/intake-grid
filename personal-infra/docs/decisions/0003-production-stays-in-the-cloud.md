# 0003. Public production hosting stays on managed cloud services

- Status: accepted
- Date: 2026-12-10
- Decider: owner

## Context
Home internet, power and a single server have no uptime guarantee, and serving the public from home means opening the home
network. Intake Grid already runs on Render and Neon free tiers, deployed after CI passes.

## Decision
Anything public (apps, APIs, websites people rely on) runs on managed cloud services. The home lab may build, test and
back up production, but production never calls into the home lab, and no router port is opened for it.

## Consequences
- The lab can be rebuilt or switched off without an outage.
- Demos from the lab use Tailscale Funnel or Cloudflare Tunnel, temporarily, and never for real users.
- Paid hosting tiers are an owner decision when usage needs them.

## Alternatives considered
- Self-host production behind Cloudflare Tunnel: good practice for later, but couples users to home uptime.
