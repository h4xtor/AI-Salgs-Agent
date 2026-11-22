import { createHash } from 'node:crypto';

const stylesheet = `
:root {
  color-scheme: dark;
  font-family: system-ui, sans-serif;
  color: #f0f4ff;
  background: #0c1323;
  --muted: #b0bedb;
  --edge: #2c3a55;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: radial-gradient(ellipse 60rem 30rem at 45% 0%, #202e53, transparent);
}
.shell {
  width: min(68rem, 100% - 2rem);
  margin-inline: auto;
}
.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .75rem;
  padding-block: 1.2rem;
  border-bottom: 1px solid var(--edge);
}
.brand { font-weight: 750; letter-spacing: -.025em; }
.dashboard { padding-block: clamp(2rem, 7vw, 4rem); }
h1, h2 { margin: 0; line-height: 1.12; letter-spacing: -.035em; }
h1 { font-size: clamp(2rem, 7vw, 3.5rem); }
h2 { font-size: 1.25rem; }
button {
  min-height: 2.75rem;
  border: 1px solid #526486;
  border-radius: .65rem;
  padding: .55rem .95rem;
  color: inherit;
  background: #1d2940;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}
button:hover { background: #29395a; }
button:focus-visible { outline: 2px solid #b1c4ff; outline-offset: 3px; }
.overview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  gap: 1rem;
  margin-top: 1.75rem;
}
.panel {
  border: 1px solid var(--edge);
  border-radius: 1.15rem;
  background: #141e33;
  padding: clamp(1rem, 3.5vw, 1.5rem);
}
.metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .75rem;
  margin: 1rem 0 0;
}
.jobs { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.metric {
  border: 1px solid var(--edge);
  border-radius: .75rem;
  background: #101a2e;
  padding: .85rem;
}
dt { color: var(--muted); font-size: .85rem; }
dd {
  margin: .4rem 0 0;
  font-size: clamp(1.5rem, 3vw, 2.15rem);
  line-height: 1.05;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.failed dd { color: #ffb4ab; }
.login {
  display: grid;
  place-items: center;
  width: min(29rem, 100% - 2rem);
  min-height: 100vh;
  margin-inline: auto;
  padding-block: 2rem;
}
.login .panel { width: 100%; padding: clamp(1.25rem, 6vw, 2.5rem); }
.login h1 { margin: .65rem 0 1.5rem; font-size: clamp(2rem, 10vw, 2.75rem); }
.login button {
  width: 100%;
  color: #151d37;
  background: #b1c4ff;
  border-color: transparent;
}
.login button:hover { background: #c6d3ff; }
@media (max-width: 60rem) {
  .overview { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 36rem) {
  .jobs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;

const styleHash = createHash('sha256').update(stylesheet).digest('base64');
export const adminCsp = `default-src 'none'; style-src 'sha256-${styleHash}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`;

const numberFormat = new Intl.NumberFormat('da-DK');

function metric(label, value, className = 'metric') {
  const count = Number.isSafeInteger(value) && value >= 0 ? numberFormat.format(value) : '—';
  return `<div class="${className}"><dt>${label}</dt><dd>${count}</dd></div>`;
}

function document(title, content) {
  return `<!doctype html>
<html lang="da">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · Salgsassistent</title>
  <style>${stylesheet}</style>
</head>
<body>
${content}
</body>
</html>`;
}

export function renderAdminLogin() {
  return document('Ejerlogin', `<main class="login">
  <div class="panel">
    <div class="brand">Salgsassistent</div>
    <h1>Ejerlogin</h1>
    <form method="post" action="/admin/login">
      <button type="submit">Log ind</button>
    </form>
  </div>
</main>`);
}

export function renderAdminOverview(metrics) {
  const jobs = metrics?.jobs;
  return document('Driftsoversigt', `<header class="bar shell">
  <div class="brand">Salgsassistent</div>
  <form method="post" action="/admin/logout">
    <button type="submit">Log ud</button>
  </form>
</header>
<main class="dashboard shell">
  <h1>Driftsoversigt</h1>
  <div class="overview">
    <section class="panel" aria-labelledby="uploads">
      <h2 id="uploads">Uploads</h2>
      <dl class="metrics">
        ${metric('Uploads i alt', metrics?.uploads)}
        ${metric('Fuldførte uploads', metrics?.complete_uploads)}
      </dl>
    </section>
    <section class="panel" aria-labelledby="jobs">
      <h2 id="jobs">AI-job</h2>
      <dl class="metrics jobs">
        ${metric('I kø', jobs?.queued)}
        ${metric('I gang', jobs?.running)}
        ${metric('Gennemført', jobs?.succeeded)}
        ${metric('Fejlet', jobs?.failed, 'metric failed')}
      </dl>
    </section>
  </div>
</main>`);
}
