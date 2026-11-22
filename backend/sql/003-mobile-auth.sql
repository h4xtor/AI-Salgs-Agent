BEGIN;

CREATE TABLE mobile_sign_in (
    id text PRIMARY KEY,
    handoff_challenge text NOT NULL,
    browser_binding text,
    state text UNIQUE,
    flow jsonb,
    actor text,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes'
);
CREATE INDEX mobile_sign_in_expiry ON mobile_sign_in (expires_at);

CREATE TABLE mobile_sessions (
    token_hash text PRIMARY KEY,
    actor text NOT NULL,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '8 hours'
);
CREATE INDEX mobile_sessions_expiry ON mobile_sessions (expires_at);

CREATE TABLE mobile_quota (
    quota_key text NOT NULL,
    day date NOT NULL,
    used integer NOT NULL,
    PRIMARY KEY (quota_key, day)
);
CREATE INDEX mobile_quota_expiry ON mobile_quota (day);

GRANT SELECT, INSERT, UPDATE, DELETE ON mobile_sign_in, mobile_sessions, mobile_quota TO salgs_api;
COMMIT;
