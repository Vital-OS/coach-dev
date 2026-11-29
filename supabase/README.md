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

## Datenmodell (Migrationen 0001-0003)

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

## Bekannte Grenzen (v1)

- Kein automatischer Token-Refresh; nach Ablauf neu per OTP einloggen.
- OTP-Codes laufen ueber die Standard-Mailtemplates des Projekts
  (Supabase Dashboard -> Authentication -> Email Templates anpassen).
- `the_fire_enrollments` ist bewusst ohne Policies (service-only Tabelle,
  Zugriff nur mit Service Role).
- Ohne Coach-Rolle liefern die `crm_*`-Tabellen ueber die API keine Zeilen.

## Naechste Schritte

1. Coach-Rolle fuer das Produktivkonto setzen (SQL: `update profiles set role = 'coach'`).
2. Pilot-View in der Coach-Shell: Klientenliste + Detail auf `crm_clients`.
3. Lokalen Klientenbestand (Anamnese etc.) in die CRM-Tabellen importieren.
4. CFO-Board als erster C-Suite-Pilot auf Supabase-Daten.
