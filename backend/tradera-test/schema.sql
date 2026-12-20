-- Same D1 database as the Vision relay: devices is shared and read only here.
CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, spki TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tradera_logins (id TEXT PRIMARY KEY, device TEXT NOT NULL, skey TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tradera_accounts (device TEXT PRIMARY KEY, user_id INTEGER NOT NULL, token TEXT NOT NULL, expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tradera_requests (request_id INTEGER PRIMARY KEY, device TEXT NOT NULL, item_id INTEGER, created INTEGER NOT NULL);
