<?php
declare(strict_types=1);

require __DIR__ . '/lib.php';

send_security_headers(true);
aas_session_start();

$owner = current_owner();
if ($owner === null) {
    render_login();
    exit;
}

$days = parse_period_days(is_string($_GET['days'] ?? null) ? $_GET['days'] : null);
render_dashboard($owner, $days);
exit;

function render_login(): void
{
    $loginUri = login_uri_absolute();
    $cid = (string)(aas_config()['google_client_id'] ?? '');
    ?>
<!DOCTYPE html>
<html lang="da">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Log ind – Salgsrobot statistik</title>
<style>
  body { font-family: system-ui, sans-serif; background:#f4f6fa; margin:0; display:flex; min-height:100vh; align-items:center; justify-content:center; }
  .card { background:#fff; padding:2rem 2.5rem; border-radius:12px; box-shadow:0 4px 20px rgba(0,0,0,.08); text-align:center; }
  h1 { font-size:1.25rem; margin:0 0 1.25rem; color:#222; }
  p { color:#555; font-size:.9rem; }
</style>
</head>
<body>
  <div class="card">
    <h1>Salgsrobot – statistik</h1>
    <p>Log ind med din Google-konto for at se statistik.</p>
    <div id="g_id_onload"
         data-client_id="<?= e($cid) ?>"
         data-login_uri="<?= e($loginUri) ?>"
         data-ux_mode="redirect"
         data-auto_prompt="false"></div>
    <div class="g_id_signin" data-type="standard" data-size="large" data-theme="outline" data-text="signin_with" data-shape="rectangular"></div>
  </div>
  <script src="https://accounts.google.com/gsi/client" async defer></script>
</body>
</html>
    <?php
}

function render_dashboard(string $owner, int $days): void
{
    $pdo = db();
    // Data gemmes i UTC; dage og timer vises i dansk tid.
    date_default_timezone_set('Europe/Copenhagen');
    $off = (int)date('Z');
    $since = gmdate('Y-m-d H:i:s', time() - $days * 86400);
    $today = gmdate('Y-m-d H:i:s', strtotime('today'));

    // Nøgletal
    $totalInstalls = (int)$pdo->query('SELECT COUNT(*) FROM installs')->fetchColumn();

    $stmt = $pdo->prepare('SELECT COUNT(*) FROM installs WHERE first_seen >= ?');
    $stmt->execute([$since]);
    $newInstalls = (int)$stmt->fetchColumn();

    $stmt = $pdo->prepare('SELECT COUNT(DISTINCT install_id) FROM events WHERE ts >= ?');
    $stmt->execute([$today]);
    $activeToday = (int)$stmt->fetchColumn();

    $d7 = gmdate('Y-m-d H:i:s', time() - 7 * 86400);
    $stmt = $pdo->prepare('SELECT COUNT(DISTINCT install_id) FROM events WHERE ts >= ?');
    $stmt->execute([$d7]);
    $active7 = (int)$stmt->fetchColumn();

    $d30 = gmdate('Y-m-d H:i:s', time() - 30 * 86400);
    $stmt = $pdo->prepare('SELECT COUNT(DISTINCT install_id) FROM events WHERE ts >= ?');
    $stmt->execute([$d30]);
    $active30 = (int)$stmt->fetchColumn();

    // En session kan have flere session_end (appen skjules og genoptages inden 30 min):
    // længden er summen pr. sid.
    $stmt = $pdo->prepare("SELECT SUM(dur) FROM events WHERE t='session_end' AND dur IS NOT NULL AND ts >= ? GROUP BY sid ORDER BY 1");
    $stmt->execute([$since]);
    $durs = array_map('floatval', $stmt->fetchAll(PDO::FETCH_COLUMN));
    $sessionsInPeriod = count($durs);
    $avgDur = $durs ? array_sum($durs) / count($durs) / 1000.0 : 0.0;
    $mid = intdiv(count($durs), 2);
    $medianDur = !$durs ? 0.0 : (count($durs) % 2 ? $durs[$mid] : ($durs[$mid - 1] + $durs[$mid]) / 2) / 1000.0;

    // Sessioner pr. aktiv bruger
    $stmt = $pdo->prepare("SELECT COUNT(DISTINCT install_id) FROM events WHERE t='session_end' AND ts >= ?");
    $stmt->execute([$since]);
    $sessUsers = (int)$stmt->fetchColumn();
    $sessionsPerUser = $sessUsers > 0 ? $sessionsInPeriod / $sessUsers : 0.0;

    // Gns. tid pr. bruger pr. dag
    $totalTime = 0.0;
    $stmt = $pdo->prepare("SELECT install_id, SUM(dur)/1000.0 AS s FROM events WHERE t='session_end' AND dur IS NOT NULL AND ts >= ? GROUP BY install_id");
    $stmt->execute([$since]);
    foreach ($stmt as $r) {
        $totalTime += (float)$r['s'];
    }
    $avgTimePerUserPerDay = $sessUsers > 0 ? $totalTime / $sessUsers / $days : 0.0;

    // Aktive brugere pr. dag
    $activeByDay = [];
    $stmt = $pdo->prepare("SELECT DATE(ts + INTERVAL ? SECOND) d, COUNT(DISTINCT install_id) c FROM events WHERE ts >= ? GROUP BY d ORDER BY d");
    $stmt->execute([$off, $since]);
    foreach ($stmt as $r) {
        $activeByDay[(string)$r['d']] = (int)$r['c'];
    }

    $newByDay = [];
    $stmt = $pdo->prepare("SELECT DATE(first_seen + INTERVAL ? SECOND) d, COUNT(*) c FROM installs WHERE first_seen >= ? GROUP BY d ORDER BY d");
    $stmt->execute([$off, $since]);
    foreach ($stmt as $r) {
        $newByDay[(string)$r['d']] = (int)$r['c'];
    }

    // Serie med alle dage i perioden.
    $seriesActive = [];
    $seriesNew    = [];
    for ($i = $days - 1; $i >= 0; $i--) {
        $d = date('Y-m-d', time() - $i * 86400);
        $seriesActive[$d] = $activeByDay[$d] ?? 0;
        $seriesNew[$d]    = $newByDay[$d]    ?? 0;
    }

    // Top 20 klik
    $stmt = $pdo->prepare("SELECT name, screen, COUNT(*) c, COUNT(DISTINCT install_id) u
        FROM events WHERE t='click' AND ts >= ? AND name IS NOT NULL
        GROUP BY name, screen ORDER BY c DESC LIMIT 20");
    $stmt->execute([$since]);
    $topClicks = $stmt->fetchAll();

    // Top skærme
    $stmt = $pdo->prepare("SELECT name, COUNT(*) c, COUNT(DISTINCT install_id) u
        FROM events WHERE t='screen' AND ts >= ? AND name IS NOT NULL
        GROUP BY name ORDER BY c DESC LIMIT 20");
    $stmt->execute([$since]);
    $topScreens = $stmt->fetchAll();

    // Handlinger
    $stmt = $pdo->prepare("SELECT name, detail, COUNT(*) c, COUNT(DISTINCT install_id) u
        FROM events WHERE t='action' AND ts >= ? AND name IS NOT NULL
        GROUP BY name, detail ORDER BY c DESC LIMIT 30");
    $stmt->execute([$since]);
    $actions = $stmt->fetchAll();

    // Tragt: unikke brugere for app åbnet -> photo_added -> result_shown -> publish_opened
    $funnelSteps = [
        ['label' => 'App åbnet',       'sql' => "SELECT COUNT(DISTINCT install_id) FROM events WHERE t='session_start' AND ts >= ?"],
        ['label' => 'photo_added',     'sql' => "SELECT COUNT(DISTINCT install_id) FROM events WHERE t='action' AND name='photo_added' AND ts >= ?"],
        ['label' => 'result_shown',    'sql' => "SELECT COUNT(DISTINCT install_id) FROM events WHERE t='screen' AND name='result' AND ts >= ?"],
        ['label' => 'publish_opened',  'sql' => "SELECT COUNT(DISTINCT install_id) FROM events WHERE t='action' AND name='publish_opened' AND ts >= ?"],
    ];
    $funnel = [];
    foreach ($funnelSteps as $s) {
        $st = $pdo->prepare($s['sql']);
        $st->execute([$since]);
        $funnel[] = ['label' => $s['label'], 'count' => (int)$st->fetchColumn()];
    }

    // App-versioner
    $stmt = $pdo->prepare("SELECT COALESCE(app,'(ukendt)') app, COUNT(DISTINCT install_id) c FROM installs GROUP BY app ORDER BY c DESC");
    $stmt->execute();
    $appVersions = $stmt->fetchAll();

    $stmt = $pdo->prepare("SELECT COALESCE(variant,'(ukendt)') variant, COUNT(DISTINCT install_id) c FROM installs GROUP BY variant ORDER BY c DESC");
    $stmt->execute();
    $variants = $stmt->fetchAll();

    // Sessioner pr. time på dagen
    $byHour = array_fill(0, 24, 0);
    $stmt = $pdo->prepare("SELECT HOUR(ts + INTERVAL ? SECOND) h, COUNT(*) c FROM events WHERE t='session_start' AND ts >= ? GROUP BY h");
    $stmt->execute([$off, $since]);
    foreach ($stmt as $r) {
        $byHour[(int)$r['h']] = (int)$r['c'];
    }

    $csrf = csrf_token();

    // Hjælpere til visning.
    $maxActive = max(1, ...array_values($seriesActive));
    $maxNew    = max(1, ...array_values($seriesNew));
    $maxHour   = max(1, ...$byHour);
    $maxFunnel = max(1, ...array_map(fn($r) => $r['count'], $funnel));

    ?>
<!DOCTYPE html>
<html lang="da">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Salgsrobot – statistik</title>
<style>
  :root { --c1:#2b6cb0; --c2:#38a169; --bg:#f4f6fa; --card:#fff; --bd:#e2e6ee; --tx:#222; --mut:#667; }
  * { box-sizing:border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; background:var(--bg); color:var(--tx); margin:0; padding:1.5rem; }
  h1 { font-size:1.5rem; margin:0 0 .5rem; }
  h2 { font-size:1.05rem; margin:1.5rem 0 .75rem; color:#333; }
  header { display:flex; flex-wrap:wrap; gap:.75rem; align-items:center; justify-content:space-between; margin-bottom:1rem; }
  .toolbar { display:flex; gap:.5rem; align-items:center; flex-wrap:wrap; }
  .pill { display:inline-block; padding:.3rem .7rem; border:1px solid var(--bd); border-radius:999px; background:#fff; text-decoration:none; color:var(--tx); font-size:.85rem; }
  .pill.active { background:var(--c1); color:#fff; border-color:var(--c1); }
  .btn { display:inline-block; padding:.4rem .9rem; background:var(--c1); color:#fff; border-radius:8px; text-decoration:none; border:none; cursor:pointer; font-size:.85rem; }
  .btn.secondary { background:#555; }
  .card { background:var(--card); border:1px solid var(--bd); border-radius:12px; padding:1rem 1.25rem; margin-bottom:1.25rem; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(160px, 1fr)); gap:.75rem; }
  .kpi { background:var(--card); border:1px solid var(--bd); border-radius:10px; padding:.75rem .9rem; }
  .kpi .label { font-size:.75rem; color:var(--mut); text-transform:uppercase; letter-spacing:.03em; }
  .kpi .val { font-size:1.35rem; font-weight:600; margin-top:.2rem; }
  table { width:100%; border-collapse:collapse; font-size:.88rem; }
  th, td { text-align:left; padding:.4rem .5rem; border-bottom:1px solid var(--bd); }
  th { color:var(--mut); font-weight:600; font-size:.78rem; text-transform:uppercase; letter-spacing:.03em; }
  .charts { display:grid; grid-template-columns:1fr 1fr; gap:1rem; }
  @media (max-width:700px){ .charts{ grid-template-columns:1fr; } }
  .bars { display:flex; align-items:flex-end; gap:2px; height:130px; padding-top:.5rem; }
  .bar { flex:1; background:var(--c1); border-radius:2px 2px 0 0; min-height:2px; }
  .bar.new { background:var(--c2); }
  .bar-wrap { position:relative; }
  .bar-labels { display:flex; justify-content:space-between; font-size:.7rem; color:var(--mut); margin-top:.3rem; }
  .hour-bars { display:flex; align-items:flex-end; gap:1px; height:80px; }
  .hour-bars .bar { background:#805ad5; }
  .hour-labels { display:flex; justify-content:space-between; font-size:.7rem; color:var(--mut); margin-top:.2rem; }
  .funnel { display:flex; flex-direction:column; gap:.35rem; }
  .funnel .row { display:flex; align-items:center; gap:.5rem; }
  .funnel .name { width:160px; font-size:.85rem; color:#333; }
  .funnel .bar2 { height:18px; background:#4299e1; border-radius:4px; min-width:2px; }
  .funnel .cnt { font-size:.8rem; color:var(--mut); }
  .muted { color:var(--mut); font-size:.85rem; }
  .scroll { max-height:340px; overflow:auto; }
</style>
</head>
<body>
<header>
  <h1>Salgsrobot – statistik</h1>
  <div class="toolbar">
    <a class="pill <?= $days===7?'active':'' ?>"  href="?days=7">7 dage</a>
    <a class="pill <?= $days===30?'active':'' ?>" href="?days=30">30 dage</a>
    <a class="pill <?= $days===90?'active':'' ?>" href="?days=90">90 dage</a>
    <a class="btn" href="export.php?days=<?= (int)$days ?>">Download CSV</a>
    <form method="post" action="logout.php" style="display:inline">
      <input type="hidden" name="csrf" value="<?= e($csrf) ?>">
      <button class="btn secondary" type="submit">Log ud</button>
    </form>
  </div>
</header>
<p class="muted">Indlogget som <?= e($owner) ?> · viser seneste <?= (int)$days ?> dage</p>

<section class="grid">
  <div class="kpi"><div class="label">Installationer i alt</div><div class="val"><?= (int)$totalInstalls ?></div></div>
  <div class="kpi"><div class="label">Nye i perioden</div><div class="val"><?= (int)$newInstalls ?></div></div>
  <div class="kpi"><div class="label">Aktive i dag</div><div class="val"><?= (int)$activeToday ?></div></div>
  <div class="kpi"><div class="label">Aktive 7 dage</div><div class="val"><?= (int)$active7 ?></div></div>
  <div class="kpi"><div class="label">Aktive 30 dage</div><div class="val"><?= (int)$active30 ?></div></div>
  <div class="kpi"><div class="label">Sessioner i perioden</div><div class="val"><?= (int)$sessionsInPeriod ?></div></div>
  <div class="kpi"><div class="label">Gns. sessionslængde</div><div class="val"><?= e(fmt_dur($avgDur)) ?></div></div>
  <div class="kpi"><div class="label">Median sessionslængde</div><div class="val"><?= e(fmt_dur($medianDur)) ?></div></div>
  <div class="kpi"><div class="label">Sessioner pr. bruger</div><div class="val"><?= e(number_format($sessionsPerUser, 2, ',', '.')) ?></div></div>
  <div class="kpi"><div class="label">Tid/bruger/dag</div><div class="val"><?= e(fmt_dur($avgTimePerUserPerDay)) ?></div></div>
</section>

<div class="charts">
  <div class="card bar-wrap">
    <h2>Aktive brugere pr. dag</h2>
    <div class="bars">
      <?php foreach ($seriesActive as $d => $v): ?>
        <div class="bar" style="height:<?= (int)max(2, round($v / $maxActive * 120)) ?>px" title="<?= e($d) ?>: <?= (int)$v ?>"></div>
      <?php endforeach; ?>
    </div>
    <div class="bar-labels">
      <span><?= e(array_key_first($seriesActive)) ?></span>
      <span><?= e(array_key_last($seriesActive)) ?></span>
    </div>
  </div>

  <div class="card bar-wrap">
    <h2>Nye installationer pr. dag</h2>
    <div class="bars">
      <?php foreach ($seriesNew as $d => $v): ?>
        <div class="bar new" style="height:<?= (int)max(2, round($v / $maxNew * 120)) ?>px" title="<?= e($d) ?>: <?= (int)$v ?>"></div>
      <?php endforeach; ?>
    </div>
    <div class="bar-labels">
      <span><?= e(array_key_first($seriesNew)) ?></span>
      <span><?= e(array_key_last($seriesNew)) ?></span>
    </div>
  </div>
</div>

<div class="card">
  <h2>Tragt (unikke brugere i perioden)</h2>
  <div class="funnel">
    <?php foreach ($funnel as $step): ?>
      <div class="row">
        <div class="name"><?= e($step['label']) ?></div>
        <div class="bar2" style="width:<?= (int)max(2, round($step['count'] / $maxFunnel * 300)) ?>px"></div>
        <div class="cnt"><?= (int)$step['count'] ?></div>
      </div>
    <?php endforeach; ?>
  </div>
</div>

<div class="card">
  <h2>Sessioner pr. time på dagen</h2>
  <div class="hour-bars">
    <?php foreach ($byHour as $h => $v): ?>
      <div class="bar" style="height:<?= (int)max(2, round($v / $maxHour * 70)) ?>px" title="kl. <?= (int)$h ?>: <?= (int)$v ?>"></div>
    <?php endforeach; ?>
  </div>
  <div class="hour-labels"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
</div>

<div class="card scroll">
  <h2>Top 20 klik</h2>
  <table>
    <thead><tr><th>Navn</th><th>Skærm</th><th>Antal</th><th>Unikke</th></tr></thead>
    <tbody>
      <?php foreach ($topClicks as $r): ?>
        <tr>
          <td><?= e((string)$r['name']) ?></td>
          <td><?= e((string)($r['screen'] ?? '')) ?></td>
          <td><?= (int)$r['c'] ?></td>
          <td><?= (int)$r['u'] ?></td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>

<div class="card scroll">
  <h2>Top skærme</h2>
  <table>
    <thead><tr><th>Skærm</th><th>Visninger</th><th>Unikke</th></tr></thead>
    <tbody>
      <?php foreach ($topScreens as $r): ?>
        <tr>
          <td><?= e((string)$r['name']) ?></td>
          <td><?= (int)$r['c'] ?></td>
          <td><?= (int)$r['u'] ?></td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>

<div class="card scroll">
  <h2>Handlinger</h2>
  <table>
    <thead><tr><th>Handling</th><th>Detalje</th><th>Antal</th><th>Unikke</th></tr></thead>
    <tbody>
      <?php foreach ($actions as $r): ?>
        <tr>
          <td><?= e((string)$r['name']) ?></td>
          <td><?= e((string)($r['detail'] ?? '')) ?></td>
          <td><?= (int)$r['c'] ?></td>
          <td><?= (int)$r['u'] ?></td>
        </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
</div>

<div class="charts">
  <div class="card">
    <h2>App-versioner</h2>
    <table>
      <thead><tr><th>Version</th><th>Installationer</th></tr></thead>
      <tbody>
        <?php foreach ($appVersions as $r): ?>
          <tr><td><?= e((string)$r['app']) ?></td><td><?= (int)$r['c'] ?></td></tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
  <div class="card">
    <h2>Varianter</h2>
    <table>
      <thead><tr><th>Variant</th><th>Installationer</th></tr></thead>
      <tbody>
        <?php foreach ($variants as $r): ?>
          <tr><td><?= e((string)$r['variant']) ?></td><td><?= (int)$r['c'] ?></td></tr>
        <?php endforeach; ?>
      </tbody>
    </table>
  </div>
</div>

</body>
</html>
    <?php
}

function fmt_dur(float $sec): string
{
    if ($sec <= 0) {
        return '0 s';
    }
    $s = (int)round($sec);
    if ($s < 60) {
        return $s . ' s';
    }
    $m = intdiv($s, 60);
    $r = $s % 60;
    if ($m < 60) {
        return $m . ' m ' . $r . ' s';
    }
    $h = intdiv($m, 60);
    $m = $m % 60;
    return $h . ' t ' . $m . ' m';
}
