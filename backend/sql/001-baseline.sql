BEGIN;

CREATE TABLE uploads (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    actor text NOT NULL CHECK (actor ~ '^a:[a-f0-9]{64}$'),
    object_key text NOT NULL UNIQUE,
    bytes integer CHECK (bytes > 0 AND bytes <= 8388608),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (actor, id)
);

CREATE TABLE jobs (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    actor text NOT NULL CHECK (actor ~ '^a:[a-f0-9]{64}$'),
    idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{8,128}$'),
    request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
    state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'succeeded', 'failed')),
    correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
    available_at timestamptz NOT NULL DEFAULT now(),
    lease_id uuid,
    lease_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((state = 'running' AND lease_id IS NOT NULL AND lease_until IS NOT NULL)
        OR (state <> 'running' AND lease_id IS NULL AND lease_until IS NULL)),
    PRIMARY KEY (actor, id),
    UNIQUE (actor, idempotency_key)
);

CREATE TABLE job_uploads (
    actor text NOT NULL,
    job_id uuid NOT NULL,
    upload_id uuid NOT NULL,
    position integer NOT NULL CHECK (position BETWEEN 1 AND 4),
    PRIMARY KEY (actor, job_id, position),
    UNIQUE (actor, job_id, upload_id),
    FOREIGN KEY (actor, job_id) REFERENCES jobs (actor, id) ON DELETE CASCADE,
    FOREIGN KEY (actor, upload_id) REFERENCES uploads (actor, id)
);

CREATE INDEX jobs_ready ON jobs (available_at, created_at) WHERE state = 'queued';
CREATE INDEX jobs_expiring ON jobs (lease_until) WHERE state = 'running';

ALTER TABLE uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE uploads FORCE ROW LEVEL SECURITY;
CREATE POLICY uploads_actor ON uploads TO salgs_api USING (actor = current_setting('salgs.actor', true));
CREATE POLICY uploads_worker_read ON uploads FOR SELECT TO salgs_worker USING (true);

ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY jobs_actor ON jobs TO salgs_api USING (actor = current_setting('salgs.actor', true));
CREATE POLICY jobs_worker_read ON jobs FOR SELECT TO salgs_worker USING (true);
CREATE POLICY jobs_worker_update ON jobs FOR UPDATE TO salgs_worker USING (true);

ALTER TABLE job_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_uploads FORCE ROW LEVEL SECURITY;
CREATE POLICY job_uploads_actor ON job_uploads TO salgs_api USING (actor = current_setting('salgs.actor', true));
CREATE POLICY job_uploads_worker_read ON job_uploads FOR SELECT TO salgs_worker USING (true);

CREATE POLICY uploads_cleanup_read ON uploads FOR SELECT TO salgs_cleanup
    USING (bytes IS NULL AND created_at < now() - interval '24 hours');
CREATE POLICY uploads_cleanup_delete ON uploads FOR DELETE TO salgs_cleanup
    USING (bytes IS NULL AND created_at < now() - interval '24 hours');


GRANT SELECT, INSERT ON uploads, jobs, job_uploads TO salgs_api;
GRANT UPDATE (bytes) ON uploads TO salgs_api;
GRANT SELECT ON uploads, jobs, job_uploads TO salgs_worker;
GRANT UPDATE (state, attempts, available_at, lease_id, lease_until, updated_at) ON jobs TO salgs_worker;
GRANT SELECT (actor, id, bytes, created_at, object_key), DELETE ON uploads TO salgs_cleanup;

COMMIT;
