<?php
declare(strict_types=1);

require __DIR__ . '/lib.php';

send_security_headers(false);
require_owner();

$days = parse_period_days(is_string($_GET['days'] ?? null) ? $_GET['days'] : null);
$since = gmdate('Y-m-d H:i:s', time() - $days * 86400);

$pdo = db();
$stmt = $pdo->prepare(
    'SELECT install_id, sid, t, name, screen, detail, dur, ts
     FROM events WHERE ts >= ? ORDER BY ts ASC'
);
$stmt->execute([$since]);

$filename = 'aas-events-' . $days . 'd-' . gmdate('Ymd-His') . '.csv';

header('Content-Type: text/csv; charset=utf-8');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Cache-Control: no-store');

$out = fopen('php://output', 'w');
// UTF-8 BOM så Excel viser æøå korrekt.
fwrite($out, "\xEF\xBB\xBF");
fputcsv($out, ['install_id', 'sid', 't', 'name', 'screen', 'detail', 'dur', 'ts']);

while ($row = $stmt->fetch()) {
    fputcsv($out, [
        (string)$row['install_id'],
        (string)($row['sid'] ?? ''),
        (string)$row['t'],
        (string)($row['name'] ?? ''),
        (string)($row['screen'] ?? ''),
        (string)($row['detail'] ?? ''),
        $row['dur'] === null ? '' : (string)(int)$row['dur'],
        (string)$row['ts'],
    ]);
}
fclose($out);
exit;
