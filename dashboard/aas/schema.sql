-- Salgsrobot – anonym brugsstatistik. MySQL 8 / MariaDB 10.5+
SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS installs (
  install_id CHAR(36) NOT NULL,
  first_seen DATETIME NOT NULL,
  last_seen  DATETIME NOT NULL,
  app        VARCHAR(32) NULL,
  variant    VARCHAR(16) NULL,
  PRIMARY KEY (install_id),
  KEY idx_last_seen (last_seen)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS events (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  install_id CHAR(36) NOT NULL,
  sid        CHAR(36) NULL,
  t          ENUM('session_start','session_end','screen','click','action') NOT NULL,
  name       VARCHAR(64) NULL,
  screen     VARCHAR(64) NULL,
  detail     VARCHAR(64) NULL,
  dur        INT UNSIGNED NULL,
  ts         DATETIME(3) NOT NULL,
  received   DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_ts (ts),
  KEY idx_install_ts (install_id, ts),
  KEY idx_t_ts (t, ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rate (
  install_id CHAR(36) NOT NULL,
  hour       DATETIME NOT NULL,
  n          INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (install_id, hour)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
