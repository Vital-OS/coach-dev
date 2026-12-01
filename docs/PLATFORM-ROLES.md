# Die Plattformen in deinem Coach-Workspace

Stand 2026-12-01. Das sind unsere Rollen fuer die Werkzeuge. Die Anbieter
koennen mehr; eine App muss nicht alle Dienste gleichzeitig verwenden.

## Die wichtigsten Begriffe

- **Quellcode:** Bauplan der App. Git speichert seine Versionen.
- **Build:** Der aus dem Bauplan erzeugte, auslieferbare Stand.
- **Hosting:** Liefert diesen Stand an den Browser.
- **Backend:** Anmeldung, Daten und fachliche Server-Funktionen.
- **Preview:** Ein Teststand, den du ueber einen Link ausprobieren kannst.
- **Stable-Prod:** Der bewusst veroeffentlichte Stand fuer die normale Nutzung.

| Dienst | Aufgabe | Konkreter Einsatz bei uns |
| --- | --- | --- |
| GitHub | Code-Versionen, Zusammenarbeit, automatische Tests/Builds | Vital-OS-Repos; Actions bauen und veroeffentlichen ausgewaehlte Apps. |
| Vercel | Web-Apps bauen, hosten und als Preview bereitstellen | Trainings-Testprojekte sind live: Fitness, 6Pack und Skills. Noch manuelle Artefakt-Deploys, keine Git-Automatik. |
| Firebase | App-Backend und Hosting | Bleibt Stable-Prod der vorhandenen Apps, mit bestehenden Auth-/Firestore-Vertraegen. |
| Supabase | Postgres-Datenbank plus Auth, Storage und Realtime | Coach enthaelt bereits die Anbindung fuer CRM und Arbeitsflaechen. Die Produkt-Apps behalten ihren Firebase-Vertrag. |
| PostHog | Nutzung verstehen, Fehler/Abbrueche untersuchen, Features gezielt freischalten | Als naechster kleiner Test: wenige definierte Testereignisse. Keine Anamnese-/Klientenfelder in Analytics uebertragen. |
| Cloudflare | Domains/DNS, Auslieferung und Schutz; weitere Server-Funktionen | Spaeter gezielt fuer Domain-/Routing-Aufgaben pruefen. |
| Webflow | Websites visuell gestalten und redaktionelle Inhalte verwalten | Moeglicher eigener Test fuer Trainerwebsite, Angebotsseiten oder Blog. |

## Unser Ablauf

```text
Coach-Workspace
  GitHub / eine gepflegte Quelle je Komponente
    -> Tests und Builds
       -> Vercel: Dev/Preview
       -> Firebase: freigegebene Stable-Prod
```

Fitness, 6Pack und Core Skills liegen inzwischen gemeinsam in
`fitness-dev/training/6pack` beziehungsweise im Fitness-Root. Sie werden
weiterhin einzeln veroeffentlicht. Coach ist der fachliche Workspace fuer
diese Apps und fuer die gemeinsamen Backends/Arbeitswerkzeuge; die Zahl der
Deploy-Ziele bestimmt nicht die Zahl der Git-Repos. `coach workspace` zeigt
die aktuellen Pfade und Branches. Nur Coach arbeitet auf `dev`; Apps auf `master`.

**Hosting und Daten sind getrennte Entscheidungen.** Ein Vercel-Preview, das
dieselbe Firebase-Konfiguration benutzt, spricht weiterhin dieselben Daten
an. Vor Schreibtests bekommt die Preview eine bewusst gewaehlte Testumgebung.
Firebase empfiehlt dafuer getrennte Projekte je Umgebung.

## Wie wir die Dienste nacheinander ausprobieren

1. Repo-Zusammenfuehrung und bestehende Releases abschliessen.
2. Eine Trainings-App als Vercel-Preview mit Testdaten aufsetzen; Login,
   Routing, Offline-Neustart und den Rueckweg zu Stable pruefen.
3. Dieselbe Vorlage auf die anderen Apps anwenden.
4. Supabase anhand des vorhandenen Coach-Piloten erklaeren und ausprobieren:
   eine kleine Beispieltabelle, Zugriffsregeln, dann Abfrage aus einer Testseite.
   Keine vorhandenen Produktdaten automatisch umziehen.
5. Drei klar benannte PostHog-Testereignisse pruefen; Cloudflare/Webflow danach
   an einem eigenen, kleinen Anwendungsfall erkunden.

Vercel kann auch Production und Firebase auch Previews. Die obige Aufteilung
ist unsere gewaehlte Arbeitsweise, keine technische Grenze der Anbieter.

## Offizielle Einstiege

- [GitHub Actions](https://docs.github.com/en/actions/get-started/understand-github-actions)
- [Vercel Deployments](https://vercel.com/docs/deployments)
- [Firebase-Umgebungen](https://firebase.google.com/docs/projects/dev-workflows/overview-environments)
- [Supabase Grundlagen](https://supabase.com/docs/guides/getting-started/the-supabase-way-to-build)
- [PostHog Sessions](https://posthog.com/docs/data/sessions)
- [Cloudflare Grundlagen](https://developers.cloudflare.com/fundamentals/)
- [Webflow CMS](https://webflow.com/feature/cms)

## Vercel-Teststände (2026-12-01)

| App | Testlink |
| --- | --- |
| VitalOS Shell | https://vos-shell-preview.vercel.app |
| Fitness | https://vos-fitness-preview.vercel.app |
| 6Pack | https://vos-sixpack-preview.vercel.app |
| Core Skills | https://vos-skills-preview.vercel.app |
| Video Control | https://vos-videos-preview.vercel.app |
| Fuel | https://vos-fuel-preview.vercel.app |
| Relax | https://vos-relax-preview.vercel.app |
| Coach | https://vos-coach-preview.vercel.app |
| Plan | https://vos-plan-preview.vercel.app |
| Journal | https://vos-journal-preview.vercel.app |
| Learn | https://vos-learn-preview.vercel.app |

Alle elf Deployments sind READY. Die festen Testdomains sind in Firebase Auth
freigegeben. Deployment Protection ist aktiv: Zugriff erfolgt mit Vercel-Anmeldung.
Journal enthält die eigenständigen Einstiege unter `/mini/door/`, `/mini/voice/`,
`/mini/game/`, `/mini/tent/`, `/mini/habits/` und die vier Game-Maps.
Die Journal-Familie bleibt technisch eigenständig; kein AlphaOS-Repo wurde verändert.

Die ersten Deploys nennt Vercel Production, weil es neue Testprojekte sind.
Firebase bleibt Stable-Prod. Weitere Deploys ohne `--prod` werden Vercel-Previews.
Die statischen Builds wurden manuell veröffentlicht; automatische Git-Builds
sind noch nicht eingerichtet. Ein Hosting-Deploy zieht lokale Python-/Node-APIs
nicht in die Cloud um. Lokale API-Funktionen brauchen weiter den Coach-Server.

Die vorhandene Firebase-Datenanbindung ist erhalten. Die Testdomains sind keine
separate Testdatenbank. Keine Datenmigration oder angemeldeten Schreibtests.
Supabase bleibt der vorhandene Coach-Pilot; keine Produktdaten wurden umgezogen.
Echte Anmeldung, iPhone-Offlineneustart und Cloud-Ersetzung nach Schnitt sind
noch praktisch abzunehmen. HTTP-Abruf und erfolgreicher Build ersetzen das nicht.

Die CLI veröffentlichte fertige Output-Ordner mit `vercel deploy <dist>
--project <vos-APP-preview> --scope vitalos1 --yes`. Die Exporte verwenden statisches
Hosting mit SPA-Fallback; Journal prüft zuerst Dateien und danach die einzelnen
Mini-App-Fallbacks. Vor dem nächsten Deploy neu bauen und Konfiguration hinzufügen.
