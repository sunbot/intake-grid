# Phase 6 — Costs, limits, and backups

Today everything for Intake Grid runs on free tiers. Your current spend is **$0/month plus Anthropic API usage** (A: the usage
amount wasn't checked here, because the Anthropic Console isn't connected to this session).

**Evidence levels:** **V** = seen in the account or API today. **P** = Claude API price list, cached 2026-11-03. **A** = remembered
free-tier limits. Providers change these, so check each "A" line on the provider's pricing page before relying on it.

## Intake Grid — current services

| Area | Provider (plan) | Free-tier limit that matters | What happens at the limit | Next step up |
|---|---|---|---|---|
| Hosting | Render web service, **free** (V) | Sleeps after ~15 min idle, cold start ~1 min. 750 instance-hours/month **shared by all free services in the workspace** (A) | Service suspended until the month resets (A) | Starter ≈ $7/mo, always on (A) |
| Database | Neon, **free org** (V). 58 MB used, 6 h history (V) | ~0.5 GB storage per project and a monthly compute-hour allowance (A) | Compute suspends or writes stop. **No surprise bill** on the free plan (A) | Launch plan, usage-based, roughly $5–20/mo at small scale (A) |
| Auth | Firebase Auth (Google sign-in) | Google sign-in is free at this scale (A). Phone/SMS auth costs money, and it isn't used | — | Identity Platform tiers only if you need SAML, MFA, etc. |
| File storage | none. APKs live in GitHub Releases (V) | Release assets are free (A) | — | — |
| CI/CD | GitHub Actions. **Public repo = free minutes** (A) | Private repo on the free plan: 2,000 min/month (A). macOS runners count 10× | Jobs queue or stop. You're billed only if you set a spending limit above $0 | Keep it public, or self-host a runner on the Mac mini (free) |
| AI inference | Anthropic API (`Claude__ApiKey`, model set by `Claude__InterpreterModel`) | No free tier. Pay per token (P) | **No cap unless you set one** | Set a monthly spend limit in the Anthropic Console |
| Food data | USDA FDC (free key, 1,000 req/h) and Open Food Facts (free, ODbL) (V) | Rate limit only | Requests fail until the hour resets. The app rate-limits at 60/min | — |

### AI cost per Ask request (P)
An Ask request is a short parse: roughly 2–4k input tokens (system prompt plus food context) and about 300 output tokens. **(A: estimate. Measure it
by logging `usage` from responses.)**

| Model | $/M in / out | ≈ cost per Ask | 30 Asks/day for a month |
|---|---|---|---|
| Claude Haiku 5.5 (`claude-haiku-5-5`) | $0.10 / $0.50 | ~$0.0005 | **~$0.50** |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | $2 / $10 | ~$0.009 | ~$8 |
| Claude Opus 5.5 (`claude-opus-5-5`) | $4 / $20 | ~$0.018 | ~$16 |

Haiku 5.5's price applies up to 100k-token prompts ($0.50/$2.50 beyond, which Ask never reaches). On Sonnet 5.5 and Opus 5.5, cache reads cost 1/20 of the input price, so a
stable system prompt marked for caching cuts input cost further.

Intake Grid already follows the cheap pattern. Language models only *parse* requests. Nutrition numbers, matching, and gap filling are
deterministic code, and Ask falls back to built-in rules with no key at all. Keep it that way.

### Rough cost as usage grows (A: estimates, check the pricing pages)
| Stage | Users | Hosting | DB | AI (Haiku 5.5) | Total/month |
|---|---|---|---|---|---|
| Today | 1–3 | $0 (free, sleeps) | $0 | < $1 | **≈ $0–1** |
| Friends beta | ~25 | $7 (no cold starts) | $0–5 | $2–5 | **≈ $10–20** |
| Public launch | ~1,000 MAU | $7–25 (1–2 instances) | $20–70 | $20–60 | **≈ $50–150** |

At launch you also pay fixed fees: Google Play $25 once, Apple Developer $99/yr (only if you ship iOS), and possibly a domain
(about $12/yr). Data licences: USDA is public domain. Open Food Facts (ODbL) needs attribution. Both are already flagged in
`nutriplan/docs/COMMERCIALIZATION.md`.

## Unexpected charges to watch
1. **Anthropic API has no default ceiling.** Set a monthly limit and an alert email in the Console now. Use a **separate API key** for the Mac mini
   agents, with its own limit, so an agent loop can't spend the app's budget.
2. **A second free Render service** shares the 750 hours. Two always-busy free services run out mid-month (A).
3. **Making `intake-grid` private** moves Actions onto the 2,000-minute allowance. CI plus APK builds on every push could use a large share of it.
   Mitigation: a self-hosted runner on the Mac mini, or build the APK only on demand. It's already manual unless the workflow file changes.
4. **Neon autoscaling up to 2 CU** (V) is harmless on free. On a paid plan it bills compute, so lower the max to 0.5–1 CU when you upgrade.
5. **Claude Code / Copilot subscriptions:** these are fixed monthly fees. Agent Hub runs should use the subscription you already have where its terms allow,
   and the API key (with its spend limit) only where required.
6. **Firebase:** stay on the Spark (no-card) plan unless you need Blaze. Spark can't bill you.

## Backups and recovery
| Asset | Today | Recommended (free) |
|---|---|---|
| Neon DB | 6 h point-in-time restore (V). Manual `pg_dump` in DEPLOY.md | **Nightly `pg_dump` to the Mac mini, kept 30 days** ([launchd job](mac-mini/README.md#4-scheduled-jobs-with-launchd)). Do a quarterly restore drill into local Postgres |
| Code | GitHub | Fine. The Mac mini clone is a second copy |
| APKs | Mutable `android-latest` release | Keep. Fix #91 so each build is traceable |
| Secrets | Render, GitHub, provider consoles | Keep a list of *names* and where each lives (`.env.example`). Store the values in a password manager, not on the Mac mini's disk |
| Firebase project | Console only | Export the user list occasionally (`firebase auth:export`) if you invite more people |

## Principles applied (no migrations recommended)
Nothing here justifies moving providers today. Render + Neon + Firebase is cheap, works, and each piece can be replaced:
the Dockerfile runs anywhere, `DATABASE_URL` takes any Postgres, and auth is behind the API. Revisit only when there's a
measured trigger. For example, cold starts bother real users (→ Render Starter), the DB nears 0.5 GB (→ Neon Launch), or AI
spend passes about $20/month (→ measure per-route usage, cache the system prompt, and route simple parses to rules).

## Other active projects
| Project | Hosting | DB | Auth | Cost now | Note |
|---|---|---|---|---|---|
| life-assistant | none yet (Expo Go) | none | none | $0 | Decide hosting when it needs a backend. Reuse the Intake Grid pattern |
| nestbook | Vercel config exists. Deployment not verified (A) | SQLite file (not viable on Vercel) | NextAuth PRs unmerged | $0 | Dormant. Needs Postgres (Neon free) before any deploy |
| ado-flow | local PowerShell | — | Azure DevOps PAT (user-held) | $0 | — |
