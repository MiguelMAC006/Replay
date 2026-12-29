-- Up Migration
CREATE EXTENSION IF NOT EXISTS pgcrypto;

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

-- Down Migration
DROP TABLE attempts;
DROP TABLE events;
DROP TABLE endpoints;
