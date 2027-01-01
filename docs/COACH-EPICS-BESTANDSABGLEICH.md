# Coach-Epics: Bestandsabgleich mit Issues, Specs und vorhandenem Code

Stand: 2026-12-29. Reine Spezifikation und Zuordnung nach PR-Draft-Regel #188 — kein Feature-Code, keine Schließung bestehender Issues und kein Auftrag zur Doppelimplementierung.

## 1. Zweck und verbindliche Grenzen

Die fünf neuen Epics #297–#301 beschreiben fachlich gewünschte Arbeitsbereiche. Sie wurden ursprünglich ohne Rücksicht auf die vorhandene Basis geschrieben. Dieser Abgleich verbindet sie jetzt mit den vorhandenen Issues, Spezifikationen und Codeflächen, damit ihre Umsetzung nicht als neue Parallelwelt beginnt.

Verbindliche Rahmenbedingungen aus dem aktuellen Repo:

- Trunk ist `master`; PRs gehen gegen `master`.
- `src/app/` ist das Firebase Coach-Portal. `workspace-ui/` enthält unter anderem Praxis und lokale Arbeitsflächen. Diese Oberflächen dürfen nicht unbemerkt zu einer einzigen Fläche erklärt werden.
- `modules/plan` bleibt Plan-Editor- und Planversions-Owner. Coach stellt Auswahl, Navigation und Einbindung bereit.
- Praxis-/Klientenidentität und Status werden nach aktuellen Dokumenten nicht durch eine neue Registry gelöst. `docs/KLIENTENKREISLAUF.md` hält für den Klientenstatus `client.json` als führend und andere Stellen als offen oder abweichend fest.
- Neue `crm_*`-Tabellen sind im Kontext der Praxis kein zulässiger Default: #90 und #187 schließen neue CRM-Parallelpfade aus. #49 ist deshalb kein direkt übernehmbares Datenmodell.
- Nichts geht automatisch an Klienten raus. Entwürfe und Freigaben bleiben getrennt von Außenwirkung.
- Hevy Coach (#186/#198) ist nur Feature-Referenz. Die neue fachliche Arbeitsweise aus #297–#301 muss nicht in einen OSS- oder Multi-Coach-Produktumfang umgewandelt werden.

## 2. Wichtigster Befund vorab: teils vorhanden, teils nur ähnlich

| Neue Epics | Vorhandene Anhaltspunkte | Echte neue bzw. offene Zusatzinhalte |
| --- | --- | --- |
| #297 Heute-Dashboard | `DashboardPanel.jsx`, `dashboardFeed.js` und Route `#/dashboard` existieren; #202 ist geschlossen und Spec-PR #211 ist gemergt | Heutige Termine/Sessions mit Session-Fokus, fällige Follow-ups, Paketenden, priorisierte „drei nächste Dinge“, Schnellaktionen für Session und Follow-up |
| #298 Klientenbereich | `ClientOverview.jsx` existiert als Default-Detail; Profil, aktives Programm, Fortschritt und Schnellaktionen sind vorhanden; zusätzlich Praxis in `workspace-ui` | Angebot/Paket, nachvollziehbare Einheiten, Coaching-Zusammenfassung, Zielversionen, Anamnese/Fokus und Vereinbarungen — sowie Klärung, ob das in PWA, Praxis oder über Verlinkung läuft |
| #299 Session-Dokumentation | Plan-, Trainings- und Kommunikationsflächen sind vorhanden; #39 und #193 liefern nahe Anforderungen | Keine in den geprüften Dateien bereits vorhandene siebenteilige Coaching-Dokumentation mit Kurznotiz/Entwurf, qualitativen Beobachtungsfeldern, Folge-Anknüpfung und quellengebundenem Briefing |
| #300 Fortschritt | `ClientProgress.jsx` ist implementiert; PR #222 zu #204 ist gemergt | Keine weitere Heatmap/Adhärenz nötig. Neu sind chronologische qualitativ-quantitative Zeitachse, Meilensteine, Vorher-nachher-Notizen, optionale Medien, Review und quellengebundene Freigabe |
| #301 Vertrieb/Klientenkreislauf | `InquiriesPanel`, Firestore `inquiries`, Buchungs- und Anfrage-Epics #178/#229, Teil #231 für Freischaltung; #196 für Einheiten/Abrechnung | Kommerzielle Lead-/Angebotspipeline, Angebotshistorie, manuelle Zahlungserfassung und eindeutige Übergaben über den gesamten Betreuungszyklus — nach Entscheidung der führenden CRM-/Statusquellen |

## 3. Epic #297 — Heute-Dashboard

### Direkt verknüpfte Bestandsarbeit

- **#202 (geschlossen)** und **Spec `docs/COACH-DASHBOARD-SPEC.md`**: Vorgänger der vorhandenen Dashboard-Landing und `ClientOverview`. Kein erneutes Implementieren von Route, Feed oder Default-Übersicht.
- **`DashboardPanel.jsx` / `dashboardFeed.js`**: Aktueller Feed zeigt Nachrichten, Anfragen, Buchungen und Inaktivität. Das ist ein Aktivitätsfeed, noch kein Tagesarbeitsplan mit Sessions und Follow-ups.
- **#192**: speicherbarer nächster Betreuungsschritt mit Konflikt- und Berechtigungsregeln. Liefert die fachliche Grundlage dafür, warum ein Klient auf „Heute“ erscheint.
- **#193**: Check-in-Fälligkeit getrennt von Trainingsaktivität; unbekannte Daten als unbekannt. Direkt relevant für die Qualität von Handlungsgründen.
- **#43 und #40**: offene Arbeitsweg- und Statusfragen. Aktuell dokumentiert `docs/KLIENTENKREISLAUF.md` bereits Zuordnungen, aber nicht die praktische Oberflächen-Abnahme.

### Nur als Abhängigkeit verlinken

- #178/#181: Anfrage- und Benachrichtigungsdaten können Ereignisse liefern; sie gehören nicht in die Planung neuer eigener Session-Termine hinein.
- #111: Agenten-Runde ist eine zusätzliche Automatisierungsform und kein Bestandteil der einfachen regelbasierten „drei nächsten Dinge“.

### Empfohlene Behandlung

#297 nicht als zweites Dashboard neben `DashboardPanel` umsetzen. Nach Bestandsabnahme entweder um einen „Heute“-Arbeitsbereich in der vorhandenen Dashboard-Fläche ergänzen oder klar als andere Arbeitsfläche bezeichnen. Vor Umsetzung muss feststehen, welche Termin- und Follow-up-Quellen führend sind.

## 4. Epic #298 — Klientenbereich

### Direkt verknüpfte Bestandsarbeit

- **`ClientOverview.jsx`** zeigt bereits Profil, aktives Programm, `ClientProgress` und Schnellaktionen. #298 sollte deshalb bestehende Karten ergänzen statt eine zweite Klientenübersicht anzulegen.
- **#90, Epic #187, #190, #191, #192**: fachlich der stärkste offene Cluster für Zusammenfassung, Datenvertrag, Dokumentwiederverwendung, nächsten Schritt und Konfliktfestigkeit. Kanonischer Bezug ist #90 beziehungsweise das VIT-42-Umfeld.
- **#194**: Foundation-Abgleich über Praxis, Hub, `ClientsPanel` und lokale Planung; hilft bei der Frage, welche Fläche für welchen Arbeitsweg zuständig ist.
- **#22 und #23**: bereits in #298 aufgenommen; bleiben für praktische Anamnese-/Plan-Abnahme relevant.
- **#196**: Gebuchte, verbrauchte und verbleibende Einheiten, Korrekturen und Stornos. Fachlich der passendste Bezug für Paket- und Einheitenlogik. Termin- und Abrechnungsstatus müssen getrennt bleiben.
- **#197**: Programmfreigabe und Klientenrückfluss; passt zu der Anforderung, dass Planzuordnung und tatsächliche Durchführung getrennt sind.

### Nur als Abhängigkeit oder Referenz verlinken

- **#168**: Plan-Zustellung an Klienten ist ein anderes Übergabeglied und kein Ersatz für die Anzeige der zugeordneten Version in der Klientenakte.
- **#126**: KI-Smart-Vorschlag ist optional und bewusst getrennt. Seine Quellenbindung und Entwurfsgrenzen sind wertvoll, aber er gehört nicht in die Basis-Klientenakte.
- **#49**: Inhaltlich wegen Sessions, Einheiten und Verträgen ähnlich, technisch aber im Konflikt mit „keine neuen `crm_*`-Parallelpfade“. Nur mit diesem Hinweis verlinken, nicht als Schema-Vorgabe übernehmen.
- **#186/#198**: Benchmark-Kontext; kein Zwang, ein Open-Source- oder Multi-Coach-Produkt zu bauen.

### Offene Produktentscheidung

Die Praxis unter `workspace-ui` und das Firebase Coach-Portal unter `src/app` sind zwei reale, unterschiedliche Flächen. #298 verlangt einen zusammenhängenden Arbeitsweg, darf aber nicht ohne Entscheidung eines dieser Flächen für alle Daten zur einzigen Wahrheit erklären. Erst Identität (`slug`, optionale Firebase-UID), Datenquellen und Konfliktmodell klären (#90/#191/#194), dann die UI-Zuordnung festlegen.

## 5. Epic #299 — Session-Dokumentation

### Fachliche Nachbarn

- **#39**: bereits in #299 aufgenommen. Liefert Briefing, Auswertung, Arbeitsblatt, Follow-up-Entwurf und Freigabe. Die hier beschriebene siebenteilige Session-Dokumentation ist die inhaltliche Struktur, in die diese Fähigkeiten eingebettet werden können.
- **#193**: Check-in im Betreuungsweg. Relevant für „Wie kam der Klient an?“ und die Trennung von Check-in-Fälligkeit und Trainingsaktivität.
- **#193/#206/#110**: Kommunikation ist ein separates Medium. Session-Notizen und veröffentlichte Nachrichten dürfen nicht automatisch ineinander übergehen. Eine veröffentlichte Hausaufgabe ist eine bewusste Freigabe, kein Nebeneffekt des Speicherns.
- **#196/#49**: Verknüpfung von Session und Einheitenkonto ist fachlich relevant. Die technische Abbildung muss nach der Paket-/Vertragsentscheidung erfolgen, nicht über neue freie `crm_*`-Parallelstrukturen.
- **#197**: Nach der Session gehören Rückmeldung und zugeordnete Planversion zusammen; nachträgliches Feedback ist klienten- und planbezogen zu speichern.

### Eigenständiger Restumfang

Die sieben Abschnitte, der Status „Entwurf“, die Kurznotiz, die qualitativen Beobachtungsfelder und die idempotente Einheitenverbuchung sind kein bloßer Umbau des Aktivitätsfeeds. Sie sind ein eigener fachlicher Arbeitsschritt. Vor Implementierung ist zu entscheiden, wo diese Dokumentation als dauerhaftes Ergebnis liegt und wie sie mit `praxis`, lokalen Klientenworkspaces, Supabase-Dokumenten und der Coach-PWA zusammenhängt.

## 6. Epic #300 — Fortschritt

### Bereits implementierter Teil

- **Issue #204** ist noch offen, **PR #222 ist jedoch gemergt**.
- `ClientProgress.jsx` und `progressTracking.js` sind vorhanden. Die aktuelle Ansicht enthält 12-Wochen-Heatmap, Vier-Wochen-Adhärenz, Streak, Plan/Ist und Körperdaten.
- #300 darf diese quantitative Basis nicht noch einmal als neue Statistikfläche bauen. Der erste Schritt ist ein Abgleich mit dem implementierten Stand; anschließend kann geprüft werden, ob #204 selbst nur noch durch Abnahme oder präzisierende Restkriterien offen ist. Dieser PR schließt #204 nicht.

### Passende Ergänzungs- und Abhängigkeitslinks

- **#195**: quellengebundene Fortschrittserklärung, Zeitraum, Datenlücken und Planbezug. Stärkste fachliche Ergänzung für den qualitativen Teil von #300. COROS bleibt davon unberührt und wird nicht mitgezogen.
- **#193**: Check-ins und unbekannte Daten als unbekannt; nützlich für Selbsteinschätzungen und Fehlwerte.
- **#100**: THE FIRE-spezifische Plan/Ist- und Feedbacklogik. Als Beispiel eines Sonderfalls verlinken, nicht als generelles Modell für alle Klienten übernehmen.
- **#39**: bereits in #300 aufgenommen; entspricht der quellengebundenen Verlaufsauswertung mit Freigabe.
- **#205**: klientenseitige Darstellung ist eine separate Klienten-App-Frage und nicht Voraussetzung für die coachseitige Zeitachse.

### Empfohlener Bündelungsumfang

Die erste echte Implementierungs-Spezifikation nach diesem Abgleich kann sehr klar auf **#300 minus bereits implementiertem #204** begrenzt werden: chronologische Einträge und Quellen, qualitative Beobachtungen, Meilensteine, Vorher-nachher-Notizen, Review und Freigabe. Quantitative Karten werden aus `ClientProgress` verlinkt oder eingebettet, nicht neu berechnet.

## 7. Epic #301 — Vertrieb, Leads und Klientenkreislauf

Hier liegen mehrere ähnlich klingende, aber fachlich unterschiedliche Ketten vor.

### A. Öffentliche Anfrage, Buchung und technische Zugangsfreischaltung

- **#178**: Epics-Dach für Anfragen und Terminbuchung. Enthält `InquiriesPanel` und die Anbindung an Firestore `inquiries`.
- **#179, #180, #181, #182, #183, #184, #185**: Eingangskanäle, Rules, Benachrichtigung, Buchungsseite, Statusflow und Slotpflege beziehungsweise Signup-Anfragen.
- **#207**: Grow/Onboarding mit Kontaktformular, Invite-Link und Erstgesprächsbuchung. Ähnelt dem öffentlichen Einstieg, nicht der kommerziellen Angebotspipeline.
- **#229**: durchgängige technische Klientenreise von Anfrage über Buchung und Freischaltung bis Plan, Client-App, Fortschritt und Chat.
- **#230**: Anbindung von kalenda an den Anfragen-/Buchungsweg; als externes Bindeglied verlinken, nicht in Coach neu bauen.
- **#231**: Aktion „Anfrage → Klient“ inklusive `clientStatus`, Rolle und Ablehnungsgrund. Fachlich nahe am Übergang in #301, aber technisch eine Zugangsfreischaltung eines Accounts — nicht automatisch ein geschlossenes Verkaufsangebot.
- **#232**: End-to-End-Smoke-Test dieser technischen Kette. Passt als spätere Integrationsabnahme, nicht als Ersatz für fachliche CRM-Anforderungen.

### B. Kommerzielle Pipeline aus #301

- **#196** ist der wichtigste fachliche Nachbar für gebuchte/verbrauchte Einheiten, Termine, Abrechnungsstatus und Korrekturen. #301 und #196 sollten für Paket-/Einheitenlogik zusammen spezifiziert werden.
- **#49** betrifft ebenfalls Verträge und Einheiten, scheitert aber aktuell an der Tabellenrichtung und am fehlenden `crm_clients`-Pilot. Nur als abzugleichenden Altbefund verlinken.
- Für klassische Lead-, Opportunity- und Follow-up-Arbeit existiert im Umfeld bereits EspoCRM. `AGENTS.md` und `docs/CRM-DOCKER.md` beschreiben die self-hosted Instanz als kanonische CRM-Komponente im jeweiligen B2B-Stack. Gleichzeitig beschreibt `docs/KLIENTENKREISLAUF.md` eine andere, lokale Klientenstatuswelt mit `client.json` als führend. Beides darf nicht ungeprüft in eine dritte CRM-Datenbank zusammenlaufen.

### Empfohlene Behandlung

#301 nicht als sechste parallele CRM-Registry implementieren. Vor dem Code ist eine kleine Entscheidungsmatrix nötig:

| Fachliche Information | Mögliche vorhandene Quelle | Was zu entscheiden ist |
| --- | --- | --- |
| Öffentliche Anfrage/Buchung | Firestore `inquiries` / #178 / #229 | Übergang in kommerzielle Pipeline und Personenidentität |
| Kommerzieller Lead/Deal/Follow-up | vorhandene CRM-Werkzeuge, insbesondere EspoCRM im zutreffenden Stack | Ist EspoCRM führend oder nur ein externer Kanal? |
| Klientenstatus und lokale Betreuung | `client.json`, `clients.db` als Spiegel, weitere Stellen laut `KLIENTENKREISLAUF.md` | Welche Felder spiegeln welchen Status und wann? |
| Angebot, Paket, Einheiten und Abrechnung | #196; bisher kein unbestrittener fertiger Pfad | Gemeinsames fachliches Modell ohne doppelte Zähler |
| App-Zugang und Freischaltung | #185/#231, Supabase und Firebase Identitäten | Trennung zwischen Verkaufsabschluss und technischem Zugang |

Erst danach ist sinnvoll, ob #301 ein schlanker Lese-/Arbeits-Overlay in Coach wird oder welche Teile in einem bereits vorhandenen CRM bleiben.

## 8. Übergreifende Epic-Zuordnung (nur Verlinkung, keine neuen Parent-Beziehungen)

Bestehende Issues haben teilweise bereits Parents. Deshalb werden hier keine künstlichen Parent-Änderungen vorgenommen. Die Links sind als fachliche Landkarte zu verstehen.

| Cluster | Führender neuer Epic | Bestehende Issues/PRs |
| --- | --- | --- |
| Tagesarbeitsweise | #297 | #202 (geschlossen), #211 (gemergter Spec-PR), #192, #193, #40, #43 |
| Klientenakte und Praxis | #298 | #90, #187, #190, #191, #192, #194, #22, #23, #196, #197; Datenkonfliktbezug #49 |
| Plan-Grundlagen | #298 | #23, #197, #168; `docs/COACH-PLAN-WORKFLOW.md` |
| Session-Arbeitsweg | #299 | #39, #193, #196, #197; Kommunikationsbezug #110/#206 |
| Quantitatives Fortschritt-Tracking | #300 | #204 (Issue offen, PR #222 gemergt), `ClientProgress.jsx`, `FORTSCHRITT-TRACKING-SPEC.md` |
| Qualitativer Fortschritt und Review | #300 | #195, #193, #39; Sonderfall #100 |
| Anfrage/Buchung | #301 | #178, #179, #180, #181, #182, #183, #184, #185, #207 |
| Technische Klientenreise | #301 | #229, #230, #231, #232 |
| Angebot/Paket/Einheiten | #301 | #196; Konfliktbezug #49 |
| Gesamtbetreuungsweg | #298/#299/#300/#301 | #38, #40, #43, #90, #194 |

## 9. Sinnvolle zukünftige PR-Schnitte nach Owner-Review

Diese Bündel sind Vorschläge für spätere Code-PRs. Dieser Dokumentations-PR erstellt sie nicht.

### Schnitt 1 — Status- und Übergabefundament

**Issues:** #40, #43, #90, #191, #192, #194 (unter Beachtung der jeweils vorhandenen Doku und bereits erledigten Teile).

**Inhalt:** führende Quelle je Statusfeld, Identitätsmapping `slug` ↔ Firebase-UID, Konfliktverhalten und dauerhafte Ablage des nächsten Schritts. Keine neue UI-Landschaft. Voraussetzung für eine belastbare Tagesliste und einen wiederholbaren Klientenkreislauf.

### Schnitt 2 — „Heute“ in der bestehenden Dashboard-Fläche

**Epics/Issues:** #297; danach angepasste Anforderungen aus #192 und #193.

**Inhalt:** Aufbau auf `DashboardPanel` und `dashboardFeed.js`; ergänzt nur die bestätigten Termin-, Follow-up- und Priorisierungsquellen. Schnellaktionen führen zu den bestehenden Erfassungswegen. Kein zweiter Default-Tab und kein zweiter Feed.

### Schnitt 3 — Qualitative Zeitachse und Review oberhalb von `ClientProgress`

**Epics/Issues:** #300 im verbleibenden Umfang; #195, #39 und Check-in-Bezug #193.

**Inhalt:** keine Wiederholung von Heatmap, Streak oder Adhärenz. Neue Zeitachsenkomponente, die vorhandene quantitative Sektionen verlinkt oder einbindet und qualitative Einträge sowie Review-Freigaben bündelt. Zuerst Datenquelle und dauerhafte Ablage gemäß Schnitt 1.

### Schnitt 4 — Siebenteilige Session-Dokumentation

**Epics/Issues:** #299, #39 im Dokumentationsbezug, #196 nur für bestätigte Einheitenregeln.

**Inhalt:** Entwurfsfähige Session-Dokumentation mit Kurznotiz, Beobachtungsfeldern, Folge-Anknüpfung und optionaler quellengebundener Zusammenfassung. Die Übergabe an die Planoberfläche verwendet `modules/plan` nur konsumierend. Kein automatischer Versand und keine doppelte Einheitenbuchung.

### Schnitt 5 — Vertriebs- und Kreislaufansicht erst nach Quellenentscheidung

**Epics/Issues:** #301 mit #196 und der Übergabestelle zu #231; #178/#229 nur als bestehende technische Kette.

**Inhalt:** Erst nach der Matrix aus Abschnitt 7. Der Code-PR verbindet vorhandene Quellen und übergibt sauber zwischen Verkauf, technischer Freischaltung und Betreuung, statt eine neue Lead-, Angebots- oder Klientendatenbank anzulegen.

## 10. Prüfmaßstab für jeden späteren Implementierungs-PR

- Bestehende Fläche und Komponente sind im PR benannt; er erklärt nicht eine neue Parallelfläche zur einzigen Wahrheit.
- Neue Anforderungen werden von bereits implementiertem Verhalten abgegrenzt.
- Datenquelle, Identität und Fehlerzustand stehen im PR-Body; fehlende Quelle wird nicht als `0` dargestellt.
- Planänderungen erfolgen in plan-dev, Coach nutzt nur den gepinnten Stand.
- Kein automatischer Versand und keine Veröffentlichung aus einem internen Entwurf heraus.
- Strukturelle View-Änderungen aktualisieren im selben Zug die jeweils vorgeschriebenen `ARCHITECTURE.md`-/`AUDIT.md`-Dateien.
- Keine Live-Abnahme mit realen Klienten oder realen Testnachrichten ohne ausdrückliche Freigabe.
