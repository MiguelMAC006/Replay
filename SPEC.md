# Replay: technical spec

Replay receives webhooks, stores them, delivers them reliably and lets a developer re-run failures.

## 1. Goals and non-goals

**Goals (version 1)**

- Never lose an event after replying `200` to the sender.
- Deliver **at least once**, with retries. Duplicates are possible, so destinations must check the event ID.
- Show every event and delivery attempt in a dashboard, with one-click replay.

**Non-goals (version 1)**

- Exactly-once delivery.
- Guaranteed ordering of events.
- Multiple users, teams or billing.
- Payload transformation or routing to several destinations.

## 2. Stack

| Part | Choice |
|---|---|
| Language | TypeScript on the current Node.js LTS |
| API | Fastify |
| Database | PostgreSQL |
| Queue | Redis with BullMQ |
| Dashboard | React |
| Tests | Vitest, k6 for load |
| Local setup | Docker Compose |

## 3. Architecture

```
Sender -> API -> PostgreSQL          Dashboard -> API
           |          ^
           v          |
         Redis --> Worker --> Destination server
                     (includes the sweeper)
```

PostgreSQL is the source of truth. A Redis job holds only an event ID. Losing Redis must not lose events.

## 4. Repo layout

```
src/api/        routes for ingest and dashboard
src/worker/     delivery, retry, sweeper
src/db/         migrations and queries
.github/workflows/ci.yml
src/shared/     config, types, signatures
web/            React dashboard
scripts/        sender.mjs, shop.mjs
test/           integration tests
docker-compose.yml
```

## 5. Data model

```sql
CREATE TABLE endpoints (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL,
  destination_url text NOT NULL,
  signing_secret  text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id     uuid NOT NULL REFERENCES endpoints(id),
  external_id     text NOT NULL,
  headers         jsonb NOT NULL,
  body            text NOT NULL,          -- raw bytes as received (UTF-8)
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'delivered', 'failed')),
  retry_count     int NOT NULL DEFAULT 0, -- reset on replay
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (endpoint_id, external_id)
);

CREATE INDEX events_due ON events (status, next_attempt_at);

CREATE TABLE attempts (
  id          bigserial PRIMARY KEY,
  event_id    uuid NOT NULL REFERENCES events(id),
  status_code int,                        -- null if no response
  error       text,
  duration_ms int NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
```

## 6. Behavior

### 6.1 Ingest: `POST /in/:endpointId`

1. Unknown endpoint: `404`.
2. Verify `X-Replay-Signature`, a lowercase hex-encoded HMAC-SHA256 of the raw body using the endpoint's secret. Compare in constant time. Invalid: `401`.
3. Read the event ID from the body's `id` field. Missing or unreadable: `400`.
4. Insert the event. On a repeat `(endpoint_id, external_id)`, return `200` with `{"duplicate": true}`.
5. After the insert commits, add a queue job.
6. Return `200`. If only the queue step failed, still return `200`: the sweeper will pick the event up.

Limit the body size to 256 KB.

Stripe signs requests in its own format, so it needs a separate verifier (week 3).

### 6.2 Delivery (worker)

1. Load the event. If its status is not `pending`, stop.
2. `POST` the raw body to `destination_url` with `Content-Type`, the signature header and `X-Replay-Event-Id`.
3. Time out after 10 seconds. Do not follow redirects.
4. In one transaction, insert the attempt and update the event.
   - `2xx`: status `delivered`.
   - Anything else: increase `retry_count`. Schedule a retry, or mark `failed` at the limit.

### 6.3 Retries

After failed try `n`, wait `2^(n-1)` seconds: 1, 2, 4, 8 and so on. With `MAX_ATTEMPTS=8` there are 7 waits, 127 seconds in total. Raise the limit to survive longer outages.

Use job ID `<eventId>-<retryCount>` so the same try is not queued twice. Remove jobs when they complete or fail, so a replay can reuse the ID. Turn off BullMQ's own retries.

### 6.4 Sweeper

Every 30 seconds, queue events where `status = 'pending'` and `next_attempt_at` is more than 30 seconds old. This covers a crash between saving and queuing, and a lost Redis.

### 6.5 Safety of destinations

Reject destinations that resolve to loopback, private or link-local addresses. Check when saving **and** before each delivery. Local development needs `ALLOW_PRIVATE_DESTINATIONS=true`, which must be off in production.

## 7. Dashboard API

All routes require `Authorization: Bearer <ADMIN_TOKEN>`.

| Route | Purpose |
|---|---|
| `POST /api/endpoints` | Create an endpoint, return its secret once |
| `GET /api/endpoints` | List endpoints |
| `GET /api/events?status=&cursor=` | List events, newest first, 50 per page |
| `GET /api/events/:id` | Event with all attempts |
| `POST /api/events/:id/replay` | Set to `pending`, reset `retry_count`, queue. `202`. A pending event gives `409` |

## 8. Configuration

```
DATABASE_URL=
REDIS_URL=
ADMIN_TOKEN=
MAX_ATTEMPTS=8
ALLOW_PRIVATE_DESTINATIONS=false
```

Commit `.env.example`, never `.env`.

## 9. Code conventions

- TypeScript strict mode.
- `const` only, no `let`. Prefer arrow functions.
- Parameterized SQL only.
- Never log secrets or full payloads.

## 10. Acceptance tests

Run against real PostgreSQL and Redis from Docker Compose.

- [ ] A valid event reaches the destination and is marked `delivered`.
- [ ] A bad signature gets `401` and nothing is stored.
- [ ] The same event sent twice is stored once.
- [ ] A destination that is down, then up, receives the event.
- [ ] A destination that always fails ends as `failed` after the limit.
- [ ] An event saved without a queue job is delivered by the sweeper.
- [ ] Stopping and restarting the worker loses no events.
- [ ] Replaying a failed event delivers it once the destination is fixed.

## 11. Milestones

| Week | Deliverable |
|---|---|
| 1 (Dec 28 to Jan 3) | Schema, ingest, basic worker that reads pending events, CI |
| 2 (Jan 4 to 10) | BullMQ, retries, deduplication, sweeper, tests |
| 3 (Jan 11 to 17) | Dashboard, signatures, address blocking, login, deploy (CD) |
| 4 (Jan 18 to 24) | Per-endpoint limits, load test, README, demo video |

Week 1 may skip signature checks. They are required before deploying.

## 12. CI/CD

GitHub Actions, in `.github/workflows/ci.yml`.

**On every pull request and push to `main` (CI):** install, lint, typecheck, migrate, test against real PostgreSQL and Redis, build.

**On push to `main`, after tests pass (CD):** build one Docker image tagged with the commit SHA, push it to ECR, then update the `replay-api` and `replay-worker` ECS services. Deploys run one at a time.

**The repo must provide**

- npm scripts: `lint`, `typecheck`, `migrate`, `test`, `build`, and a committed `package-lock.json`
- A `Dockerfile` whose image can run either the API or the worker

**Set up once before enabling deploys**

- AWS: an ECR repository `replay`, an ECS cluster `replay`, services `replay-api` and `replay-worker`, task definitions with the same names (containers `api` and `worker`), PostgreSQL and Redis
- An IAM role that trusts GitHub's OIDC provider, limited to this repo's `main` branch
- GitHub secret `AWS_DEPLOY_ROLE_ARN`
- GitHub variables `AWS_REGION` and `DEPLOY_ENABLED=true`

**Rules**

- No long-lived AWS keys in GitHub.
- The API runs migrations at startup under a database lock. Migrations must stay compatible with the previous version, since the worker may still be running it.
- Protect `main`: merge only when the `test` job passes.
- To roll back, revert the commit and let the pipeline deploy it.

## 13. Later

- Per-endpoint concurrency (week 4): use a Redis counter. BullMQ's built-in group limits are part of its paid version.
- Payload shape change alerts.
- Load balancer, extra API servers and workers, database standby.
- Monitoring with Grafana.

## 14. Open questions

- How long should events be kept before deletion?
- Should signing secrets be encrypted in the database? Version 1 stores them as plain text.
- What throughput is the target? Set it after the first load test.