# CoachDeck und Athletenportal

Stand der Prüfung am 23.12.2026

| Quelle | Geprüfte Version | Verantwortung |
| --- | --- | --- |
| [CoachDeck](https://gitlab.com/nimmsel23/coachdeck-proto/-/tree/d038e8b12aba720f2edc5f00ce900bae2dbb2cb0) | d038e8b1 | lib/portalTasks.ts, lib/portal-access.mjs, PortalLogin und PortalTasks |
| [Athletenportal](https://github.com/Vital-OS/athletenportal/tree/b7ed980996c8ac0c68b049de0dcead71072b067c) | b7ed9809 | athleteData.js und Erledigt-Aktion in athlete.js |
| coach-dev | a6b692ed | Coach-Nachrichten, Regelbaustein, Schnittstellentests |
| [VOS](https://github.com/nimmsel23/vos/pull/462) | PR 462 | Identitätsprüfung für Portalzugriffe |

Die Oberflächen tauschen Aufgaben über Firestore im Projekt `fitness-aos` aus. Der Hosting-Ort und das UI-Framework sind für diesen Austausch unerheblich. Die lokale Aufgabenliste unter `/api/tasks` in CoachDeck ist separat. Eine Portalaufgabe wird über **Aufgaben → Portalaufgaben je Klient** angelegt.

## Identität und Freigabe

1. CoachDeck liest mit der Supabase-Sitzung die Rolle aus `profiles` und die Zuordnung `client_workspaces.slug → firebase_uid`. Die UID bezeichnet den Empfänger. Sie darf weder aus dem Namen noch aus einer E-Mail abgeleitet werden.
2. Der Coach meldet sich zusätzlich bei Firebase in `fitness-aos` an. Die Bridge prüft vor jeder Aktion Projekt, Aussteller, Absender, laufende Sitzung, Coach-Rolle und aktuelle Zuordnung. Ein Token aus `vitalos-prod` ist dafür ungeeignet. Der Sitzungswechsel verwirft den Zugang.
3. Das Portal verwendet seine eigene Firebase-UID. Firestore prüft die Berechtigungen. Die Workspace-Zuordnung ist eine zusätzliche Prüfung im Client. Die globale Coach-Rolle in Firestore erzwingt keine paarweise Zuordnung von Coach und Athlet. Regelquelle für das Deployment ist VitalOS, in Coach liegt `firestore.rules.part`.

## Nachrichtenformat

Pfad für beide Richtungen im Standard-Datenbankprojekt von Firebase

`coachConversations/{athleteUid}/messages/{messageId}`

| Feld | Aufgabe | Bestätigung |
| --- | --- | --- |
| Dokument-ID | stabile Aufgaben-ID, in CoachDeck UUID | `done_{Aufgaben-ID}` |
| body | `Aufgabe · 10 Minuten gehen` | `Erledigt · {Aufgaben-ID} · 10 Minuten gehen` |
| senderRole | coach | client |
| senderUid | authentifizierter Coach | authentifizierter Athlet |
| createdAt | Serverzeit | Serverzeit |
| plan | null oder veröffentlichter Bezug mit id, name, version | Bezug der Aufgabe oder null |

Genau diese fünf Felder sind zulässig. Der Trenner enthält zwei Leerzeichen und den Mittelpunkt U+00B7. CoachDeck begrenzt den Aufgabentext auf 3.600 Zeichen und erstellt das Dokument mit `exists: false`. Nach unklarem Versand zuerst die Liste neu laden. Eine Wiederholung mit gleicher ID darf kein zweites Dokument erzeugen. Das Portal zeigt die Aufgabe bis zur bestätigten Antwort. Der Status ergibt sich aus dem Gespräch, es gibt kein gemeinsames veränderliches done-Feld.

CoachDeck nutzt REST `:commit` und `:runQuery` mit Präfixfiltern und aktualisiert geöffnete Aufgaben im sichtbaren Tab jede Minute. Im Portal werden nur die letzten 100 Nachrichten ausgewertet. Ältere offene Aufgaben können deshalb dort fehlen. Eine manuelle Client-Nachricht mit dem Erledigt-Präfix und passender Aufgaben-ID kann die Aufgabe im Portal ausblenden. CoachDeck verlangt zusätzlich die kanonische Dokument-ID. Immer die Erledigt-Aktion verwenden.

## Prüfung und Grenzen

Im Root von coach-dev mit Node 24 ausführen. Für die gemeinsame Prüfung beide vertrauenswürdigen Quellstände lokal bereitstellen. Keine Anmeldedaten oder laufenden Server erforderlich.

~~~sh
node --test tests/portal-contract.test.mjs
COACHDECK_DIR=../coachdeck-proto ATHLETENPORTAL_DIR=../athletenportal node --test tests/portal-contract.test.mjs
~~~

Der erste Aufruf läuft in der Coach-CI und prüft den Coach-Sender sowie die Struktur des Regelbausteins. Zwei externe Tests werden ohne Checkouts übersprungen. Der zweite Aufruf prüft zusätzlich Bridge und vollständigen Aufgabenrundlauf. Nur eine gesetzte Verzeichnisvariable ist ein Fehler. Der Test lädt die tatsächlichen Adapter und isoliert den Aktionsblock aus athlete.js. Beim Verschieben dieser Funktionen die Testpfade aktualisieren. Netzwerk und Firebase SDK sind simuliert. Die Prüfung des Regeltexts ersetzt keinen Emulatorlauf.

Vor Freigabe mit freigegebenen Testkonten prüfen, ob der richtige Athlet die Aufgabe sieht, ein fremdes Konto abgewiesen wird, eine Bestätigung in CoachDeck erscheint und ein Kontowechsel die Anzeige leert. Keine Testnachrichten an reale Klienten senden.
