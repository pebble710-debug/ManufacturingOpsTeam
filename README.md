# ManufacturingOpsTeam
A manufacturing operations dashboard built by an AI software development team to track shipments, inventory, packaging errors, and operational performance.

## Project documentation

Pre-build research and the version 1 scope are in [`docs/`](docs/README.md):

- [docs/README.md](docs/README.md) – research index and tagging convention (researched / assumption / proposed)
- [docs/project-scope.md](docs/project-scope.md) – version 1 scope, fictional sample data plan, version 2 backlog

> Educational prototype. All companies, customers, part numbers and records are fictional.

## AI software team

The app is built by 12 Claude Code subagents (`.claude/agents/`) that share 19 project skills
(`.claude/skills/`). See [CLAUDE.md](CLAUDE.md) for how to ask the orchestrator to build
software, and [docs/software-team.md](docs/software-team.md) for the full roster, model
assignments and responsibilities. Validate the team with:

```bash
python3 .claude/skills/validate-agent-team/validate.py
```

## Run locally

Requires Node 22.23.5 (`.nvmrc`). No Netlify account is needed for local use.

```bash
npm ci
npx astro dev --ignore-lock --port 4321   # starts the app and a local Postgres emulator
npm run db:migrate                         # in a second terminal, once the server is up
npm run db:reset-seed                      # loads the fictional demo data
```

Open http://localhost:4321 and sign in with a demo account shown on the login page
(for example `demo.supervisor` / `Demo-Supervisor-2026`). All data is fictional.

Checks: `npm run check`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build`,
`npm audit --audit-level=high`.

## Deploy to Netlify (Free plan)

See `docs/adr/ADR-002-hosting-and-deploy.md` §7 and §12 for details. In short:
1. Free credit-based plan, auto-recharge off, no add-ons. Do not upgrade.
2. Add a new site from this GitHub repo: branch `main`, base directory = repo root, build
   `npm run build`, publish `dist` (already in `netlify.toml`).
3. Before the first deploy, set Deploy previews = None and Branch deploys = None.
4. Environment variables: `DEMO_ADMIN_PASSWORD` (secret, at least 16 characters, Production scope),
   `DEMO_RESET_ENABLED=false`. Do not set `APP_ENV` or `DEBUG_DB`.
5. Enable Netlify Database for the site; migrations in `netlify/database/migrations` apply on deploy.
6. Load the demo data once from your machine with the production connection string:
   `read -rs NETLIFY_DB_URL && export NETLIFY_DB_URL && export DEMO_ADMIN_PASSWORD=...`,
   then `npm run db:reset-seed -- --remote`, then `unset NETLIFY_DB_URL DEMO_ADMIN_PASSWORD`.
7. Smoke test `/health`, login, dashboard, and the response headers (CSP).
