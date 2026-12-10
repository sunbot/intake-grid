# 0005. No employer resources for personal projects

- Status: accepted
- Date: 2026-12-10
- Decider: owner

## Context
Employer accounts, subscriptions, credits and devices come with employer ownership and policies, and access ends with
the job. An earlier review (December 2026) suggested using the employer's Azure learning allowance for labs.

## Decision
Nothing in this repo uses employer accounts, cloud subscriptions, credentials, devices or networks. Cloud experiments use
personal accounts, free tiers first. Paid personal resources need the owner's approval.
This supersedes the earlier suggestion to use the employer's Azure allowance.

## Consequences
- Terraform experiments target the local Proxmox server first (free), then personal cloud free tiers.
- No employer code, credentials or data on personal machines, and no personal secrets on employer machines.

## Alternatives considered
- Employer learning credits for clearly separate labs: allowed by some employers, but it blurs ownership; not worth the risk.
