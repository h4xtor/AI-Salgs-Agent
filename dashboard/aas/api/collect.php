<?php
declare(strict_types=1);

/**
 * Modtager anonym brugsstatistik fra Android-appen.
 * Body: JSON, max 64 KB, Content-Type: text/plain.
 * Svar: 204 ved succes, 400 ved ugyldig body, 429 ved for mange.
 */

require __DIR__ . '/../lib.php';

const MAX_BODY      = 65536;
const MAX_EVENTS    = 100;
const RATE_LIMIT    = 600;   // events pr. install pr. time
const GLOBAL_LIMIT  = 30000; // events pr. time i alt (prototype: få hundrede testere)
const GLOBAL_BUCKET = '00000000-0000-0000-0000-000000000000';
const ALLOWED_T     = ['session_start', 'session_end', 'screen', 'click', 'action'];
const MAX_AGE_SEC   = 30 * 86400;
const MAX_FUTURE_MS = 3600 * 1000;

send_security_headers(false);

// CORS for browsers (app bruger text/plain og udløser ikke preflight).
if (isset($_SERVER['HTTP_ORIGIN'])) {
    $origin = (string)$_SERVER['HTTP_ORIGIN'];
    $allowed = aas_config()['allowed_origins'] ?? [];
    if (is_array($allowed) && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Methods: POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type');
        header('Access-Control-Max-Age: 600');
    }
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}
if ($method !== 'POST') {
    http_response_code(405);
    header('Allow: POST, OPTIONS');
    exit;
}

$raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
if ($raw === false || $raw === '' || strlen($raw) > MAX_BODY) {
    http_response_code(400);
    exit;
}

$data = json_decode($raw, true);
if (!is_array($data) || !isset($data['v'], $data['install'], $data['events'])
    || !is_string($data['install']) || !is_array($data['events'])
    || (int)$data['v'] !== 1) {
    http_response_code(400);
    exit;
}

$install = strtolower($data['install']);
if (!is_uuid($install) || $install === GLOBAL_BUCKET) {
    http_response_code(400);
    exit;
}
$app     = isset($data['app'])     && is_string($data['app'])     ? substr($data['app'], 0, 32)     : null;
$variant = isset($data['variant']) && is_string($data['variant']) ? substr($data['variant'], 0, 16) : null;

$nowMs = (int)round(microtime(true) * 1000);
$events = [];
foreach ($data['events'] as $ev) {
    if (count($events) >= MAX_EVENTS) {
        break;
    }
    $clean = validate_event($ev, $nowMs);
    if ($clean !== null) {
        $events[] = $clean;
    }
    // Ugyldige events droppes enkeltvis.
}

if ($events === []) {
    http_response_code(204);
    exit;
}

$pdo = db();

// Rate limit pr. time (INSERT ... ON DUPLICATE KEY UPDATE er atomisk).
$hour = gmdate('Y-m-d H:00:00');
$stmt = $pdo->prepare('INSERT INTO rate (install_id, hour, n) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE n = n + VALUES(n)');
$stmt->execute([$install, $hour, count($events)]);

// Fælles loft for alle installationer: install-id vælges af klienten, så loftet pr. id alene stopper ikke en angriber.
$stmt->execute([GLOBAL_BUCKET, $hour, count($events)]);

$stmt = $pdo->prepare('SELECT install_id, n FROM rate WHERE install_id IN (?, ?) AND hour = ?');
$stmt->execute([$install, GLOBAL_BUCKET, $hour]);
$counts = $stmt->fetchAll(PDO::FETCH_KEY_PAIR);
if ((int)($counts[$install] ?? 0) > RATE_LIMIT || (int)($counts[GLOBAL_BUCKET] ?? 0) > GLOBAL_LIMIT) {
    http_response_code(429);
    exit;
}

$now  = gmdate('Y-m-d H:i:s');

try {
    $pdo->beginTransaction();

    // Upsert install: first_seen bevares.
    $stmt = $pdo->prepare(
        'INSERT INTO installs (install_id, first_seen, last_seen, app, variant)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE last_seen = VALUES(last_seen),
                                 app = COALESCE(VALUES(app), app),
                                 variant = COALESCE(VALUES(variant), variant)'
    );
    $stmt->execute([$install, $now, $now, $app, $variant]);

    $ins = $pdo->prepare(
        'INSERT INTO events (install_id, sid, t, name, screen, detail, dur, ts, received)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($events as $ev) {
        $ins->execute([
            $install,
            $ev['sid'],
            $ev['t'],
            $ev['name'],
            $ev['screen'],
            $ev['detail'],
            $ev['dur'],
            $ev['ts'],
            $now,
        ]);
    }

    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('AAS collect fejl: ' . $e->getMessage());
    http_response_code(500);
    exit;
}

// 1 % sandsynlighed for oprydning.
if (random_int(1, 100) === 1) {
    try {
        $pdo->exec("DELETE FROM events WHERE ts < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 13 MONTH)");
        $pdo->exec("DELETE FROM rate   WHERE hour < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 DAY)");
    } catch (Throwable $e) {
        error_log('AAS cleanup fejl: ' . $e->getMessage());
    }
}

http_response_code(204);
exit;

/** @return array<string,mixed>|null */
function validate_event(mixed $ev, int $nowMs): ?array
{
    if (!is_array($ev)) {
        return null;
    }
    $t = $ev['t'] ?? null;
    if (!is_string($t) || !in_array($t, ALLOWED_T, true)) {
        return null;
    }
    $sid = isset($ev['sid']) && is_string($ev['sid']) ? strtolower($ev['sid']) : null;
    if ($sid === null || !is_uuid($sid)) {
        return null;
    }

    $ts = $ev['ts'] ?? null;
    if (!is_int($ts) && !is_float($ts)) {
        return null;
    }
    $ts = (int)$ts;
    if ($ts <= 0) {
        return null;
    }
    if ($ts > $nowMs + MAX_FUTURE_MS) {
        return null;
    }
    if ($ts < $nowMs - MAX_AGE_SEC * 1000) {
        return null;
    }

    $name   = sanitize_field($ev['name']   ?? null);
    $screen = sanitize_field($ev['screen'] ?? null);
    $detail = sanitize_field($ev['detail'] ?? null);
    if ($name === false || $screen === false || $detail === false) {
        return null;
    }

    $dur = null;
    if (isset($ev['dur'])) {
        if (!is_int($ev['dur']) && !is_float($ev['dur'])) {
            return null;
        }
        $d = (int)$ev['dur'];
        if ($d < 0 || $d > 86400000) {
            return null;
        }
        $dur = $d;
    }

    return [
        'sid'    => $sid,
        't'      => $t,
        'name'   => $name,
        'screen' => $screen,
        'detail' => $detail,
        'dur'    => $dur,
        'ts'     => gmdate('Y-m-d H:i:s', intdiv($ts, 1000)) . '.' . str_pad((string)($ts % 1000), 3, '0', STR_PAD_LEFT),
    ];
}

/** @return string|null|false null = ikke sat, false = ugyldig */
function sanitize_field(mixed $v): string|null|false
{
    if ($v === null) {
        return null;
    }
    if (!is_string($v)) {
        return false;
    }
    $v = trim($v);
    if ($v === '') {
        return null;
    }
    if (mb_strlen($v, 'UTF-8') > 64) {
        return false;
    }
    if (!preg_match('/^[A-Za-z0-9_ .:\/æøåÆØÅ-]+$/u', $v)) {
        return false;
    }
    return $v;
}

function is_uuid(string $s): bool
{
    return (bool)preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $s);
}
