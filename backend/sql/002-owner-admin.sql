BEGIN;

CREATE TABLE admin_flows (
    token_digest text PRIMARY KEY CHECK (token_digest ~ '^[a-f0-9]{64}$'),
    code_verifier text NOT NULL,
    nonce text NOT NULL,
    state text NOT NULL,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes'
);
CREATE INDEX admin_flows_expiry ON admin_flows (expires_at);

CREATE TABLE admin_sessions (
    token_digest text PRIMARY KEY CHECK (token_digest ~ '^[a-f0-9]{64}$'),
    principal text NOT NULL CHECK (principal ~ '^[a-f0-9]{64}$'),
    auth_time bigint NOT NULL CHECK (auth_time > 0),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes'
);
CREATE INDEX admin_sessions_expiry ON admin_sessions (expires_at);

CREATE TABLE admin_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event text NOT NULL CHECK (event IN ('login_succeeded', 'login_denied', 'logout')),
    principal text CHECK (principal ~ '^[a-f0-9]{64}$'),
    occurred_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((event = 'login_denied') = (principal IS NULL))
);

ALTER TABLE admin_flows ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_flows FORCE ROW LEVEL SECURITY;
CREATE POLICY admin_flows_role ON admin_flows TO salgs_admin USING (true);
ALTER TABLE admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY admin_sessions_role ON admin_sessions TO salgs_admin USING (true);
ALTER TABLE admin_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY admin_audit_write ON admin_audit FOR INSERT TO salgs_admin WITH CHECK (true);
-- The migration role owns this fixed view and underlying tables.
DO $overview$
BEGIN
    EXECUTE format('CREATE POLICY admin_upload_view_owner ON uploads FOR SELECT TO %I USING (true)', current_user);
    EXECUTE format('CREATE POLICY admin_job_view_owner ON jobs FOR SELECT TO %I USING (true)', current_user);
END
$overview$;

CREATE VIEW admin_overview WITH (security_barrier = true) AS
SELECT
    (SELECT count(*)::int FROM uploads) AS uploads,
    (SELECT count(bytes)::int FROM uploads) AS complete_uploads,
    count(*) FILTER (WHERE state = 'queued')::int AS queued,
    count(*) FILTER (WHERE state = 'running')::int AS running,
    count(*) FILTER (WHERE state = 'succeeded')::int AS succeeded,
    count(*) FILTER (WHERE state = 'failed')::int AS failed
FROM jobs;

GRANT SELECT, INSERT, DELETE ON admin_flows, admin_sessions TO salgs_admin;
GRANT INSERT ON admin_audit TO salgs_admin;
GRANT SELECT ON admin_overview TO salgs_admin;

COMMIT;
