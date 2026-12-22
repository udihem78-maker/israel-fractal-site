CREATE TABLE body_sources (
  key text PRIMARY KEY,
  snapshot jsonb,
  last_attempt timestamptz,
  next_attempt timestamptz,
  error text,
  running boolean NOT NULL DEFAULT false
);

CREATE TABLE government_sources (
  key text PRIMARY KEY,
  snapshot jsonb,
  last_attempt timestamptz,
  next_attempt timestamptz,
  error text,
  failures integer NOT NULL DEFAULT 0,
  running boolean NOT NULL DEFAULT false
);
