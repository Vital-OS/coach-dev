"""Durable local draft jobs. Approval never sends messages or runs arbitrary tools."""

import json
import hashlib
import os
import sqlite3
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Literal
from pathlib import Path

from fastapi import HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field

from coach_zentrale_github import GithubAction


def now():
    return datetime.now(timezone.utc).isoformat()


class Decision(BaseModel):
    expectedRevision: int
    status: str
    preview: str | None = None


class _InFlight:
    """Queue slot reserved while Supabase publish runs outside the write lock."""

    def done(self):
        return False


class Runtime:
    def __init__(self, path=None, runner=None, operations=None, publisher=None):
        self.publisher = publisher
        self.path = Path(path or os.environ.get('COACH_CSUITE_DB', Path.home() / '.local/state/coach/csuite.sqlite3'))
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.operations = operations
        self.runner = runner
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix='csuite')
        self.futures = {}
        self.lock = threading.Lock()
        # Orders publishes without holding the SQLite write lock during HTTP.
        # A later revision cannot commit until the previous snapshot has been sent.
        self.publish_lock = threading.Lock()
        self._pending = {}
        with self.publish_lock:
            with self.db() as db:
                db.execute('CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
                # A terminated process cannot safely resume an engine invocation.
                for (raw,) in db.execute('SELECT data FROM runs').fetchall():
                    item = json.loads(raw)
                    if item['status'] in ('queued', 'running'):
                        self._change(db, item, status='failed', error='Server wurde unterbrochen. Auftrag kann fortgesetzt werden.')
        self.path.chmod(0o600)

    def coo(self):
        if self.operations is None:
            from coach_coo_operations import CooOperations
            self.operations = CooOperations()
        return self.operations

    @contextmanager
    def db(self, publish_after=None):
        conn = sqlite3.connect(self.path, timeout=10)
        key = id(conn)
        self._pending[key] = []
        try:
            try:
                with conn:
                    yield conn
            except BaseException:
                self._pending.pop(key, [])
                raise
            else:
                queued = self._pending.pop(key, [])
                if publish_after is not None:
                    publish_after.extend(queued)
                else:
                    for snapshot in queued:
                        self._publish_snapshot(snapshot)
        finally:
            conn.close()

    def _change(self, db, item, **changes):
        item.update(changes)
        item['revision'] += 1
        item['updatedAt'] = now()
        item['events'].append({'status': item['status'], 'at': item['updatedAt']})
        db.execute('INSERT OR REPLACE INTO runs VALUES (?, ?)', (item['id'], json.dumps(item, ensure_ascii=False)))
        # Network I/O waits until the write transaction commits.
        pending = self._pending.get(id(db))
        snapshot = self._snapshot(item)
        if pending is None:
            self._publish_snapshot(snapshot)
        else:
            pending.append(snapshot)
        return item

    def _snapshot(self, item):
        return {
            'id': item.get('id'), 'workspaceId': item.get('workspaceId'), 'status': item.get('status'),
            'title': item.get('title'), 'revision': item.get('revision'), 'preview': item.get('preview'),
            'updatedAt': item.get('updatedAt'),
        }

    def _publish_snapshot(self, snapshot):
        if not self.publisher:
            return
        try:
            self.publisher(snapshot)
        except Exception:
            return

    def get(self, run_id, db=None):
        if db is None:
            with self.db() as conn:
                return self.get(run_id, conn)
        row = db.execute('SELECT data FROM runs WHERE id = ?', (run_id,)).fetchone()
        if row is None:
            raise HTTPException(404, 'Auftrag nicht gefunden')
        return json.loads(row[0])

    def list(self, role):
        from coach_csuite import load_workspace
        load_workspace(role)
        with self.db() as db:
            items = [json.loads(row[0]) for row in db.execute('SELECT data FROM runs')]
        return sorted((item for item in items if item['workspaceId'] == role), key=lambda x: x['createdAt'], reverse=True)

    def create(self, body, *, zentrale_owner=None):
        from coach_csuite import load_workspace, skill_meta, build_user_prompt, default_title
        if zentrale_owner is not None:
            body = body.model_copy(update={'engine': 'auto'})
        elif body.engine not in ('claude', 'gemini', 'codex'):
            raise HTTPException(400, 'Engine wählen: claude, gemini oder codex. Keine Demo-Ergebnisse.')
        if not (body.message or '').strip() and not body.context:
            raise HTTPException(400, 'Bitte einen Auftrag mit Kontext eingeben.')
        if body.clientId:
            if body.workspaceId != 'coo':
                raise HTTPException(400, 'Klientenkontext ist an den COO gebunden.')
            snapshot = self.coo().context(body.clientId)
            if body.expectedContextRevision != snapshot['revision']:
                raise HTTPException(409, 'Klientendaten wurden geändert. Bitte den Stand neu laden und erneut prüfen.')
            if body.eventId:
                snapshot['appointment'] = self.coo().appointment(body.eventId, body.expectedEventRevision)
            if body.context.get('includeFitnessLog'):
                from coach_coo_tools import client_log
                log = client_log(self.coo(), body.clientId)
                if log.get('status') != 'available':
                    raise HTTPException(503, 'Trainingsverlauf nicht verfügbar.')
                if body.context.get('expectedLogRevision') != log['revision']:
                    raise HTTPException(409, 'Trainingsverlauf wurde geändert. Bitte erneut laden.')
                snapshot['fitnessLog'] = log
            body = body.model_copy(update={'context': {**body.context, 'clientId': body.clientId, 'clientName': snapshot['client']['name'], 'clientContext': snapshot}})
        ws = load_workspace(body.workspaceId)
        skill = skill_meta(ws, body.skillId)
        # The server-owned Git brain is authoritative, never browser-supplied prompts.
        system = ws['prompt']
        user = build_user_prompt(ws, skill, body)
        item = dict(id=str(uuid.uuid4()), workspaceId=body.workspaceId, skillId=body.skillId,
                    engine=body.engine, title=default_title(skill, body), preview='', error=None,
                    requiresApproval=True, status='queued', createdAt=now(), revision=0,
                    events=[], context=body.context, message=body.message,
                    workItemUrl=body.workItemUrl, acceptanceCriteria=body.acceptanceCriteria,
                    brain={'systemPrompt': system, 'skill': skill, 'sha256': hashlib.sha256((system + json.dumps(skill, sort_keys=True)).encode()).hexdigest()}, source='runtime')
        if zentrale_owner is not None:
            item['zentraleOwner'] = zentrale_owner
        return self._enqueue(item, body, system, user, skill)

    def resume(self, run_id, expected_revision):
        from coach_csuite import RunBody, ZentraleRun, build_user_prompt, load_workspace
        item = self.get(run_id)
        if item['revision'] != expected_revision or item['status'] != 'failed':
            raise HTTPException(409, 'Nur ein fehlgeschlagener Auftrag im aktuellen Stand kann fortgesetzt werden.')
        context = item.get('context') or {}
        if context.get('clientId') or context.get('clientContext'):
            raise HTTPException(409, 'Klientenkontext muss vor einem neuen Lauf aktuell geprüft werden.')
        owner_run = bool(item.get('zentraleOwner'))
        body_type = ZentraleRun if owner_run else RunBody
        body = body_type(workspaceId=item['workspaceId'], skillId=item['skillId'],
                       engine='auto' if owner_run else item['engine'], context=context, message=item.get('message'),
                       workItemUrl=item.get('workItemUrl'), acceptanceCriteria=item.get('acceptanceCriteria'))
        brain = item['brain']
        workspace = load_workspace(body.workspaceId)
        user = build_user_prompt(workspace, brain['skill'], body)
        if item.get('preview'):
            user += '\n\nVorheriger Entwurf als Arbeitsstand:\n' + item['preview']
        return self._enqueue(item, body, brain['systemPrompt'], user, brain['skill'],
                             expected_revision=expected_revision)

    def _enqueue(self, item, body, system, user, skill, *, expected_revision=None):
        publish_after = []
        with self.publish_lock:
            with self.lock:
                if sum(not f.done() for f in self.futures.values()) >= 8:
                    raise HTTPException(429, 'Die Warteschlange ist voll. Bitte später erneut versuchen.')
                with self.db(publish_after=publish_after) as db:
                    if expected_revision is not None:
                        db.execute('BEGIN IMMEDIATE')
                        item = self.get(item['id'], db)
                        if item['revision'] != expected_revision or item['status'] != 'failed':
                            raise HTTPException(409, 'Auftrag wurde geändert. Bitte neu laden.')
                    self._change(db, item, status='queued', error=None)
                # Keep the queue slot while Supabase runs outside this lock.
                self.futures[item['id']] = _InFlight()
            for snapshot in publish_after:
                self._publish_snapshot(snapshot)
        try:
            future = self.pool.submit(self._execute, item['id'], body, system, user, skill)
        except BaseException:
            with self.lock:
                placeholder = self.futures.get(item['id'])
                if isinstance(placeholder, _InFlight):
                    self.futures.pop(item['id'], None)
            raise
        with self.lock:
            self.futures[item['id']] = future
            self.futures = {key: value for key, value in self.futures.items() if not value.done() or key == item['id']}
        return item

    def _execute(self, run_id, body, system, user, skill):
        from coach_csuite import run_engine
        try:
            with self.publish_lock:
                with self.db() as db:
                    self._change(db, self.get(run_id, db), status='running')
            text, engine = (self.runner or run_engine)(body.engine, system, user, skill, body)
            if not text.strip():
                raise ValueError('Engine lieferte keinen Entwurf')
            with self.publish_lock:
                with self.db() as db:
                    self._change(db, self.get(run_id, db), status='pending_approval', preview=text, generatedPreview=text, engine=engine)
        except Exception as exc:
            detail = str(exc.detail) if isinstance(exc, HTTPException) else str(exc)
            with self.publish_lock:
                with self.db() as db:
                    self._change(db, self.get(run_id, db), status='failed', error=detail[:2000])

    def wait(self, run_id):
        future = self.futures.get(run_id)
        if future:
            future.result()
        return self.get(run_id)

    def decide(self, run_id, body):
        allowed = {'pending_approval': {'approved', 'rejected'}, 'approved': {'completed', 'rejected'}}
        with self.publish_lock:
            return self._decide_locked(run_id, body, allowed)

    def _decide_locked(self, run_id, body, allowed):
        with self.db() as db:
            db.execute('BEGIN IMMEDIATE')
            item = self.get(run_id, db)
            if body.expectedRevision != item['revision']:
                raise HTTPException(409, 'Auftrag wurde geändert. Bitte neu laden.')
            if item.get('git') and body.status == 'rejected':
                raise HTTPException(409, 'Das Dokument ist bereits committed. Eine Korrektur benötigt einen neuen Entwurf.')
            if body.status not in allowed.get(item['status'], set()):
                raise HTTPException(409, 'Dieser Statuswechsel ist nicht möglich.')
            if body.status == 'approved':
                text = body.preview if body.preview is not None else item['preview']
                if not text.strip():
                    raise HTTPException(422, 'Ein leerer Entwurf kann nicht freigegeben werden.')
                if item['workspaceId'] == 'coo' and item.get('context', {}).get('clientId'):
                    self.coo().context(item['context']['clientId'])
                    from coach_coo_approvals import commit_approval
                    item['git'] = commit_approval(item, text)
                item['preview'] = text
                item['approvedAt'] = now()
            if body.status == 'completed':
                # Only the approved revision becomes an immutable document.
                item['artifact'] = item['preview']
                item['completedAt'] = now()
            return self._change(db, item, status=body.status)


class DeskStateUpdate(BaseModel):
    confirm: bool
    stateId: str = Field(min_length=1, max_length=100)


def install_routes(router, runtime, guard):
    from coach_csuite import RunBody, ZentraleRun, from_cloud, guard_cloud, limit_cloud_body

    from coach_zentrale_auth import require_zentrale_owner
    from coach_zentrale_google import install_google_routes

    install_google_routes(router)

    cto_origins = frozenset({"https://vos-cto.web.app", "https://vos-cto.firebaseapp.com"})

    @router.post('/zentrale/github')
    def zentrale_github(request: Request, body: GithubAction):
        require_zentrale_owner(request, allow_remote=True, extra_origins=cto_origins)
        from fastapi.responses import JSONResponse
        from coach_zentrale_github import run_action
        return JSONResponse(run_action(body), headers={'Cache-Control': 'private, no-store'})

    @router.get('/zentrale/eingang')
    def zentrale_eingang(request: Request):
        require_zentrale_owner(request, allow_remote=True)
        from fastapi.responses import JSONResponse
        from coach_zentrale_cloud import read_eingang
        return JSONResponse(read_eingang(), headers={'Cache-Control': 'private, no-store'})

    def desk_origins(role: str) -> frozenset[str]:
        return frozenset({f"https://vos-{role}.web.app", f"https://vos-{role}.firebaseapp.com"})

    @router.get('/zentrale/linear/roles/{role}')
    def zentrale_desk_linear(request: Request, role: Literal['cmo', 'cso', 'cpo', 'ceo']):
        require_zentrale_owner(request, allow_remote=True, extra_origins=desk_origins(role))
        from fastapi.responses import JSONResponse
        from coach_zentrale_linear import read_role_workspace
        return JSONResponse(read_role_workspace(role), headers={'Cache-Control': 'private, no-store'})

    @router.post('/zentrale/linear/roles/{role}/issues/{identifier}/state')
    def zentrale_desk_state(request: Request, role: Literal['cmo', 'cso', 'cpo', 'ceo'], identifier: str, body: DeskStateUpdate):
        require_zentrale_owner(request, allow_remote=True, extra_origins=desk_origins(role))
        if body.confirm is not True:
            raise HTTPException(400, 'Statusänderung bestätigen.')
        from fastapi.responses import JSONResponse
        from coach_zentrale_linear import set_role_state
        return JSONResponse(set_role_state(role, identifier, body.stateId), headers={'Cache-Control': 'private, no-store'})

    @router.get('/zentrale/linear')
    def zentrale_linear(request: Request):
        require_zentrale_owner(request, allow_remote=True)
        from fastapi.responses import JSONResponse
        from coach_zentrale_linear import read_workspace
        return JSONResponse(read_workspace(), headers={'Cache-Control': 'no-store'})

    @router.post('/zentrale/linear')
    async def zentrale_linear_write(request: Request):
        require_zentrale_owner(request, allow_remote=True)
        content_length = request.headers.get('content-length', '0')
        if not content_length.isdigit() or int(content_length) > 16_384:
            raise HTTPException(413, 'Eingabe zu groß.')
        from fastapi.responses import JSONResponse
        from coach_zentrale_linear import mutate
        try:
            raw_body = await request.body()
            if len(raw_body) > 16_384:
                raise HTTPException(413, 'Eingabe zu groß.')
            import json
            body = json.loads(raw_body)
        except (ValueError, UnicodeDecodeError) as error:
            raise HTTPException(400, 'Ungültige Eingabe.') from error
        return JSONResponse(mutate(body), headers={'Cache-Control': 'no-store'})

    def owned_run(run_id, owner):
        item = runtime.get(run_id)
        if item.get('zentraleOwner') != owner:
            raise HTTPException(404, 'Auftrag nicht gefunden.')
        return item

    @router.post('/zentrale/runs', status_code=202)
    def start_zentrale(request: Request, body: ZentraleRun):
        owner = require_zentrale_owner(request)
        limit_cloud_body(body)
        if body.clientId or body.eventId or body.context:
            raise HTTPException(422, 'Zentrale-Aufträge unterstützen nur den beschriebenen Auftrag.')
        if not body.acceptanceCriteria.strip():
            raise HTTPException(422, 'Bitte prüfbare Abnahmekriterien eingeben.')
        return runtime.create(body, zentrale_owner=owner)

    from coach_github_write import GitHubWrite, apply, gh_runner

    @router.post('/zentrale/github')
    def zentrale_github(request: Request, body: GitHubWrite):
        require_zentrale_owner(request)
        return apply(
            gh_runner, body.action,
            number=body.number, title=body.title, body=body.body, state=body.state,
        )

    @router.get('/zentrale/eingang')
    def zentrale_eingang(request: Request):
        require_zentrale_owner(request)
        from coach_eingang import _models, live_eingang
        payload = live_eingang()
        return {
            'geholt': payload['geholt'],
            'fehler': payload['fehler'],
            'seiten': _models(payload),
        }

    @router.get('/zentrale/runs')
    def zentrale_runs(request: Request, workspaceId: str, workItemUrl: str):
        owner = require_zentrale_owner(request)
        return {'runs': [item for item in runtime.list(workspaceId)
                         if item.get('zentraleOwner') == owner and item.get('workItemUrl') == workItemUrl]}

    @router.get('/zentrale/runs/{run_id}')
    def zentrale_run(request: Request, run_id: str):
        return owned_run(run_id, require_zentrale_owner(request))

    @router.post('/zentrale/runs/{run_id}/resume', status_code=202)
    def resume_zentrale(request: Request, run_id: str, expectedRevision: int):
        owned_run(run_id, require_zentrale_owner(request))
        return runtime.resume(run_id, expectedRevision)

    @router.get('/coo/calendar')
    def coo_calendar(request: Request, refresh: bool = False):
        guard(request)
        from fastapi.responses import JSONResponse
        return JSONResponse(runtime.coo().calendar(refresh=refresh), headers={'Cache-Control': 'no-store'})

    @router.get('/coo/overview')
    def coo_overview(request: Request):
        guard(request)
        from fastapi.responses import JSONResponse
        return JSONResponse(runtime.coo().overview(runtime.list('coo')), headers={'Cache-Control': 'no-store'})

    @router.get('/coo/clients/{client_id}/context')
    def coo_context(request: Request, client_id: str):
        guard(request)
        from fastapi.responses import JSONResponse
        return JSONResponse(runtime.coo().context(client_id), headers={'Cache-Control': 'no-store'})

    @router.get('/coo/clients/{client_id}/log')
    def coo_log(request: Request, client_id: str):
        guard(request)
        from coach_coo_tools import client_log
        from fastapi.responses import JSONResponse
        try:
            return JSONResponse(client_log(runtime.coo(), client_id), headers={'Cache-Control': 'no-store'})
        except (OSError, ValueError, ImportError) as error:
            raise HTTPException(503, 'fitness-log ist derzeit nicht verfügbar. Lokale Datenablage prüfen.') from error

    @router.get('/stand')
    def stand(request: Request, workspaceId: str = 'coo'):
        guard(request)
        from coach_workspace_stand import ROLES, configured_client, maybe_sync_linear, stand_payload
        if workspaceId not in ROLES:
            raise HTTPException(422, 'Unbekannte Arbeitsfläche.')
        client = configured_client()
        if client is not None:
            maybe_sync_linear(client)
        return stand_payload(workspaceId, runtime.list(workspaceId), client)

    @router.get('/runs')
    def runs(request: Request, workspaceId: str = 'coo', workItemUrl: str | None = None):
        guard_cloud(request)
        from coach_workspace_stand import configured_client, maybe_sync_linear
        client = configured_client()
        if client is not None:
            maybe_sync_linear(client)
        runs = runtime.list(workspaceId)
        if workItemUrl is not None:
            runs = [run for run in runs if run.get('workItemUrl') == workItemUrl]
        return {'ok': True, 'runs': runs}

    @router.post('/runs', status_code=202)
    def start(request: Request, body: RunBody):
        guard_cloud(request)
        if from_cloud(request):
            limit_cloud_body(body)
        return runtime.create(body)

    @router.get('/runs/{run_id}')
    def get(request: Request, run_id: str):
        guard_cloud(request)
        return runtime.get(run_id)

    @router.post('/runs/{run_id}/resume', status_code=202)
    def resume(request: Request, run_id: str, expectedRevision: int):
        guard(request)
        return runtime.resume(run_id, expectedRevision)

    @router.post('/runs/{run_id}/decision')
    def decide(request: Request, run_id: str, body: Decision):
        guard(request)
        return runtime.decide(run_id, body)

    @router.get('/runs/{run_id}/document')
    def document(request: Request, run_id: str):
        guard(request)
        item = runtime.get(run_id)
        if item['status'] != 'completed' and not item.get('git'):
            raise HTTPException(409, 'Dokument wurde noch nicht freigegeben und abgelegt.')
        return Response(item.get('artifact', item['preview']), media_type='text/markdown', headers={
            'Content-Disposition': f'attachment; filename="{item["id"]}.md"', 'Cache-Control': 'no-store'})
