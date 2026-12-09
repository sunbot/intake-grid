# Security

## Reporting a vulnerability
Please don't open a public issue. Use GitHub's **private vulnerability reporting**
(Security tab → "Report a vulnerability"). You can expect a first reply within a week.

## Supported versions
Only the latest deployed version and the latest release build are supported.

## How this project handles secrets and data
- Secrets live in the hosting provider's environment settings or GitHub Actions secrets, never in git.
  `.env.example` lists variable names only.
- Production credentials are held in a GitHub **Environment** with a required reviewer. Ordinary branches and pull requests can't read them.
- Automated agents work without production credentials or real user data.
- Secret scanning with push protection and Dependabot alerts are enabled.
