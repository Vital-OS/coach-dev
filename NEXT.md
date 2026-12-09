# Aktuell: Coach-Workspace trennen

- [ ] Fiber-Tendenz P2: Branch `vibe/fiber-backend` (fiber_g in nutrients.yaml micro_keys + Gemini-PROMPT-Regel 8 mit Reissorten) wartet auf Parent-Push/PR gegen master — gehört zusammen mit fuel-dev `vibe/fiber-tendency` (App-Pfad) und dem Backend-Monorepo `vibe/fiber-tendency` (dach.mjs fiber_g, D-A-CH 30 g/Tag). Handoff: /tmp/fiber-tendency-handoff.md.

- [ ] fuel pots/kitchen CLI: `add` unterstützt noch keine Mikros/Components am Topf (nur Makros); lokaler JSON-Mirror (`~/.aos/fuel/users/<uid>/`) synct `fuel_pots`/`fuel_pantry` noch nicht (nur nutrition/supplements/journal/catalog) — bei Bedarf `firestore.py` erweitern.
- [x] Biome/ESLint für App und Workspace sowie Ruff für Python eingerichtet; Prüfungen und CI ergänzt.

- [x] App, Workspace und Cloud-Praxis getrennt gebaut; lokale Routen und Planeditor im Browser geprüft.
- [x] Supabase-Rechte und Konfliktschutz geprüft.
- [x] Nach `systemctl --user restart coach-api` den Seitenchat aus der Zentrale prüfen. PNA-CORS + Vibe live (2026-12-08).
- [ ] Mit echtem Coach-Login Notiz speichern, neu laden und in zweitem Tab Konflikt prüfen.
- [ ] THE FIRE 4x4 (Issue Vitaltrainer#31): `COACH_THE_FIRE_SERVICE_KEY` in `~/.config/coach/backend.env` eintragen, coach-api neu starten, dann `/api/the-fire/blueprints` und ein Panel-Login in der Praxis mit echtem Coach-Konto abnehmen.
- [ ] Vercel-Preview mit produktivem Auth-Redirect abnehmen.
- [ ] CRM auf diesem Branch (`crm.html`, `/coach/crm`): Auth Site URL und Allow-List im Supabase-Dashboard, OTP-Login, RLS mit Zweitkonto.

<details><summary>Bisherige offene Punkte</summary>

## Aktive Reihenfolge auf dev — Owner 2026-12-01

0. **Option 3 / Supabase-CRM (#33):** Cloud-SOT live — UI `https://vos-coach.web.app/crm.html`, Daten/Auth Supabase `vos`, Coach-Rolle gesetzt. **Noch Owner:** Auth Site URL + Allow-List im Supabase-Dashboard auf dieselbe CRM-URL; OTP/Login dort abnehmen; RLS mit Zweitkonto; Testdaten löschen; Issue schließen. Laptop/`coach-api` nur optionaler Spiegel.
1. Skills-Deployment aus skills-dev nach 6pack-dev umstellen; beide Standalone-Sites erhalten.
2. Gemeinsame 6Pack/Skills-Quelle in Fitness aufnehmen, eigenständige Builds prüfen.
3. Fitness als App unter dem Coach-Workspace aufnehmen; Coach bleibt Backend-/Tool-SOT.
4. Coach-Org-Transfer und Backend-Restabgleich separat abschließen.

Details und Abnahmen: [Konsolidierungsplan](docs/COACH-WORKSPACE-CONSOLIDATION.md).
Videocache/Schnitt sind lokal committed; Veröffentlichungen und Geräte-Abnahme offen.

- [ ] Nach Owner-Reload von `coach-api.service` den ClientForge-Button „Push Firestore“ für Matthias-Mayer erneut prüfen; fehlende POST-Route in `server.py` ist korrigiert (405).
- [ ] Erweiterte CLI-Profile und globalen Rezeptkatalog in der Web-Oberfläche fertig integrieren; explizite Klienten-Zustellung separat umsetzen und abnehmen. CLI/SQLite sind abgeschlossen; Provider-Verfügbarkeit bleibt extern zu prüfen.
- [ ] Nach autorisiertem Coach-API-Reload FUEL.md-Regeln im echten Coach-Login prüfen. Vollständigen Paleo-Wochenlauf erst bei geklärtem HTTP 402 erneut testen; vier echte Gerichte liegen geprüft vor, drei Slots waren Providerfehler.
- [ ] Ernährungsentwurf mit echtem Coach-Login und Gemini abnehmen; Rezeptmengen/Nährwerte gegen bestehenden Fuel-Katalog berechnen und explizite Fuel-Zielbereitstellung mit passender Versionierung ergänzen. Browserentwürfe sind noch keine Cloud-Pläne.
- [ ] Lokal-/Cloud-Planübersicht mit echten Coach-Konten prüfen: Cloud-only, fehlendes Gegenstück, andere Herkunft und Abweichung der sourceLocalVersion. Inhalts-/Snapshot-Vergleich ist noch offen; gleiche Herkunftsversion bestätigt keine Inhaltsgleichheit.
- [ ] Nach autorisiertem Coach-API-Reload die neue Workspace-Übersicht aus Firebase über Tailscale mit echtem Coach-Login abnehmen; UID-Zuordnungen und Versandversion prüfen.
- [ ] 14-Tage-Aktivitätsstatus mit angemeldetem Coach und echten Fitness-Lebenszeichen prüfen; weitere Apps als Quellen anbinden.
# NEXT (coach-dev)

## Coach API restart output
- [ ] Nach Merge und Checkout-Update `coach api restart` im User-Terminal ausführen und `ActiveState` plus HTTP `/health` Ausgabe abnehmen. Der Agent-Shell fehlt der Zugriff auf den systemd-User-Bus.

## Digitale Klientenbetreuung
- [ ] Copilot lokal mit Coach-Login und anonymem Test-Workspace praktisch abnehmen: exakte Telefonnummer, manuelle Chat-Auswahl, erster 50er- und Folgelauf mit `--after`; keinen echten Chat an eine CLI senden, bevor deren Datenverarbeitung für den Einsatz klar ist.
- [ ] Gesprächsnotiz und Altbestand-Import mit echtem Coach-Supabase-Login auf Konfliktverhalten und erneutes Laden prüfen.
- [ ] Erst nach lokalem Betrieb eine zentrale Coaching-Queue für mehrere Agents evaluieren; lokale Coach-API und Workspace bleiben bis dahin der Einstieg.


## Ausgelassen seit C-Suite-MVP (2026-11-24) — bewusst / noch offen

### Plan-UFO (diskutiert, nicht gebaut)
- [ ] Fusion Schmiede-PlanEditor + `modules/plan` PlanEditor → **ein** Desktop-Editor (UFO, kein Calzone).
- [ ] Slice 1: Converter `plan.json` → `training-plans/` + Desktop-Shell Speichern.
- [ ] Eine Cloud-SOT: Deliver → `macrocycles` only; Schmiede-Routinen-Push abschaffen.
- [ ] Auto-Push nach Schmiede-Save abschalten; nur explizites „An App übergeben“.
- [ ] Alte Editoren abhängen (Schmiede-PlanTab + Local-Studio-UI → UFO).
- [ ] Drift-UI Disk vs. Firestore; `canDeliver`/UID-Guard härten.
- [ ] vos-coach Desktop-Layout **nicht** „fixen“ als Ersatz — Coach-Werkstatt bleibt coach-dev.

### C-Suite / CEO-Portal (MVP da, Lücken)
- [x] Freigabe → **Kopieren** + mailto (kein Auto-WhatsApp); Approve schreibt Status + Clipboard.
- [x] Firebase-Adapter live (`_shared/runtime.js`, Fallback localStorage wenn Rules/Auth fehlen).
- [x] `firestore.rules.part` für `csuite/{role}/{approvals,threads,agent_logs}` (isCoach) — Deploy Rules = VitalOS/Owner.
- [x] iframe `postMessage` `csuite-auth` vom CEO-Portal (same-origin Auth teilt Persistenz).
- [x] Rolle **CSO** angelegt + CEO-Tab/Hub.
- [x] `/coach/coo` → Vanilla dashboard; React unter `/coach/coo/react`.
- [ ] CEO-Portal Live-Smoke mit Google-Login (manuell am Desktop).
- [ ] `git push origin dev` (beim Stopfen mit erledigen).
- [ ] Hosting-Deploy vos-coach mit `dist-coach/workspaces/` (explizites Deploy-OK nötig).
- [ ] Tailscale Serve `/workspaces` Root — Workaround `/coach/workspaces` bleibt (Operator/sudo).

### Explizit verworfen / nicht gewollt im MVP
- ~~Firestore als Brain-SOT / `sync-agents.yml` Git→Firestore~~ — Git bleibt Brain-SOT (`fetch` der MD/JSON).
- ~~vos-coach Mobile-App-Layout als Coach-Authoring~~ — coach-dev = Desktop-only, kein Klient sieht es.
- ~~Halbe Pizza / Calzone (Simple-Mode vs. Power-Mode)~~ — UFO-Zielbild festgehalten, Bau ausstehend.

### Frühere NEXT-Punkte (C-Suite-bezogen)
- [x] C-Suite Bridge `POST /api/csuite/run` (CLI + Gemini + gh-Issue).
- [x] CMO/CPO/CTO/CFO (+ COO dashboard.html) Workspaces + Hub-Links + CEO-Portal.
- [ ] Freigabe-Klick → echter Outbound (Mail/WhatsApp) oder Copy-only CTA; Firestore-Rules für `csuite/**`.
- [ ] C-Suite: Tailnet-Smoke + Firebase-Adapter live (siehe oben).

- ~~Vite-8 Vorbeuge~~: esbuild-Tests + build.target Browserliste (modules/plan folgt plan-Pin).
- [ ] Nach dem Coach-API-Reload die neue Taskwarrior-Statusanzeige live prüfen; danach einen explizit ausgewählten Klient/Plan als Pilot synchronisieren. Code und Browser-Build sind fertig, der laufende Prozess wurde nicht neu gestartet.
- [ ] Mit einer angemeldeten UID aus einem sichtbaren Klientenworkspace einen echten Fitness-App-Aufruf prüfen und den resultierenden `tractionDaily`-Event in der lokalen Coach-Konsole nachweisen. Live-Bundle und Regeln enthalten die Implementierung; die aktuelle Abfrage hat noch 0 Events.
- [x] Katalog-Rechtsklick + `POST /fitness/inbox/draft` + Jefferson-Curl Pipeline-Smoke.
- [x] Shell: Klienten-SubTabs in Sidebar; Bottom-Nav Long-Press/Rechtsklick → SubTabs / Inbox / Mehr.
- [x] Inbox-SubTabs live in Sidebar + CF/SW-Push bei neuer `coachInbox`-Anfrage.
- [x] Chat-SubTabs für ungelesene Nachrichten + CF/SW-Push `onClientMessage`.
- [x] Inbox `github_pr`: Link „Auf GitHub öffnen“ statt Fake-Approve.
- [x] Übungs-Inbox als GitHub-Issues in `nimmsel23/fitness` (Inbox-Bot: /approve, /reenrich, /unlink …); App listet die Issues (`githubInbox.js`), 2026-11-20.
- [ ] Coach Sheet (neu: Sheet/Bearbeiten/Rohdaten) live prüfen; Live-Deploy läuft seit 2026-12-04 bei jedem Push auf master (Deploy Coach); nach dem nächsten Merge prüfen.
- [ ] Ausbaustufen-Issues (Label `ausbaustufe`, aus der Dashboard-Tiefenanalyse) sichten: schließen = erledigt/verworfen.
- [x] `firebase deploy` `functions:fitness:onCoachInbox` + `onClientMessage` (europe-west1, 2026-11-10).
- [ ] website-Submodule: nur Remote-erreichbare SHAs pinnen (Dependabot); lokal unpushed Landing `71f101a` ggf. im website-Repo pushen oder verwerfen.
- [ ] vos-coach Hosting (neuer SW für clientMessage/inboxRequest).
- [ ] Coach Sheet nach Do/Don't-Umbau live gegen Inbox-Records mit/ohne `source_snapshot` prüfen; ggf. deploy vos-coach.
- [ ] Vault-grounded Inbox-Enricher (Vitaltrainer-Corpus in Prompt/CI); Approve bleibt Coach.
- [ ] Submodul `fitness/catalog/kb` wieder als Gitlink + auf `c1419a7`+ (Inbox-Rollen-Doku) bumpen — blockiert bis Coach-only Inbox/Exercise-Deltas geklärt (TODO KB-Gitlink; Tree seit `710614d9`).
- [ ] Vite/Rolldown Upstream: Preload-Marker `__VITE_PRELOAD__<hash>` vs. Vite-Ersetzung nur Prefix — Workaround lokal; bei Vite-Upgrade prüfen ob Plugin/Skript noch nötig.
- [ ] uv-Tool `fitness` (alte editable `fitness-cli`) bereinigen/neu — globale Bins laufen über `coach-dev/bin/{anatomy-agent,fitness-catalog}`.
- [ ] Den neuen `Pages Docs`-Actions-Workflow bis zu einem erfolgreichen öffentlichen Pages-Deploy verifizieren.
- [ ] VitalOS-Postgres allgemeine Backend-Schicht unter Coach — siehe `hot/vitalos-postgres-backend-schicht.md` / Task `fe34e959-…` (warten auf Urgency).
- [x] `coach-api` Reload + `fuel_api: local`; fitness.env ohne vergiftete `DATABASE_URL`; fuelctl/deploy auf Coach `:9150`.
- [ ] Firestore-Mirror weiter entkoppeln falls Idle-RSS stört (Watchers nur in Sync-Daemon, nicht Coach-Request-Pfad).
- [ ] Eine Postgres-Instanz statt fuel/fitness/vitalos-Container — wenn Urgency (Task `fe34e959-…`).
- [ ] Org-Dashboard-GAS (vos `2dbfe1e`): Der Owner muss im Script-Editor einmal `setup` ausführen und den Zugriff auf Tabellen erlauben. Danach einen Test-POST schicken; bis dahin liefert die Web-App eine Google-Seite statt JSON. Außerdem das Ergebnis des CI-Laufs „Publish dashboards“ prüfen.
- [ ] Antworten aus dem Sheet „Org-Dashboard Antworten“ kommen noch nicht nach `~/workspace/team/owner/ANTWORTEN.md`, dorthin schreibt bisher nur coach-api.
- [ ] Offen und vom Owner nicht entschieden: Laut Owner hat jeder Bereich ein eigenes Repo, und `dashboards` dient nur zum Veröffentlichen. Trotzdem überschreibt der vos-Generator die Ordner `coach/`, `business/`, `creator/`, `workspace/`, `vitalos/` und `coaching/` mit eigener Rollenprosa. Ein Coach-Dashboard sollte aus `nimmsel23/coach` kommen (eventuell über Firebase). Nichts entfernen, ohne den Owner ausdrücklich zu fragen.

-   **Fuel in-process:** live auf Coach `:9150`; VitalOS `:8000` nur Workspace-Fallback, kein Extra-Host ausbauen.
-   **Frontend-Serve Katalog-UI**: Coach-Dist statt Legacy-Fitness-SPA unter
    `/fitness/` (FIRE-Rest; Scope → `+ceo`). API lokal (`fitness_api: local`);
    Unit `fitness-preview` archiviert — offen bleibt nur der UI-Serve-Pfad.
-   ~~**fitness-dev-KB-Kopie**~~: Symlink → `~/dev/fitness` (2026-11-11 AL);
    Restore-Gitlink bleibt unter TODO KB-Gitlink.
-   ~~**Deploy-Formalisierung**~~: `./deploy.sh seed-kb` aus Coach-KB-Pin
    (2026-11-11 AL); manuelles rsync nicht mehr nötig.
-   ~~**Systemd-Quelle**~~: Repo-Unit `fitness/coach/deploy/coach-sync.service`
    = Coach-SOT (2026-11-10 AL); Live-Unit war schon angeglichen.


## Gemini CI-Agent follow-up

- [ ] Observe one genuine code-related red Coach CI run through repair and a green rerun. Production remains a manual release decision.
- [ ] Coach-Pages-Deploy nach dem neuen Docs-Commit verifizieren und die neue Seite `/README.html` prüfen.
- [ ] Gemini-Reparaturpfad nach dem Feld-Fix anhand eines isolierten roten Checks verifizieren: Diagnose, Commit, Check-Neustart und nachgelagerter Deploy.

**Gemini-Review (potenzielle blinde Flecken, 2026-11-13):**
*   **Ungeprüfte Automatisierung:** Die Behauptung, dass nach jedem geloggten Workout für Klient Jakob automatisch eine WhatsApp-Zusammenfassung verschickt wird, wurde nicht durch einen tatsächlichen Test (z.B. das Loggen eines Workouts und Überprüfung des WhatsApp-Versands) verifiziert.
*   **Teilweise verifizierte `coach clients`-Optionen:** Claude hat selbst berichtet, dass nur die Optionen `-l` und `-s` mit echten Daten getestet wurden, während andere Filteroptionen lediglich über die `--help`-Ausgabe geprüft wurden.
*   **Ungeprüfte Annahme zur KB-Synchronisation:** Der Ersatz des kaputten `coach data-sync kb` durch `coach catalog push-changed` erfolgte ohne vollständige Verifikation, ob `push-changed` *alle* Datenbereiche abdeckt, die `data-sync kb` potenziell synchronisiert hätte, insbesondere da die `data-sync --help`-Ausgabe fehlerhaft war.

**Gemini-Review (potenzielle blinde Flecken, 2026-11-21):**
*   **Ratenbegrenzung:** Die Implementierung der Ratenbegrenzung (`CacheService.getScriptCache()`) ist pro Nutzer, nicht global für die gesamte Web-App, was die Annahme einer „max. 30 Einträge pro Minute“ für das Formular insgesamt untergräbt.
*   **Irreführender Kommentar:** Der Kommentar `/* offline: bleibt lokal gespeichert */` in `src/lib/desk.tsx` ist nicht zutreffend, da keine clientseitige Persistenz für fehlgeschlagene Anfragen implementiert wurde.
*   **`setup()`-Berechtigungen:** Die `setup()`-Funktion zum Erstellen des Sheets könnte über die angegebene `spreadsheets`-Berechtigung hinaus zusätzliche oder explizitere Nutzerzustimmungen für `SpreadsheetApp.create` erfordern, was nicht vollständig verifiziert wurde.

**Gemini-Review (potenzielle blinde Flecken, 2026-11-24):**
*   **Ungeprüfte Annahme zur `local_only`-Guard-Abdeckung:** Die Anpassung der `local_only`-Guard-Logik für Tailnet-Zugriff erfolgte explizit in `coach_local_plans.py`. Es wurde nicht explizit verifiziert, ob andere lokale UIs wie die Konsole (die von `coach_legacy_clients.py` bedient wird) dieselbe aktualisierte Guard-Funktion verwenden oder eine eigene, potenziell noch blockierende Logik besitzen.
*   **Mangel an konkreten Details im Konflikt-Audit:** Der Audit zu Widersprüchen zwischen `coach-dev/src` und `klienten-ui/schmiede-src` identifiz

- [ ] CEO-Portal Live-Smoke mit Google-Login (manuell am Desktop).
- [ ] Hosting-Deploy vos-coach mit `dist-coach/workspaces/` (explizites Deploy-OK nötig).
- [ ] Tailscale Serve `/workspaces` Root — Workaround `/coach/workspaces` bleibt (Operator/sudo).

**Gemini-Review (potenzielle blinde Flecken, 2026-11-24):**
*   **Firebase-Konfiguration im Shared Runtime hartkodiert:** Die `firebaseConfig` in `workspaces/_shared/runtime.js` ist hartkodiert, anstatt Umgebungsvariablen (`import.meta.env`) zu nutzen, wie es im Haupt-React-Portal geschieht. Dies ist unflexibel und ein potenzielles Wartungs-/Sicherheitsrisiko.
*   **`ensureSeedQueue()` bei Firebase-Fallback:** Die `boot()`-Funktion in den Dashboards ruft `ensureSeedQueue()` auch dann auf, wenn der Firebase-Adapter in den `mock`-Modus fällt. Dies könnte dazu führen, dass Mock-Daten in `localStorage` geschrieben werden, die potenziell echte (aber temporär nicht erreichbare) Firestore-Daten überschreiben, wenn die Verbindung später wiederhergestellt wird.
*   **"Ausführen" von Freigaben nur clientseitig:** Die "Freigeben & Ausführen"-Logik wurde auf clientseitiges Kopieren und `mailto`-Links beschränkt. Ein echtes "Ausführen" (z.B. Versand einer E-Mail über einen Backend-Dienst) ist weiterhin nicht implementiert, was eine Kernfunktion eines "Agenten" unvollständig lässt.
- [ ] `tests/test_coach_cli.py` schlägt fehl (erwartet `backend.notifier.cli`, schon vor dem client.env-Commit 3a629e21) — reparieren oder Test anpassen.
- [ ] CRM (`feature/supabase`, coach-dev#33): Coach-Rolle in Supabase setzen, `crm.html` per OTP-Login durchspielen (Notiz-Sortierung prüfen), RLS mit zweitem Konto ohne Coach-Rolle testen, Testdaten löschen, danach PR `feature/supabase` → `dev`. Vor echten Klientendaten klären, ob `KLIENT.md`/Firestore oder Supabase führt (Epic #37).
- [ ] Org-Umzug Vital-OS: Entscheidung offen, ob coach-dev, `daniel-vitaltrainer-firebase` und `fitness` ebenfalls in die Org ziehen; danach `nimmsel23/`-Verweise in CI/Skripten/Doku nachziehen (`Vital-OS/vitalos#85`).

</details>
