"""Buchhaltung-API für coach-api: PWA-Sync + hledger-Reports.

Daten:
  ~/.local/buchhaltung/YYYY.journal  — hledger SSOT (EAR)
  ~/.local/buchhaltung/store.sqlite  — PWA transactions + receipt blobs

UI: klienten-ui/buchhaltung → /buchhaltung/
API: /api/buchhaltung/* (local_only)
"""
from __future__ import annotations

import os
import sqlite3
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel

from coach_klienten_ui import spa_document, ui_root
from coach_local_plans import local_only

# Keep in sync with klienten-ui/buchhaltung/categories.js
_INCOME = {
    "training_einzel": "income:training:einzel",
    "training_gruppen": "income:training:gruppen",
    "training_online": "income:training:online",
    "sonstiges_income": "income:sonstiges",
}
_EXPENSE = {
    "ausruestung": "expenses:ausruestung",
    "raum_miete": "expenses:raum_miete",
    "fortbildung": "expenses:fortbildung",
    "marketing": "expenses:marketing",
    "versicherung": "expenses:versicherung",
    "telefon_internet": "expenses:telefon_internet",
    "fahrtkosten": "expenses:fahrtkosten",
    "buero": "expenses:buero",
    "sonstiges_expense": "expenses:sonstiges",
}


def buchhaltung_root() -> Path:
    return Path(
        os.getenv("BUCHHALTUNG_ROOT", str(Path.home() / ".local" / "buchhaltung"))
    ).expanduser()


def journal_dir() -> Path:
    return Path(
        os.getenv("HLEDGER_JOURNAL_DIR", str(buchhaltung_root()))
    ).expanduser()


def pwa_dir() -> Path:
    return Path(os.getenv("BUCHHALTUNG_UI_ROOT", str(ui_root() / "buchhaltung")))


def _db_path() -> Path:
    return buchhaltung_root() / "store.sqlite"


def _connect() -> sqlite3.Connection:
    root = buchhaltung_root()
    root.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(_db_path()))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS transactions (
            id TEXT PRIMARY KEY,
            date TEXT NOT NULL,
            type TEXT NOT NULL,
            amount REAL NOT NULL,
            category TEXT NOT NULL,
            note TEXT,
            account TEXT,
            created_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS receipts (
            id TEXT PRIMARY KEY,
            tx_id TEXT NOT NULL,
            mime TEXT NOT NULL,
            data BLOB NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _tx_row(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "date": row["date"],
        "type": row["type"],
        "amount": float(row["amount"]),
        "category": row["category"],
        "note": row["note"],
        "account": row["account"] or "assets:bank:geschaeftskonto",
        "user_id": "local",
        "created_at": row["created_at"],
    }


def _receipt_meta(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "tx_id": row["tx_id"],
        "mime": row["mime"],
        "created_at": row["created_at"],
    }


def category_hledger(tx_type: str, key: str) -> str:
    table = _INCOME if tx_type == "income" else _EXPENSE
    default = "income:sonstiges" if tx_type == "income" else "expenses:sonstiges"
    return table.get(key, default)


def export_entry(t: dict[str, Any], marker: str) -> str:
    amount = f"{float(t['amount']):.2f}"
    cat = category_hledger(t["type"], t["category"])
    desc = (t.get("note") or t["category"]).replace("\n", " ")
    account = (t.get("account") or "assets:bank:geschaeftskonto").strip()
    if t["type"] == "income":
        return (
            f"{t['date']}  {desc}  ; {marker}\n"
            f"    {account.ljust(38)} {amount} EUR\n"
            f"    {cat.ljust(38)} -{amount} EUR"
        )
    return (
        f"{t['date']}  {desc}  ; {marker}\n"
        f"    {cat.ljust(38)} {amount} EUR\n"
        f"    {account.ljust(38)} -{amount} EUR"
    )


class TransactionBody(BaseModel):
    id: str
    date: str
    type: str
    amount: float
    category: str
    note: Optional[str] = None
    account: Optional[str] = "assets:bank:geschaeftskonto"


async def _guard(request: Request):
    local_only(request)


def _journal_file(year: Optional[str] = None) -> Path:
    y = year or str(datetime.now().year)
    path = journal_dir() / f"{y}.journal"
    if not path.is_file():
        raise HTTPException(404, f"Journal fehlt: {path}")
    return path


def _hledger(args: list[str], year: Optional[str] = None) -> str:
    journal = _journal_file(year)
    cmd = ["hledger", "-f", str(journal), *args]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=False)
    except FileNotFoundError as error:
        raise HTTPException(503, "hledger nicht installiert") from error
    except subprocess.TimeoutExpired as error:
        raise HTTPException(504, "hledger timeout") from error
    if proc.returncode != 0:
        raise HTTPException(500, (proc.stderr or proc.stdout or "hledger error").strip()[-500:])
    return proc.stdout


def _asset_response(directory: Path, relative: str):
    target = (directory / relative).resolve()
    try:
        target.relative_to(directory.resolve())
    except ValueError as error:
        raise HTTPException(404, "not found") from error
    if not target.is_file():
        raise HTTPException(404, "not found")
    return FileResponse(target)


def create_router() -> APIRouter:
    router = APIRouter(prefix="/api/buchhaltung", dependencies=[Depends(_guard)])

    @router.get("/health")
    def health():
        year = str(datetime.now().year)
        journal = journal_dir() / f"{year}.journal"
        return {
            "ok": True,
            "root": str(buchhaltung_root()),
            "journal_dir": str(journal_dir()),
            "journal": str(journal) if journal.is_file() else None,
            "store": str(_db_path()) if _db_path().is_file() else None,
            "ui": str(pwa_dir()) if (pwa_dir() / "index.html").is_file() else None,
        }

    @router.get("/transactions")
    def list_transactions(since: Optional[str] = None):
        with _connect() as conn:
            if since:
                rows = conn.execute(
                    "SELECT * FROM transactions WHERE created_at >= ? ORDER BY date DESC, id DESC",
                    (since,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM transactions ORDER BY date DESC, id DESC"
                ).fetchall()
        return [_tx_row(r) for r in rows]

    @router.put("/transactions/{tx_id}")
    def upsert_transaction(tx_id: str, body: TransactionBody):
        if body.id and body.id != tx_id:
            raise HTTPException(400, "id mismatch")
        created = _now()
        with _connect() as conn:
            existing = conn.execute(
                "SELECT created_at FROM transactions WHERE id = ?", (tx_id,)
            ).fetchone()
            if existing:
                created = existing["created_at"]
                conn.execute(
                    """
                    UPDATE transactions
                    SET date=?, type=?, amount=?, category=?, note=?, account=?
                    WHERE id=?
                    """,
                    (
                        body.date,
                        body.type,
                        body.amount,
                        body.category,
                        body.note,
                        body.account or "assets:bank:geschaeftskonto",
                        tx_id,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO transactions
                    (id, date, type, amount, category, note, account, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        tx_id,
                        body.date,
                        body.type,
                        body.amount,
                        body.category,
                        body.note,
                        body.account or "assets:bank:geschaeftskonto",
                        created,
                    ),
                )
            conn.commit()
            row = conn.execute(
                "SELECT * FROM transactions WHERE id = ?", (tx_id,)
            ).fetchone()
        return _tx_row(row)

    @router.delete("/transactions/{tx_id}")
    def delete_transaction(tx_id: str):
        with _connect() as conn:
            conn.execute("DELETE FROM receipts WHERE tx_id = ?", (tx_id,))
            conn.execute("DELETE FROM transactions WHERE id = ?", (tx_id,))
            conn.commit()
        return {"ok": True}

    @router.put("/receipts/{receipt_id}")
    async def upsert_receipt(receipt_id: str, tx_id: str, request: Request):
        body = await request.body()
        if not body:
            raise HTTPException(400, "empty body")
        mime = request.headers.get("content-type", "image/jpeg")
        with _connect() as conn:
            tx = conn.execute(
                "SELECT id FROM transactions WHERE id = ?", (tx_id,)
            ).fetchone()
            if not tx:
                raise HTTPException(404, "transaction not found")
            existing = conn.execute(
                "SELECT created_at FROM receipts WHERE id = ?", (receipt_id,)
            ).fetchone()
            created = existing["created_at"] if existing else _now()
            if existing:
                conn.execute(
                    "UPDATE receipts SET tx_id=?, mime=?, data=? WHERE id=?",
                    (tx_id, mime, body, receipt_id),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO receipts (id, tx_id, mime, data, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (receipt_id, tx_id, mime, body, created),
                )
            conn.commit()
            row = conn.execute(
                "SELECT id, tx_id, mime, created_at FROM receipts WHERE id = ?",
                (receipt_id,),
            ).fetchone()
        return _receipt_meta(row)

    @router.get("/transactions/{tx_id}/receipts")
    def list_receipts(tx_id: str):
        with _connect() as conn:
            rows = conn.execute(
                "SELECT id, tx_id, mime, created_at FROM receipts WHERE tx_id = ?",
                (tx_id,),
            ).fetchall()
        return [_receipt_meta(r) for r in rows]

    @router.get("/receipts/{receipt_id}")
    def get_receipt(receipt_id: str):
        with _connect() as conn:
            row = conn.execute(
                "SELECT mime, data FROM receipts WHERE id = ?", (receipt_id,)
            ).fetchone()
        if not row:
            raise HTTPException(404, "receipt not found")
        return Response(content=row["data"], media_type=row["mime"])

    @router.delete("/receipts/{receipt_id}")
    def delete_receipt(receipt_id: str):
        with _connect() as conn:
            conn.execute("DELETE FROM receipts WHERE id = ?", (receipt_id,))
            conn.commit()
        return {"ok": True}

    @router.get("/hledger/status")
    def hledger_status(year: Optional[str] = None):
        y = year or str(datetime.now().year)
        path = journal_dir() / f"{y}.journal"
        return {
            "ok": True,
            "year": y,
            "journal": str(path),
            "exists": path.is_file(),
            "size": path.stat().st_size if path.is_file() else 0,
        }

    @router.get("/hledger/bal")
    def hledger_bal(year: Optional[str] = None):
        return Response(content=_hledger(["bal", "--flat"], year), media_type="text/plain; charset=utf-8")

    @router.get("/hledger/is")
    def hledger_is(year: Optional[str] = None):
        return Response(
            content=_hledger(["is", "--flat", "-E"], year),
            media_type="text/plain; charset=utf-8",
        )

    @router.get("/hledger/journal")
    def hledger_journal_raw(year: Optional[str] = None):
        path = _journal_file(year)
        return Response(
            content=path.read_text(encoding="utf-8"),
            media_type="text/plain; charset=utf-8",
            headers={"Content-Disposition": f'inline; filename="{path.name}"'},
        )

    @router.post("/hledger/export-tx")
    def export_transactions_to_journal(year: Optional[str] = None, dry_run: bool = False):
        """Append PWA store transactions into YYYY.journal (marker pwa_tx_id:)."""
        y = year or str(datetime.now().year)
        path = journal_dir() / f"{y}.journal"
        path.parent.mkdir(parents=True, exist_ok=True)
        existing = path.read_text(encoding="utf-8") if path.is_file() else ""

        with _connect() as conn:
            rows = conn.execute(
                "SELECT * FROM transactions WHERE date LIKE ? ORDER BY date ASC, id ASC",
                (f"{y}-%",),
            ).fetchall()

        appended = 0
        skipped = 0
        chunks: list[str] = []
        for row in rows:
            marker = f"pwa_tx_id:{row['id']}"
            if marker in existing:
                skipped += 1
                continue
            chunks.append(export_entry(_tx_row(row), marker))
            appended += 1

        body = "\n\n".join(chunks)
        if not dry_run and body:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n\n; --- PWA export " + _now() + " ---\n\n")
                handle.write(body)
                handle.write("\n")
        return {
            "ok": True,
            "year": y,
            "file": str(path),
            "appended": appended,
            "skipped": skipped,
            "dry_run": dry_run,
            "journal": body if dry_run else None,
        }

    return router


def mount_buchhaltung_ui(app) -> bool:
    """Serve scavenged PWA under /buchhaltung/."""
    directory = pwa_dir()
    if not (directory / "index.html").is_file():
        return False

    @app.api_route("/buchhaltung", methods=["GET", "HEAD"])
    @app.api_route("/buchhaltung/", methods=["GET", "HEAD"])
    async def buchhaltung_index(request: Request):
        local_only(request)
        return spa_document(directory, "index.html", "/buchhaltung/")

    @app.api_route("/buchhaltung/{path:path}", methods=["GET", "HEAD"])
    async def buchhaltung_assets(path: str, request: Request):
        local_only(request)
        if not path or not Path(path).suffix:
            return spa_document(directory, "index.html", "/buchhaltung/")
        return _asset_response(directory, path)

    return True
