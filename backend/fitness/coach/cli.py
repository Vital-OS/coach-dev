"""Klienten-Workout-Dispatcher.

    coach workout log <client> <Übung> …
    fitness workout log <client> <Übung> …
    fitness coach log <client> <Übung> …

Namen reichen. Sätze, Wiederholungen und Gewichte werden nicht abgefragt
und nicht erfunden. Die bestehende Tages-Session (z. B. ein 6pack-Finisher)
bleibt erhalten.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Optional

import typer
from rich.console import Console
from typing_extensions import Annotated

from fitness.coach.client_session import WorkoutLogError, log_workout, resolve_exercises

app = typer.Typer(
    help="Klienten-Workout loggen. Beispiel: coach workout log matthias-mayer --date 2026-12-08 --location 'FitInn Wien Mitte' 'Pec Deck' Dips",
    no_args_is_help=True,
    add_completion=False,
)
console = Console()


def _names_from_prompt() -> list[str]:
    if not sys.stdin.isatty():
        return []
    console.print("[bold]Übungsnamen, eine pro Zeile. Leere Zeile = fertig. Keine Sätze abfragen.[/bold]")
    names: list[str] = []
    while True:
        name = typer.prompt("Übung", default="", show_default=False).strip()
        if not name:
            break
        names.append(name)
    return names


def _load_file(path: Path) -> list[dict]:
    payload = json.loads(path.read_text())
    if not isinstance(payload, list) or not all(isinstance(item, dict) for item in payload):
        raise WorkoutLogError("exercises-file muss eine JSON-Liste aus Objekten sein")
    return payload


def _run(
    *,
    client: str,
    names: list[str],
    exercises_file: Path | None,
    day: str | None,
    block: str,
    duration: str,
    location: str,
    dry_run: bool,
    as_json: bool,
) -> None:
    if exercises_file and names:
        raise WorkoutLogError("Entweder Übungsnamen oder --exercises-file, nicht beides")
    if exercises_file:
        raw = _load_file(exercises_file)
    else:
        if not names:
            names = _names_from_prompt()
        if not names:
            raise WorkoutLogError("Keine Übungen. Beispiel: coach workout log <client> 'Pec Deck' Dips")
        raw = [{"name": name} for name in names]
    exercises, report = resolve_exercises(raw)
    if not exercises:
        raise WorkoutLogError("Keine Übungen nach der Auflösung übrig")
    result = log_workout(
        client,
        exercises,
        day=day,
        block=block,
        duration=duration,
        location=location,
        dry_run=dry_run,
        report=report,
    )
    if as_json:
        print(json.dumps(result, ensure_ascii=False))
        return
    for row in report:
        if row["status"] == "inbox":
            console.print(f"  [yellow]kein sicherer Katalogtreffer:[/yellow] {row['query']} → {row['id']}")
        elif row["status"] == "review":
            console.print(f"  [yellow]prüfen:[/yellow] {row['query']} → {row['name']} ({row['id']}, {row['confidence']})")
        elif row["status"] == "matched":
            console.print(f"  [green]{row['query']}[/green] → {row['name']} ({row['id']})")
    verb = "würde hängen" if dry_run else "hängt"
    console.print(
        f"[green]{result['mode']}[/green] {result['date']} {client}: "
        f"{verb} {len(result['added'])} Übungen an, {len(result['skipped'])} schon da"
        + (" · Finisher bleibt" if result["preserved_activity"] else "")
    )
    if result.get("warning"):
        console.print(f"[yellow]{result['warning']}[/yellow]")
    if result["mode"] == "staged":
        console.print(f"  lokal: {result.get('path')}")


def _fail(exc: Exception, as_json: bool) -> None:
    if as_json:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
    else:
        console.print(f"[red]FAIL:[/red] {exc}")
    raise typer.Exit(code=1)


@app.command("log")
def log_cmd(
    client: Annotated[str, typer.Argument(help="Klienten-Slug, z. B. matthias-mayer")],
    exercises: Annotated[Optional[list[str]], typer.Argument(help="Übungsnamen, ohne Sätze und ohne Gewicht")] = None,
    exercises_file: Annotated[Optional[Path], typer.Option("--exercises-file", help="JSON-Liste von Übungsobjekten")] = None,
    date: Annotated[Optional[str], typer.Option("--date", help="YYYY-MM-DD, sonst heute")] = None,
    block: Annotated[str, typer.Option("--block", help="Trainingsblock, nur wenn bekannt")] = "",
    duration: Annotated[str, typer.Option("--duration", help="Dauer, nur wenn bekannt")] = "",
    location: Annotated[str, typer.Option("--location", "-l", help="Ort")] = "",
    dry_run: Annotated[bool, typer.Option("--dry-run", help="Auflösen und zeigen, nichts schreiben")] = False,
    as_json: Annotated[bool, typer.Option("--json", help="Ein JSON-Objekt auf stdout")] = False,
) -> None:
    """Übungsnamen an die Tages-Session eines Klienten hängen."""
    try:
        _run(
            client=client,
            names=list(exercises or []),
            exercises_file=exercises_file,
            day=date,
            block=block,
            duration=duration,
            location=location,
            dry_run=dry_run,
            as_json=as_json,
        )
    except (WorkoutLogError, FileNotFoundError, json.JSONDecodeError) as exc:
        _fail(exc, as_json)


@app.command("log-client-workout")
def log_client_workout(
    client: Annotated[str, typer.Option("--client", help="Klienten-Slug")],
    exercises_file: Annotated[Optional[Path], typer.Option("--exercises-file")] = None,
    date: Annotated[Optional[str], typer.Option("--date", help="YYYY-MM-DD")] = None,
    block: Annotated[str, typer.Option("--block")] = "",
    duration: Annotated[str, typer.Option("--duration")] = "",
    location: Annotated[str, typer.Option("--location")] = "",
    dry_run: Annotated[bool, typer.Option("--dry-run")] = False,
    as_json: Annotated[bool, typer.Option("--json")] = False,
) -> None:
    """Alter Aufruf. Neu: coach workout log <client> <Übung> …"""
    try:
        _run(
            client=client,
            names=[],
            exercises_file=exercises_file,
            day=date,
            block=block,
            duration=duration,
            location=location,
            dry_run=dry_run,
            as_json=as_json,
        )
    except (WorkoutLogError, FileNotFoundError, json.JSONDecodeError) as exc:
        _fail(exc, as_json)


def main(argv: list[str] | None = None) -> None:
    if argv is None:
        app()
    else:
        app(argv)


if __name__ == "__main__":
    main()
