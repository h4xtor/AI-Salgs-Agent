<?php
declare(strict_types=1);

/**
 * Fælles hjælpefunktioner for AAS-dashboardet.
 * Returnerer aldrig hemmeligheder eller stack traces til klienten.
 */

function aas_config(): array
{
    static $cfg = null;
    if ($cfg !== null) {
        return $cfg;
    }
    $path = __DIR__ . '/config.php';
    if (!is_file($path)) {
        error_log('AAS: config.php mangler');
        aas_fail(500);
    }
    $loaded = require $path;
    if (!is_array($loaded)) {
        error_log('AAS: config.php returnerer ikke et array');
        aas_fail(500);
    }
    $loaded += [
        'allowed_origins' => ['https://localhost', 'http://localhost'],
        'owner_emails'    => [],
    ];
    $cfg = $loaded;
    return $cfg;
}

function aas_fail(int $code, string $msg = ''): never
{
    http_response_code($code);
    if ($msg !== '') {
        header('Content-Type: text/plain; charset=utf-8');
        echo $msg;
    }
    exit;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $cfg = aas_config();
    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=utf8mb4', $cfg['db_host'], $cfg['db_name']);
    try {
        $pdo = new PDO($dsn, (string)$cfg['db_user'], (string)$cfg['db_pass'], [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
    } catch (Throwable $e) {
        error_log('AAS: DB-forbindelse fejlede: ' . $e->getMessage());
        aas_fail(500);
    }
    return $pdo;
}

function send_security_headers(bool $dashboard = true): void
{
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    header('X-Frame-Options: DENY');
    header('Permissions-Policy: interest-cohort=()');
    if ($dashboard) {
        header("Content-Security-Policy: default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data:; connect-src 'self' https://accounts.google.com/gsi/; base-uri 'none'; form-action 'self' https://accounts.google.com");
    }
}

function aas_session_start(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/AAS/',
        'secure'   => true,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_name('AASSESS');
    session_start();

    // 8 timers levetid.
    $now = time();
    if (!isset($_SESSION['created'])) {
        $_SESSION['created'] = $now;
    } elseif ($now - (int)$_SESSION['created'] > 8 * 3600) {
        aas_session_destroy();
        session_start();
        $_SESSION['created'] = $now;
    }
}

function aas_session_destroy(): void
{
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires'  => time() - 42000,
            'path'     => $p['path'] ?: '/AAS/',
            'domain'   => $p['domain'] ?? '',
            'secure'   => true,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }
    session_destroy();
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return (string)$_SESSION['csrf'];
}

function check_csrf(?string $token): bool
{
    return is_string($token)
        && isset($_SESSION['csrf'])
        && hash_equals((string)$_SESSION['csrf'], $token);
}

function current_owner(): ?string
{
    return isset($_SESSION['owner_email']) ? (string)$_SESSION['owner_email'] : null;
}

/** Redirecter til login-siden hvis ikke logget ind. */
function require_owner(): string
{
    aas_session_start();
    $email = current_owner();
    if ($email === null) {
        header('Location: ./index.php', true, 302);
        exit;
    }
    return $email;
}

function json_out(int $code, array $data): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** Whitelist af periode i dage. */
function parse_period_days(?string $raw): int
{
    $allowed = [7, 30, 90];
    $n = (int)($raw ?? '30');
    return in_array($n, $allowed, true) ? $n : 30;
}

/** Returnerer absolut URL til login.php (til Google data-login_uri). */
function login_uri_absolute(): string
{
    // Fast adresse fra config: Host-headeren styres af klienten og må ikke bestemme, hvor Google sender login-beviset hen.
    $base = rtrim((string)(aas_config()['base_url'] ?? 'https://lense.dk/AAS'), '/');
    return $base . '/login.php';
}

function e(?string $s): string
{
    return htmlspecialchars((string)$s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
