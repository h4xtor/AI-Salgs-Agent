<?php
// Kopiér denne fil til config.php og udfyld værdierne.
// config.php må ALDRIG deles, committes eller lægges i et offentligt repo.
declare(strict_types=1);

return [
    'db_host' => 'localhost',
    'db_name' => 'dit_database_navn',
    'db_user' => 'dit_database_bruger',
    'db_pass' => 'dit_database_password',

    // Dashboardets faste adresse (bruges som Googles login-adresse).
    'base_url' => 'https://lense.dk/AAS',

    // Google OAuth "Web application" client ID fra Google Cloud Console.
    'google_client_id' => 'xxxxxxxx.apps.googleusercontent.com',

    // Kun disse e-mails får adgang til dashboardet.
    'owner_emails' => [
        'ejer@example.com',
    ],

    // Origins der må kalde collect.php fra browser (CORS).
    'allowed_origins' => [
        'https://localhost',
        'http://localhost',
    ],
];
