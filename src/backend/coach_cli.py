"""Coach's dependency-free Python dispatcher; domain implementations stay with owners."""
from __future__ import annotations

import os
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
# Fitness-Package: ~/dev/coach-dev/backend/fitness → PYTHONPATH braucht backend/
FITNESS_ROOT = Path(os.getenv('COACH_DEV', str(ROOT)))
BACKEND_ROOT = Path(os.getenv(
    'COACH_BACKEND_ROOT',
    os.getenv('BACKEND_FITNESS_ROOT', str(ROOT / 'src' / 'backend' / 'backend')),
))
# Legacy-Alias: früher zeigte BACKEND_FITNESS_ROOT fälschlich auf …/backend/fitness
# oder sogar ~/dev/backend/fitness. Parent von fitness/ = backend/.
if BACKEND_ROOT.name == 'fitness':
    BACKEND_ROOT = BACKEND_ROOT.parent
KLIENTEN_ROOT = Path(os.getenv('KLIENTEN_PYTHON_ROOT', str(ROOT / 'klienten-python')))
PRAXIS_DEV_ROOT = Path(os.getenv('PRAXIS_DEV_ROOT', str(ROOT.parent / 'praxis-dev')))
CLIENTS_ROOT = Path(os.getenv('CLIENTS_ROOT', str(Path.home() / '.local' / 'Klienten')))
CLIENTCTL_LIB = CLIENTS_ROOT / 'lib'


@dataclass(frozen=True)
class Command:
    module: str
    description: str
    prefix: tuple[str, ...] = ()
    entry: str = 'main'
    owner: str = 'fitness'  # fitness | klienten | clientctl


COMMANDS = {
    'workspace': Command('coach_app_sources', 'Quellen, Apps und Branches des Coach-Workspace anzeigen'),
    'clients': Command('fitness.log.cli', 'Klienten-Logs ansehen und filtern', ('clients',)),
    'log': Command('fitness.log.cli', 'Sessions: ls, show, week, history, stats, add, wizard'),
    'console': Command('fitness.log.cli', 'Coach-Konsole mit Klienten-Logs und Analyse', ('console',)),
    'drafts': Command('fitness.log.cli', 'Gespeicherte Analyse-Entwürfe', ('drafts',)),
    'workout': Command('fitness.coach.cli', 'Klienten-Workout: log <client> <Übung> … (merged, ohne erfundene Sätze)'),
    'catalog': Command('fitness.catalog.cli', 'Katalog, Quellen, Audit, Enrichment und Review'),
    'inbox': Command('fitness.catalog.cli', 'Katalog-Inbox prüfen und bearbeiten', ('inbox',)),
    'catalog-tui': Command('fitness.cli', 'Interaktiven Katalog öffnen', ('catalog',)),
    'tui': Command('fitness.tui.cli', 'Session-/Klienten-Dashboard'),
    'sync': Command('fitness.coach.sync', 'Coach-Worker: status, run, drain', entry='app'),
    'data-sync': Command('fitness.sync.cli', 'Fitness-Daten-/KB-Sync: pull, push, watch, kb'),
    'firestore': Command('fitness.firestore.sync_cli', 'Firestore-Sync-Werkzeuge'),
    'user-data': Command('fitness.runtime.cli', 'Runtime-Sessions und History prüfen/bearbeiten', entry='app'),
    'notifications': Command('fitness.notifier.cli', 'Lokale Inbox-Benachrichtigungen (fitness-inbox)'),
    'push': Command('fitness.pusher.cli', 'Push-Nachrichten-Werkzeuge'),
    'mail': Command('fitness.mail.cli', 'Fitbit-Mail-Pipeline'),
    'activity': Command('fitness.activity.cli', 'Aktivitäten erfassen und verwalten'),
    'fitness': Command('fitness.cli', 'Vollständige bestehende Fitness-CLI'),
    'client-env': Command('coach_client_env', 'Regelbare client.env-Schalter eines Klienten anzeigen/setzen', entry='env_main'),
    'frame': Command('coach_client_env', 'Frame-Map-Interview pro Klient: status|on|off', entry='frame_main'),
    # Stammdaten-CLI: ~/.local/Klienten/lib/clientctl (bin/clientctl).
    # coach client list|show|create|set|rename|delete — Aliase clientctl/stammdaten.
    # Rename ist kein mv: Ordner + Refs + .coaching-ids (+ Praxis best-effort).
    'client': Command(
        'clientctl.cli',
        'Klienten-Stammdaten (client.json): list/show/create/set/rename/delete',
        entry='run', owner='clientctl',
    ),
    # klienten-python / Praxis (venv unter KLIENTEN_PYTHON_ROOT)
    'praxis': Command(
        'klienten_manager.praxis_cli',
        'Praxis-Dashboard: Klienten, Rechnungen, Termine, Aufgaben',
        entry='app', owner='klienten',
    ),
    'klientenctl': Command(
        'klienten_manager.klientenctl',
        'Klienten-Registry: anlegen, listen, Status, TUI',
        entry='app', owner='klienten',
    ),
    'konsolectl': Command(
        'klienten_manager.konsolectl',
        'Konsole: Praxis-DB, Billing, hledger, CRM, Coaching-Notes',
        entry='app', owner='klienten',
    ),
}
ALIASES = {
    'fitness-log': 'log', 'fitness-catalog': 'catalog', 'agent': 'catalog',
    'coach-sync': 'sync', 'fitness-sync': 'data-sync', 'firestore-sync': 'firestore',
    'fitness-inbox': 'notifications', 'fitness-push': 'push', 'fitness-mail': 'mail',
    'fitness-activity': 'activity', 'fitness-tui': 'tui',
    'klienten': 'klientenctl', 'konsole': 'konsolectl', 'praxisctl': 'praxis',
    'clientctl': 'client', 'stammdaten': 'client',
}
LOCAL = {
    'server': 'coach-server', 'api': 'coach-server', 'release': 'coach-release',
}
ROUTES_FILE = ROOT / 'desktop' / 'routes.yaml'
HELP_OVERRIDES = {
    'server': 'Usage: coach server install|start|stop|restart|status|logs|health|open',
    'api': 'Usage: coach api install|start|stop|restart|status|logs|health|open',
    'tui': 'Usage: coach tui\nInteraktives Session-/Klienten-Dashboard. Keine weiteren Optionen.',
    'firestore': 'Usage: coach firestore pull|push|sync|watch [UID]\nBestehender Firestore-Sync für Fitness und Fuel; watch beobachtet lokale Fuel-Dateien.',
}
SHORTCUTS = {'status': ('server', 'status'), 'open': ('server', 'open'),
             'restart': ('server', 'restart')}

# Import only the selected tool, in its own Python environment. No shell parsing,
# cwd changes or unconditional domain imports; preserve relative file arguments.
RUN_TOOL = '''import importlib, sys
coach_root, backend_root, module, entry, label = sys.argv[1:6]
for path in (backend_root, coach_root):
    if path and path not in sys.path:
        sys.path.insert(0, path)
sys.argv = [label, *sys.argv[6:]]
getattr(importlib.import_module(module), entry)()
'''

# klienten-python needs its package root plus praxis-dev (lib.db / models).
RUN_KLIENTEN = '''import importlib, sys
kp, praxis, module, entry, label = sys.argv[1:6]
for path in (kp, praxis):
    if path and path not in sys.path:
        sys.path.insert(0, path)
sys.argv = [label, *sys.argv[6:]]
getattr(importlib.import_module(module), entry)()
'''

# Stammdaten-CLI: ~/.local/Klienten/lib/clientctl
RUN_CLIENTCTL = '''import importlib, sys
lib, module, entry, label = sys.argv[1:5]
if lib and lib not in sys.path:
    sys.path.insert(0, lib)
sys.argv = [label, *sys.argv[5:]]
getattr(importlib.import_module(module), entry)()
'''


def _yaml_value(raw: str) -> str:
    value = raw.strip()
    if ' #' in value:
        value = value.split(' #', 1)[0].rstrip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        value = value[1:-1]
    return value


def load_window_routes(path: Path | None = None) -> dict:
    """commands und routes aus desktop/routes.yaml. Bewusst ohne PyYAML."""
    file = path or ROUTES_FILE
    spec = {'origin': '', 'default': '', 'commands': {}, 'routes': {}}
    section = None
    try:
        lines = file.read_text(encoding='utf-8').splitlines()
    except OSError as exc:
        raise ValueError(f'Fenster-Routen fehlen: {file}') from exc
    for raw in lines:
        if not raw.strip() or raw.lstrip().startswith('#'):
            continue
        if raw.startswith((' ', '\t')):
            if section not in {'commands', 'routes'}:
                raise ValueError(f'Einrückung ohne commands/routes in {file}')
            key, sep, rest = raw.strip().partition(':')
            if not sep or not key:
                raise ValueError(f'Ungültige Zeile in {file}: {raw}')
            spec[section][key] = _yaml_value(rest)
            continue
        key, sep, rest = raw.partition(':')
        if not sep:
            raise ValueError(f'Ungültige Zeile in {file}: {raw}')
        key = key.strip()
        if key in {'commands', 'routes'} and not rest.strip():
            section = key
            continue
        section = None
        if key in {'origin', 'default'}:
            spec[key] = _yaml_value(rest)
    origin = spec['origin'].rstrip('/')
    if not origin.startswith('http://'):
        raise ValueError(f'origin in {file} muss http:// sein')
    routes = spec['routes']
    if spec['default'] not in routes:
        raise ValueError(f'default {spec["default"]!r} fehlt in routes')
    for name, target in spec['commands'].items():
        if target not in routes:
            raise ValueError(f'Befehl {name} zeigt auf unbekannte Route {target}')
        if name in COMMANDS or name in ALIASES or name in SHORTCUTS or name in LOCAL:
            raise ValueError(f'Fenster-Befehl {name} kollidiert mit einem Coach-Befehl')
    for path in routes.values():
        if not path.startswith('/') or path.startswith('//') or any(c.isspace() for c in path):
            raise ValueError(f'Route muss ein lokaler Pfad sein: {path}')
    spec['origin'] = origin
    return spec


def window_path(spec: dict, command: str, arg: str | None) -> str:
    if arg is None:
        return spec['routes'][spec['commands'][command]]
    if arg.startswith('/') and not arg.startswith('//'):
        return arg
    if arg in spec['routes']:
        return spec['routes'][arg]
    known = ', '.join(sorted(spec['routes']))
    raise ValueError(f'Unbekannte Route {arg!r}. Bekannt: {known}')


def window_help(spec: dict, command: str) -> str:
    path = spec['routes'][spec['commands'][command]]
    names = ', '.join(sorted(spec['routes']))
    return (
        f'Usage: coach {command} [route|pfad]\n'
        f'Standard: {spec["origin"]}{path}\n'
        f'Routen aus desktop/routes.yaml: {names}'
    )


def help_text() -> str:
    fitness = [(n, s) for n, s in COMMANDS.items() if s.owner == 'fitness']
    clientctl = [(n, s) for n, s in COMMANDS.items() if s.owner == 'clientctl']
    klienten = [(n, s) for n, s in COMMANDS.items() if s.owner == 'klienten']
    lines = ['Usage: coach <command> [arguments ...]', '', 'Coach-Werkzeuge:']
    lines += [f'  {name:<16} {spec.description}' for name, spec in fitness]
    if clientctl:
        lines += ['', 'Klienten-Stammdaten (~/.local/Klienten):']
        lines += [f'  {name:<16} {spec.description}' for name, spec in clientctl]
    lines += ['', 'Praxis / Klienten (klienten-python):']
    lines += [f'  {name:<16} {spec.description}' for name, spec in klienten]
    lines += [
        '  server / api     Coach-API: status, start, stop, restart, logs, health, open',
        '  desktop / centre    Fenster. Routen in desktop/routes.yaml',
        '  restart          Kurzform für server restart',
        '  status / open    Kurzformen für server status / server open',
        '  release          Bestehender Coach-Release-Befehl', '',
        'Beispiele:',
        '  coach workout log matthias-mayer --date 2026-12-08 --location "FitInn" "Pec Deck" Dips',
        '  coach clients matthias --days 30',
        '  coach client list', '  coach client rename felix-schmidt felix',
        '  coach praxis', '  coach klientenctl list', '  coach konsolectl --help',
        '  coach catalog --help', '  coach sync status', '  coach restart',
        '  coach api restart', '  coach desktop', '  coach centre', '',
        'Hilfe pro Werkzeug: coach <command> --help',
        'Aliase: clientctl/stammdaten→client, klienten→klientenctl,',
        'konsole→konsolectl, praxisctl→praxis;',
        'alte fitness-* Befehlsnamen bleiben als Unterbefehle gültig.',
    ]
    return '\n'.join(lines)


def _fitness_python() -> str:
    for candidate in (
        Path.home() / '.local/share/uv/tools/fitness/bin/python',
        Path.home() / '.local/share/uv/tools/fitness/bin/python3',
        Path.home() / '.local/share/uv/tools/fitness-agent/bin/python3',
    ):
        if candidate.is_file():
            return str(candidate)
    return sys.executable


def _klienten_python() -> str:
    candidate = KLIENTEN_ROOT / '.venv' / 'bin' / 'python3'
    return str(candidate) if candidate.is_file() else sys.executable


def command_argv(args: list[str]) -> list[str]:
    name, *rest = args
    if name in SHORTCUTS:
        name, prefix = SHORTCUTS[name]
        rest = [prefix, *rest]
    name = ALIASES.get(name, name)
    if name in LOCAL:
        return [str(ROOT / 'bin' / LOCAL[name]), *rest]
    spec = load_window_routes()
    if name in spec['commands']:
        if len(rest) > 1:
            raise ValueError(f'coach {name} nimmt höchstens eine Route. Siehe coach {name} --help.')
        path = window_path(spec, name, rest[0] if rest else None)
        return [str(ROOT / 'bin' / 'coach-desktop'), path]
    if name not in COMMANDS:
        raise ValueError(f'Unbekannter Coach-Befehl: {name}. Siehe coach --help.')
    spec = COMMANDS[name]
    if spec.owner == 'klienten':
        if not (KLIENTEN_ROOT / 'klienten_manager').is_dir():
            raise FileNotFoundError(f'klienten-python fehlt: {KLIENTEN_ROOT}')
        if not (PRAXIS_DEV_ROOT / 'lib' / 'db.py').is_file():
            raise FileNotFoundError(f'praxis-dev fehlt: {PRAXIS_DEV_ROOT}')
        return [
            _klienten_python(), '-c', RUN_KLIENTEN,
            str(KLIENTEN_ROOT), str(PRAXIS_DEV_ROOT),
            spec.module, spec.entry, f'coach {name}', *spec.prefix, *rest,
        ]
    if spec.owner == 'clientctl':
        if not (CLIENTCTL_LIB / 'clientctl').is_dir():
            raise FileNotFoundError(f'clientctl fehlt unter {CLIENTCTL_LIB}')
        return [
            sys.executable, '-c', RUN_CLIENTCTL,
            str(CLIENTCTL_LIB),
            spec.module, spec.entry, f'coach {name}', *spec.prefix, *rest,
        ]
    fitness_pkg = BACKEND_ROOT / 'fitness'
    if not fitness_pkg.is_dir() and not (FITNESS_ROOT / 'fitness').is_dir():
        raise FileNotFoundError(f'Fitness-Quelle fehlt: {fitness_pkg}')
    return [
        _fitness_python(), '-c', RUN_TOOL,
        str(FITNESS_ROOT), str(BACKEND_ROOT),
        spec.module, spec.entry,
        'coach log' if spec.module == 'fitness.log.cli' else f'coach {name}',
        *spec.prefix, *rest,
    ]


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if not args or args in (['--help'], ['-h'], ['-help'], ['help']):
        print(help_text())
        return 0
    if args[0] == 'help':
        args = [*args[1:], '--help']
    name = ALIASES.get(args[0], args[0])
    if args[1:] in (['--help'], ['-h'], ['-help']):
        try:
            spec = load_window_routes()
        except ValueError:
            spec = None
        if spec and name in spec['commands']:
            print(window_help(spec, name))
            return 0
    if name in HELP_OVERRIDES and (
        args[1:] in (['--help'], ['-h'], ['-help']) or (name == 'firestore' and len(args) == 1)
    ):
        print(HELP_OVERRIDES[name])
        return 0
    if name == 'tui' and len(args) > 1:
        print('coach tui akzeptiert keine weiteren Optionen. Siehe coach tui --help.', file=sys.stderr)
        return 2
    try:
        command = command_argv(args)
        os.execv(command[0], command)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except OSError as exc:
        print(f'Coach konnte das Werkzeug nicht starten: {exc}', file=sys.stderr)
        return 127
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
