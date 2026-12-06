<?php
declare(strict_types=1);

require __DIR__ . '/lib.php';

send_security_headers(false);
aas_session_start();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    exit;
}

if (!check_csrf($_POST['csrf'] ?? null)) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Ugyldig CSRF-token.';
    exit;
}

aas_session_destroy();

header('Location: ./', true, 302);
exit;
