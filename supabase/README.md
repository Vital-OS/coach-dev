# Supabase (Projekt `vos`)

Zentrales Backend der vitalos-Organisation: Auth + Postgres (RLS) fuer Klientendaten.
Loest perspektivisch Firebase Auth/Firestore ab; laeuft parallel bis zur Migration.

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

## Datenmodell (Migrationen 0001-0002)

- `public.profiles` — 1:1 zu `auth.users`, `role` in `user|coach`.
  Profil wird per Trigger bei Registrierung angelegt.
- `public.coach_clients` — Coach-Klient-Zuordnung mit Status
  `pending -> active -> ended`. Parteien nicht aenderbar (Trigger).
- Schema `private` — interne Hilfsfunktionen (`my_role`, `is_coach_of`),
  per PostgREST nicht erreichbar, nur serverseitig in Policies nutzbar.

RLS-Kurzfassung: Jeder liest/aendert nur das eigene Profil. Die Rolle kann per
API nicht geaendert werden (Update-Policy prueft gegen `private.my_role()`).
Ein Coach liest Profile ausschliesslich aktiver Klienten. Beziehungen legt nur
der Coach an; beide Seiten lesen ihre Beziehung; der Klient kann annehmen
(`pending -> active`) oder beenden.

## Verwendung

```js
import { signInWithEmail, verifyEmailCode, getCurrentUser } from "../../src/lib/supabase/client.js";
import { listMyClients } from "../../src/lib/supabase/profiles.js";

await signInWithEmail("klient@example.com");   // sendet 6-stelligen Code
await verifyEmailCode("klient@example.com", "123456");

if (getCurrentUser()) {
  const clients = await listMyClients();        // nur als Coach gefuellt
}
```

## Desk-Verknuepfung (Migration 0004)

`public.desk_workspace_links` verbindet jeden vos-Desk mit der C-Suite-Arbeitsflaeche
unter `workspaces/<rolle>`. Verknuepft sind COO, CMO, CSO, CPO, CTO und CFO.
CEO, CRO und Senior-CEO haben einen vos-Desk und noch keinen Ordner in `workspaces/`.
Die Tabelle speichert Pfade, keine Fuehrungsboard-Inhalte. `anon` hat keine Rechte.
Ein angemeldeter Coach liest die Zuordnung ueber `listDeskLinks()` in
`src/lib/supabase/deskLinks.js`.

## Bekannte Grenzen (v1)

- Kein automatischer Token-Refresh; nach Ablauf neu per OTP einloggen.
- OTP-Codes laufen ueber die Standard-Mailtemplates des Projekts
  (Supabase Dashboard -> Authentication -> Email Templates anpassen).
- `the_fire_enrollments` ist bewusst ohne Policies (service-only Tabelle,
  Zugriff nur mit Service Role).

## Naechste Schritte

1. Coach-Rolle fuer das Produktivkonto setzen (SQL: `update profiles set role = 'coach'`).
2. Auth-UI in der Coach-Shell verdrahten.
3. Shell-Daten (Tagebuch, Vitals) als naechste Migration modellieren. Die Nummer 0003 gehoert dem CRM auf `feature/supabase` (`0003_crm_clients_anamnesis_notes.sql`, produktiv seit 29.11.2026).
4. Firebase-Datenbestand migrieren, dann Firebase abloesen.
