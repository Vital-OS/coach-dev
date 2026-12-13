# CRM-DOCKER.md — EspoCRM self-hosted (Docker) im coach-dev Kontext

EspoCRM ist die CRM-Komponente des B2B-Produkt-Stacks (Bundle kalenda + EspoCRM + attrib = HubSpot-Alternative; EspoCRM → HubSpot-Replica Epic #34). Whitelabel-Kandidat für kalenda und Firmenverkauf.

**Vollständige Doku (SOT): `~/.local/share/espocrm-local/AGENTS.md`** (Symlink `~/espocrm-local`), ergänzt durch `~/CRM.md` (dotfiles-Repo). Dieses File ist die Kurzfassung fürs Repo.

## Instanz
- Projekt `espocrm-local`, Compose: `~/.local/share/espocrm-local/docker-compose.yml`
- Version: **EspoCRM 10.1.6** (Image gepinnt `espocrm/espocrm:10.1.6`)
- Services: `espocrm_db` (mariadb:10.11, Volume `db_data`), `espocrm_app` (:8082), `espocrm_websocket` (:8080, Ratchet/WAMP)

## Zugang
- Web: `http://localhost:8082` / extern `https://ideapad.tail7a15d6.ts.net/espocrm` — Login `admin` / `admin2026!`
- API: Basic `admin:admin2026!` (Admin-Routen) oder `X-Api-Key` (User `api-vt`, Key in `~/.local/share/espocrm-local/api-key.txt`)
- Realtime: `wss://ideapad.tail7a15d6.ts.net/espocrm-ws` (Funnel-Pfad → :8080, Subprotokoll `wamp`, `webSocketUseSecureServer=false`)
- **MCP:** Extension `Mcp` v0.4.1, Endpoint `vitalos` → `POST http://localhost:8082/api/v1/Mcp/vitalos` mit `X-Api-Key: <api-vt>` + `MCP-Protocol-Version: 2026-07-28`

## Betrieb
```bash
cd ~/espocrm-local && docker compose up -d
docker exec espocrm_app php command.php clear-cache   # nach Config-/Metadata-Änderungen!
docker exec espocrm_app php command.php rebuild
```
Backups: `~/.local/share/espocrm-local/backups/` (DB-Dump 9.3.4 + data-Backup vor Upgrade auf 10.1.6).

## coach-dev-Relevanz
- kalenda-Bundle (`~/.local/dev-kalenda/my-app`, Compose-Profil `espocrm`) ist gestoppt — die kanonische Instanz ist `espocrm-local`. Ports 8082/8080 nicht doppelt belegen.
- vitalwerk (`~/Downloads/vitalwerk`) speichert Leads nur in eigener Prisma-DB (`POST /api/leads`, Status NEU→KONTAKTIERT→UMGEWANDELT→ARCHIVIERT, WhatsApp-Verify) — noch kein EspoCRM-Sync. Sync vitalwerk-Leads → EspoCRM `Lead`/`Contact` ist möglicher nächster Schritt (MCP oder REST).

## Skills (installiert 2026-12-13)
`~/.vibe/skills/{crm-specialist, client-relationship-manager, docker-management, docker-compose}`
