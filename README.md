# Replay

Receives webhooks, stores them, delivers them reliably and lets a developer re-run failures. See [SPEC.md](SPEC.md).

## Quickstart

Requires Node.js 24 LTS (`nvm use`) and Docker.

```sh
cp .env.example .env     # set ALLOW_PRIVATE_DESTINATIONS=true for local work
npm install
npm run db:up            # PostgreSQL in Docker Compose
npm run migrate
npm run dev              # http://localhost:3000/health
```

## Scripts

| Script | What it does |
|---|---|
| `dev` | API with reload |
| `migrate` | Apply pending migrations (`src/db/migrations/*.sql`) |
| `test` | Vitest against the Compose database |
| `lint` / `typecheck` / `build` | ESLint / `tsc --noEmit` / compile to `dist/` |
| `db:up` / `db:down` | Start / stop PostgreSQL |

The API also runs migrations at startup, under a Postgres advisory lock.
