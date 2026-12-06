# Salgsrobot – anonym brugsstatistik (AAS)

Dashboard og indsamlings-endpoint til anonym brugsstatistik fra Android-appen.
Alt ligger under `https://lense.dk/AAS/`.

Der sendes **aldrig** fotos, fritekst, annoncetekst, priser, e-mail eller IP-adresse.

## 1. Opret database i cPanel

1. Log ind i cPanel hos e-studio.dk.
2. Gå til **MySQL® Databases**.
3. Opret en database, fx `ditbruger_aas`.
4. Opret en databasebruger med et stærkt password.
5. Tilføj brugeren til databasen med **ALL PRIVILEGES**.
6. Notér: database-navn, bruger, password (host er normalt `localhost`).

## 2. Kør schema.sql

1. Åbn **phpMyAdmin** i cPanel.
2. Vælg den nye database i venstre side.
3. Klik på fanen **SQL**.
4. Kopiér hele indholdet af `schema.sql` ind og klik **Udfør**.
5. Kontrollér at tabellerne `installs`, `events` og `rate` er oprettet.

## 3. Opret Google OAuth client

1. Gå til <https://console.cloud.google.com/>.
2. Opret (eller vælg) et projekt.
3. Gå til **APIs & Services → OAuth consent screen**. Vælg *External*, udfyld navn og kontakt-e-mail.
4. Gå til **APIs & Services → Credentials → Create credentials → OAuth client ID**.
5. Application type: **Web application**.
6. **Authorized JavaScript origins**:
   - `https://lense.dk`
7. **Authorized redirect URIs**:
   - `https://lense.dk/AAS/login.php`
8. Kopiér **Client ID** (ender på `.apps.googleusercontent.com`).

## 4. Opret config.php

1. Kopiér `config.example.php` til `config.php`.
2. Udfyld:

```php
return [
    'db_host' => 'localhost',
    'db_name' => 'ditbruger_aas',
    'db_user' => 'ditbruger_aas',
    'db_pass' => 'DIT_STÆRKE_PASSWORD',
    'base_url' => 'https://lense.dk/AAS',
    'google_client_id' => 'xxxxxxxx.apps.googleusercontent.com',
    'owner_emails' => ['din.gmail@gmail.com'],
    'allowed_origins' => ['https://localhost', 'http://localhost'],
];
```

`config.php` indeholder databasens password. Den lægges kun på serveren og er udelukket fra Git (`.gitignore`).

## 5. Upload

1. Åbn **File Manager** i cPanel (eller brug FTP).
2. Opret mappen `public_html/AAS/`.
3. Upload hele indholdet af `dashboard/aas/` dertil, inklusive `.htaccess` og mappen `api/`. Vis skjulte filer, så `.htaccess` kommer med.
4. Læg din udfyldte `config.php` i `public_html/AAS/`.
5. Tjek i cPanel under **Select PHP Version**, at PHP er 8.1 eller nyere, og at `pdo_mysql`, `curl` og `mbstring` er slået til.

## 6. Test

1. `https://lense.dk/AAS/config.php` skal give **403** (filen må ikke kunne hentes).
2. Send en prøve-hændelse (PowerShell):

```powershell
$id = [guid]::NewGuid().ToString(); $ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$body = '{"v":1,"install":"' + $id + '","app":"test","variant":"preview","events":[{"t":"session_start","ts":' + $ts + ',"sid":"' + $id + '"}]}'
Invoke-WebRequest -Method Post -Uri https://lense.dk/AAS/api/collect.php -ContentType 'text/plain;charset=UTF-8' -Body $body -UseBasicParsing | Select-Object StatusCode
```

   Svaret skal være **204**.
3. Åbn `https://lense.dk/AAS/` og log ind med din Google-konto. "Installationer i alt" skal vise 1.
4. Prøve-hændelsen kan slettes i phpMyAdmin: `DELETE FROM events WHERE install_id = '<id>'; DELETE FROM installs WHERE install_id = '<id>';`

## Hvad måles

- Kun i testudgaven **aisalg test**. Prod-appen sender intet.
- Skærmskift, klik (knappens id eller tekst), handlinger (`photo_added`, `publish_opened`, `price_strategy`, `deep_search`, `error`) og sessionslængde.
- Testeren kan slå målingen fra under Indstillinger → Salg.
- Data slettes automatisk efter 13 måneder.
