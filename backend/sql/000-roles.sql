DO $roles$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'salgs_api') THEN
        CREATE ROLE salgs_api NOLOGIN NOSUPERUSER NOBYPASSRLS;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'salgs_worker') THEN
        CREATE ROLE salgs_worker NOLOGIN NOSUPERUSER NOBYPASSRLS;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'salgs_cleanup') THEN
        CREATE ROLE salgs_cleanup NOLOGIN NOSUPERUSER NOBYPASSRLS;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'salgs_admin') THEN
        CREATE ROLE salgs_admin NOLOGIN NOSUPERUSER NOBYPASSRLS;
    END IF;
END
$roles$;
