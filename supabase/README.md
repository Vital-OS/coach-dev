# Supabase (Projekt `vos`)

Operatives Backend der Coach-Ebene in `coach-dev`: Konsole, Klientenschmiede
und C-Suite-Boards. Auth + Postgres (RLS).

**Abgrenzung:** Die Produkt-Apps (`vitalos`, 6Pack, Fitness usw.) bleiben
vorerst bei Firebase. Supabase ist hier ein Pilot fuer die operative Ebene und
kein Ersatz fuer das Firebase-Backend der Apps.

## Projekt

| Feld | Wert |
|---|---|
| Projektreferenz | `flujtgatnpqhfgxfdzxx` |
| API-URL | `https://flujtgatnpqhfgxfdzxx.supabase.co` |
| Region | `eu-west-1` |
| Postgres | 17 |

Der verwendete Key ist ein **Publishable Key** (`sb_publishable_...`). Er ist
oeffentlich sicher: Zugriff regeln ausschliesslich die RLS-Policies. Er darf
committet werden und steht in `src/lib/supabase/config.js`. Service-Role-Keys
gehoeren niemals ins Repo.

## Datenmodell (Migrationen 0001-0005)

Portal-Brücke (optional, fuer spaeteren Klienten-Login):

- `public.profiles` — 1:1 zu `auth.users`, `role` in `user|coach`.
  Profil wird per Trigger bei Registrierung angelegt.
- `public.coach_clients` — Coach-Klient-Zuordnung mit Status
  `pending -> active -> ended`. Parteien nicht aenderbar (Trigger).
- Schema `private` — interne Hilfsfunktionen (`my_role`, `is_coach_of`),
  per PostgREST nicht erreichbar, nur serverseitig in Policies nutzbar.

Klientenschmiede-CRM (Migration 0003, Klienten sind Akten ohne Login):

- `public.crm_clients` — Stammakte; `status` in
  `lead|active|paused|archived`; optional `fire_enrollment_id` auf
  `the_fire_enrollments`.
- `public.crm_anamnesis` — Gesundheitsdaten, 1:1 zur Akte und bewusst getrennt
  (Art. 9 DSGVO); frei erweiterbar ueber `data jsonb`.
- `public.crm_notes` — Verlauf; `kind` in `note|session|milestone|contract`.

RLS-Kurzfassung: Profile und Beziehungen wie in 0001/0002 (jeder liest/aendert
nur das Eigene, Rolle per API nicht aenderbar, Coach liest aktive Klienten).
Alle `crm_*`-Tabellen sind nur fuer die Rolle `coach` les- und schreibbar;
auswertende Notebooks und Boards ueber die Service Role umgehen RLS.

## Verwendung

```js
import { signInWithEmail, verifyEmailCode, getCurrentUser, db } from "../../src/lib/supabase/client.js";

await signInWithEmail("coach@example.com");   // sendet 6-stelligen Code
await verifyEmailCode("coach@example.com", "123456");

if (getCurrentUser()) {
  // liefert Zeilen nur, wenn profiles.role = 'coach'
  const clients = await db.select("crm_clients", "?select=*&status=eq.active");
}
```

Typen: `src/lib/supabase/database.types.d.ts` (`CrmClient`, `CrmAnamnesis`,
`CrmNote`, `Profile`, `CoachClient`).

## Arbeitsstand (Migration 0005)

`public.csuite_runs` haelt den schlanken Auftrag einer Arbeitsflaeche: Rolle,
Status, Titel, Revision, Entwurf, Zeit. Kein Prompt und kein Klientenkontext.
`public.workspace_issues` haelt den Linear-Snapshot. Die Rolle wird aus dem
Issue-Text gelesen (`COO`, `CMO`, `CSO`, `CPO`, `CTO`, `CFO`), nicht aus einem
Label. Beide Tabellen liest nur ein angemeldeter Coach. Schreiben tut die
Runtime mit `SUPABASE_SECRET_KEY` bzw. `LINEAR_API_KEY`.

Die sechs Dashboards zeigen diesen Stand auch dann, wenn der lokale
`/api/csuite`-Aufruf fehlschlaegt. Freigeben bleibt an die laufende Runtime
gebunden. CEO, CRO und Senior-CEO haben keine Zeile in diesen Tabellen.

## Desk-Verknuepfung (Migration 0004)

`public.desk_workspace_links` verbindet jeden vos-Desk mit der C-Suite-Arbeitsflaeche
unter `workspaces/<rolle>`. Verknuepft sind COO, CMO, CSO, CPO, CTO und CFO.
CEO, CRO und Senior-CEO haben einen vos-Desk und noch keinen Ordner in `workspaces/`.
Die Tabelle speichert Pfade, keine Fuehrungsboard-Inhalte. `anon` hat keine Rechte.
Ein angemeldeter Coach liest die Zuordnung ueber `listDeskLinks()` in
`src/lib/supabase/deskLinks.js`.

## GitHub-Anbindung

Die Integration im Projekt `vos` liest `supabase/` aus dem Branch `dev`
(Arbeitsverzeichnis `.`). `config.toml` setzt nur die lokale Kennung und
Postgres 17. Auth, API und Storage bleiben die Einstellungen des Projekts.

Die produktiv angewendeten Migrationen tragen Zeitstempel
(`20261128180640` und folgende). Die Dateien hier heissen `0001` bis `0005`.
Ein Preview-Branch baut das Schema aus diesen Dateien. „Deploy to production“
scheitert, solange die Versionsnamen in `schema_migrations` nicht zu den
Dateinamen passen. Die Tabellen sind bereits angelegt; diese Dateien nicht
erneut gegen die Produktion laufen lassen.

## Bekannte Grenzen (v1)

- Kein automatischer Token-Refresh; nach Ablauf neu per OTP einloggen.
- OTP-Codes laufen ueber die Standard-Mailtemplates des Projekts
  (Supabase Dashboard -> Authentication -> Email Templates anpassen).
- `the_fire_enrollments` ist bewusst ohne Policies (service-only Tabelle,
  Zugriff nur mit Service Role).
- Ohne Coach-Rolle liefern die `crm_*`-Tabellen ueber die API keine Zeilen.

## Naechste Schritte

1. Coach-Rolle fuer das Produktivkonto setzen (SQL: `update profiles set role = 'coach'`).
2. Klientenliste, Notizen und Anamnese: `crm.html` im Coach-Hub („Klientenakten“), Route `/coach/crm.html`. Nach der Session: `/coach/heute` legt einen Satzeintrag (`kind=session`) in dieselbe Akte. Ein Linear-Issue entsteht nur ueber den anschliessenden Link.
3. Lokalen Klientenbestand nur auf ausdrückliche Anweisung importieren. Die Ordner unter `~/.local/Klienten` bleiben sonst unangetastet.
4. `SUPABASE_SECRET_KEY` auf dem Coach-Rechner setzen, damit neue Auftraege in `csuite_runs` erscheinen. `LINEAR_API_KEY` haelt `workspace_issues` aktuell.
