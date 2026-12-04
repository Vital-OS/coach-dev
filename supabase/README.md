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
