# Coach-Praxis in Supabase

Supabase enthält die privaten Arbeitsdaten der Coach-Praxis. Die Oberfläche
unter `workspace-ui/` greift direkt mit einer angemeldeten Coach-Session darauf
zu. Der Laptop muss dafür nicht laufen. Firebase bleibt der Zugang zu den
klientenseitigen Apps; das Firebase-Portal unter `app/` hat einen eigenen Build.

## Daten und Zuständigkeit

- `client_workspaces`: vorhandene Klientenidentität mit stabilem Slug und optionaler Firebase-UID.
- `client_documents`: Anamnese, KLIENT.md und Coaching-Notizen. Die Praxisansicht liest und bearbeitet diese Daten direkt.
- `client_plans`: vorhandene Planstände; Anzeige und JSON-Export in der Praxisansicht. Der bestehende Plan-Editor bleibt unter „Lokale Planung“ mit seiner bisherigen Speicherung auf Disk.
- `csuite_runs`, `workspace_issues`: explizite Runtime-/Issue-Snapshots. Sie führen keine Aufträge in der Cloud aus. `csuite_runs.preview` bleibt leer (Owner 2026-12-04): Entwürfe können Klienten- und Trainingsdetails enthalten, die Supabase nicht braucht. Trainings- und Ernährungsdaten gehören nach Firestore bzw. bleiben lokal, nie nach Supabase.
- Prompts, Skills und Wissensquellen bleiben in Git (`workspaces/`). Kein SQL-Dateispiegel.
- `crm_*`, `coach_clients` und der alte `csuite_workspace_files`-Spiegel sind historische Tabellen; die neue Praxisansicht verwendet sie nicht. Bestehende Datensätze werden nicht gelöscht.

Die vorherigen `coach-supabase-sync-*`-Befehle sind deaktiviert: Ein Upload vom
Laptop darf keine inzwischen bearbeitete Cloud-Notiz überschreiben. Es gibt
keinen automatischen Zwei-Wege-Sync und keine automatische Firestore-Freigabe.
Lokale Dateien bleiben erhalten. Lokale Planung und Cloud-Praxis sind derzeit
explizit getrennte Speicherwege, kein behaupteter vollständiger Cloud-Umzug.

## Zugriff

Projekt `vos`, Ref `flujtgatnpqhfgxfdzxx`, Region `eu-west-1`.
Die bestehende `profiles.role = 'coach'` ist die Berechtigung zur gemeinsamen
Praxis. Das ist eine gemeinsame Coach-Praxis, kein mandantenfähiges SaaS.
Klienten erhalten über diese Oberfläche keinen Zugriff.

Die offizielle `@supabase/supabase-js`-Bibliothek verwaltet Anmeldung,
Token-Erneuerung und PKCE-Callbacks. Neue Konten werden durch die Oberfläche
nicht automatisch angelegt; Coach-Rollen werden administrativ vergeben.

RLS und explizite Spaltenrechte schützen die Praxisdaten. Browser dürfen keine
lokale Konfiguration (`client_env`, `profile`) lesen, keine Tabellen leeren und
keine Klienten-Zuordnungen verändern. Notizen können angelegt und ihre Inhalte
bearbeitet werden. Updates filtern auf den gelesenen `updated_at`-Stand; bei
einer zwischenzeitlichen Änderung bleibt der Entwurf erhalten und die
Oberfläche meldet den Konflikt. Es gibt kein blindes Upsert.

## Entwicklung und Bereitstellung

```sh
npm ci --ignore-scripts
npm run workspace:dev
npm run test:workspace
npm run build:workspace:cloud
```

Vercel baut vom Repo-Root mit `vercel.json` nach `dist-workspace-cloud/`. Dieser Cloud-Build benötigt keine Plan-/Fitness-Checkouts.
Die spätere Vercel-Domain muss in Supabase Auth als erlaubter Redirect auf
`/practice.html` eingetragen werden. Keine Laptop-API wird nach Vercel umgeleitet.
Lokale Planung benötigt weiterhin Coach :9150; die Praxisansicht nicht.

Optionale öffentliche Konfiguration: `VITE_SUPABASE_URL` und
`VITE_SUPABASE_PUBLISHABLE_KEY`. Niemals einen Secret-/Service-Role-Key
als VITE-Variable verwenden. Die vorhandenen öffentlichen Projektwerte sind
als Standard hinterlegt. Auth bleibt originbezogen.

## Verifikation 2026-12-01

Die Zugriffsmigration wurde im bestehenden Projekt angewandt. Eine vollständig
zurückgerollte SQL-Transaktion prüfte anonyme Sperren, Coach-Lesen/-Schreiben
und gesperrte lokale Konfigurationsspalten. Keine Testnotiz blieb bestehen.
Ein echter Browser-Login und die endgültige Vercel-Redirect-Domain sind eine
separate Live-Abnahme; durch Builds allein werden sie nicht bestätigt.

## THE FIRE 4x4 (2026-12-05)

Gesonderter Produktzugang nur für THE FIRE 4x4 (`public.the_fire_blueprints`,
Vitaltrainer Issue #31) — getrennt von der Plan-Generierung:

- Migrationen `20261205141111_the_fire_4x4_coach_backdoor.sql` und
  `20261205141136_the_fire_4x4_list_coach_guard.sql` (angewandt im
  Projekt `vos`): dedizierte RPCs `the_fire_4x4_list_blueprints()` und
  `the_fire_4x4_set_blueprint(recipient, days, enabled)`; nur Coach-Konten
  (`profiles.role = 'coach'`) oder `service_role`. `days = null` heißt nur
  Freigabe/Entzug. `anon`/`authenticated` erhalten weiterhin keine
  Tabellen-Schreibrechte; Klienten lesen weiter über die Blueprint-Policies.
- Lokale Anbindung: `coach_the_fire.py` (server.py-Routen
  `GET /api/the-fire/blueprints`, `POST /api/the-fire/blueprint`, nur Loopback)
  — für C-Suites und lokale Tools. Braucht `COACH_THE_FIRE_SERVICE_KEY`
  (Service-Key des Projekts `vos`) in der Coach-Umgebung
  (`~/.config/coach/backend.env`); danach coach-api neu starten.
- Praxis-UI: THE-FIRE-Panel in `workspace-ui` (practice.html) mit derselben
  RPC-Paarung über die Coach-Session; funktioniert auch im Cloud-Build.

## Migrationen (Projekt vos)

Jede Migration am Projekt vos wird mit exakt der Remote-Version als Datei in
`coach-dev/supabase/migrations` committet. Dateiname:
`<YYYYMMDDHHMMSS>_<name>.sql`, Version aus
`supabase_migrations.schema_migrations`. Keine lokale Datei ohne dieses
Remote-Gegenstück.

`apply_migration` und der SQL-Editor schreiben sofort und vergeben die
Version erst auf der Remote-DB. Die Datei dazu entsteht nicht von selbst;
ohne sie wird Supabase Preview auf `master` rot. Schemaänderung als Datei
im PR anfangen und Remote nur mit dieser Version nachziehen. Steht die
Fassung schon nur remote, die gespeicherten Statements committen und nicht
noch einmal anwenden. Dieselbe Regel: [AGENTS.md](../AGENTS.md).

## Klientenschmiede-CRM

Die CRM-Seite (`crm.html`, `src/crm/crm-main.js`, `src/lib/supabase/crm.js`)
liegt in master. Cloud-SOT für die CRM-UI ist Firebase Hosting `vos-coach`
(`https://vos-coach.web.app/crm.html`, Aliase `/coach/crm` und `/coach/heute`) —
nicht Laptop/coach-api; Auth Site URL und Redirect-Allow-List im
Supabase-Dashboard zeigen auf die CRM-URL, nicht auf `127.0.0.1`.
`getMyProfile()` filtert explizit auf die eigene User-ID, weil ein Coach per
RLS auch Profile aktiver Klienten lesen darf. Die Tabellen `crm_clients`,
`crm_anamnesis` und `crm_notes` (Migration 0003) sind nur für
`profiles.role = 'coach'` les- und schreibbar. Die Praxisansicht unter
`workspace-ui/` verwendet sie nicht; die Datensätze bleiben.
