<?php
declare(strict_types=1);

require __DIR__ . '/lib.php';

send_security_headers(false);
aas_session_start();

header('Content-Type: text/plain; charset=utf-8');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    exit;
}

$credential = $_POST['credential'] ?? '';
$gcsrf      = $_POST['g_csrf_token'] ?? null;
$cookieName = 'g_csrf_token';
$cookieVal  = $_COOKIE[$cookieName] ?? null;

if (!is_string($credential) || $credential === ''
    || !is_string($gcsrf) || !is_string($cookieVal)
    || !hash_equals($cookieVal, $gcsrf)) {
    http_response_code(403);
    echo 'Login mislykkedes.';
    exit;
}

$cfg = aas_config();
$clientId = (string)($cfg['google_client_id'] ?? '');
if ($clientId === '') {
    error_log('AAS: google_client_id mangler i config');
    http_response_code(500);
    echo 'Serverfejl.';
    exit;
}

$url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' . urlencode($credential);
$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT        => 5,
    CURLOPT_CONNECTTIMEOUT => 3,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_SSL_VERIFYPEER => true,
]);
$resp = curl_exec($ch);
$code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$cerr = curl_error($ch);
curl_close($ch);

if ($resp === false || $code !== 200 || $cerr !== '') {
    error_log('AAS: tokeninfo fejlede: ' . $cerr);
    http_response_code(403);
    echo 'Login mislykkedes.';
    exit;
}

$info = json_decode((string)$resp, true);
if (!is_array($info)) {
    http_response_code(403);
    echo 'Login mislykkedes.';
    exit;
}

$aud = (string)($info['aud'] ?? '');
$iss = (string)($info['iss'] ?? '');
$email = strtolower((string)($info['email'] ?? ''));
$verified = (string)($info['email_verified'] ?? '');
$exp = (int)($info['exp'] ?? 0);
$now = time();

$owners = array_map('strtolower', array_map('strval', (array)($cfg['owner_emails'] ?? [])));

$ok = $aud === $clientId
    && in_array($iss, ['accounts.google.com', 'https://accounts.google.com'], true)
    && $verified === 'true'
    && $exp > $now
    && $email !== ''
    && in_array($email, $owners, true);

if (!$ok) {
    http_response_code(403);
    echo 'Login mislykkedes.';
    exit;
}

session_regenerate_id(true);
$_SESSION['owner_email'] = $email;
$_SESSION['created']     = time();
$_SESSION['login_time']  = time();

header('Location: ./', true, 302);
exit;
