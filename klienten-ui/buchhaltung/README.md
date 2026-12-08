# Buchhaltung PWA (coach-api)

Scavenged 2026-12-08 aus `~/workspace/VitalOS/buchhaltung-pwa/`.
Live unter coach-api:

- UI: `http://127.0.0.1:9150/buchhaltung/`
- API: `http://127.0.0.1:9150/api/buchhaltung/`
- hledger SSOT: `~/.local/buchhaltung/YYYY.journal`
- Sync-Store: `~/.local/buchhaltung/store.sqlite`

Vanilla JS, kein Build. Sync geht same-origin gegen `/api/buchhaltung`
(`coach_buchhaltung.py`). Kontenplan: `categories.js` ↔ Journal-Header.
