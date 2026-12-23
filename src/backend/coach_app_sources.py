"""Read-only map of the coaching development workspace; no client/runtime data."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import typer
from rich.console import Console
from rich.table import Table

ROOT = Path(__file__).resolve().parent.parent.parent
app = typer.Typer(add_completion=False)


def git(path: Path, *args: str) -> str:
    try:
        result = subprocess.run(
            ['/usr/bin/git', '-C', str(path), *args],
            capture_output=True, text=True, timeout=5,
        )
        return result.stdout.strip() if result.returncode == 0 else 'fehlt'
    except (OSError, subprocess.TimeoutExpired):
        return 'fehlt'


def snapshot() -> dict:
    data = json.loads((ROOT / 'coach-workspace.json').read_text())
    for repo in data['repos']:
        source = (ROOT / repo['path']).resolve()
        repo['source'] = str(source)
        repo['actual_branch'] = git(source, 'branch', '--show-current')
        repo['revision'] = git(source, 'rev-parse', '--short', 'HEAD')
        repo['remote'] = git(source, 'remote', 'get-url', 'origin')
    return data


@app.callback(invoke_without_command=True)
def show(json_output: bool = typer.Option(False, '--json')) -> None:
    """Show repository ownership and app sources without changing anything."""
    data = snapshot()
    if json_output:
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return
    console = Console()
    table = Table(title=data['name'])
    for label in ('Repo', 'Apps', 'Branch', 'Revision'):
        table.add_column(label)
    for repo in data['repos']:
        branch = repo['actual_branch'] or 'detached'
        if branch != repo['branch']:
            branch += f" (Soll: {repo['branch']})"
        table.add_row(repo['id'], ', '.join(item['name'] for item in repo['apps']), branch, repo['revision'])
    console.print(table)
    console.print('Coach, Fitness, 6Pack, Fuel, Journal, Plan, Video Control und Relax sind eigenständige Workspace-Repos.')
    console.print('Der Trainingskatalog unter backend/fitness/catalog/kb ist ein separates Repo; Backends bleiben in Coach.')


def main() -> None:
    app()


if __name__ == '__main__':
    main()
