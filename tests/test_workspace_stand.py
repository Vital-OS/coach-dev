"""Workspace stand: Supabase rows and the Linear snapshot, without a live network."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from coach_csuite_runtime import Runtime
from coach_workspace_stand import (
    issue_row,
    job_from_row,
    maybe_sync_linear,
    publish_run,
    run_row,
    stand_payload,
    sync_linear,
    workspace_role,
)
import coach_workspace_stand as stand


ROOT = Path(__file__).resolve().parents[1]


class Response:
    def __init__(self, payload):
        self.payload = payload

    def read(self):
        if self.payload is None:
            return b''
        return json.dumps(self.payload).encode()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class Opener:
    def __init__(self, routes):
        self.routes = routes
        self.calls = []

    def __call__(self, req, timeout=None):
        self.calls.append((req.method, req.full_url))
        for needle, payload in self.routes:
            if needle in req.full_url:
                return Response(payload)
        return Response(None)


class WorkspaceStandTests(unittest.TestCase):
    def test_role_comes_from_the_first_mark_in_the_text(self):
        self.assertEqual(workspace_role('Angelegt von einer Rolle. CMO. Nichts posten.'), 'cmo')
        self.assertEqual(workspace_role('Abstimmung COO mit CFO.'), 'coo')
        self.assertIsNone(workspace_role('Kein Rollennamen im Text.'))

    def test_run_row_drops_prompt_and_client_context(self):
        row = run_row({
            'id': 'job-1', 'workspaceId': 'coo', 'status': 'pending_approval',
            'title': 'Gespräch', 'revision': 2, 'preview': 'Entwurf',
            'updatedAt': '2026-11-30T18:00:00+00:00',
            'brain': {'systemPrompt': 'geheim'},
            'context': {'clientName': 'Akte'},
        })
        self.assertEqual(set(row), {'id', 'role', 'status', 'title', 'revision', 'preview', 'updated_at'})
        # Der Entwurfstext (kann Trainingsdetails enthalten) verlässt den Laptop nicht.
        self.assertEqual(row['preview'], '')
        self.assertNotIn('Entwurf', str(row))
        self.assertIsNone(run_row({'id': 'job-2', 'workspaceId': 'ceo', 'updatedAt': '2026-11-30T18:00:00+00:00'}))

    def test_issue_row_keeps_open_role_issues_only(self):
        kept = issue_row({
            'identifier': 'ELD-209', 'title': 'Hooks', 'url': 'https://linear.app/eldanioo/issue/ELD-209/hooks',
            'description': 'CMO. Nichts posten.', 'status': 'Todo', 'statusType': 'unstarted',
            'updatedAt': '2026-11-30T18:44:52+00:00',
        })
        self.assertEqual(kept['role'], 'cmo')
        self.assertNotIn('description', kept)
        self.assertIsNone(issue_row({
            'identifier': 'ELD-136', 'title': 'Dashboards', 'url': 'https://linear.app/eldanioo/issue/ELD-136/x',
            'description': 'CTO.', 'statusType': 'completed', 'updatedAt': '2026-11-30T16:10:59+00:00',
        }))
        self.assertIsNone(issue_row({
            'identifier': 'ELD-144', 'title': 'Kontakt', 'url': 'https://linear.app/eldanioo/issue/ELD-144/x',
            'description': 'Kein Rollenwort.', 'statusType': 'unstarted', 'updatedAt': '2026-11-30T19:04:52+00:00',
        }))

    def test_publish_and_stand_use_the_given_client(self):
        opener = Opener([
            ('csuite_runs', [{'id': 'job-1', 'role': 'cfo', 'status': 'queued', 'title': 'Beleg', 'revision': 1, 'preview': '', 'updated_at': '2026-11-30T18:00:00+00:00'}]),
            ('workspace_issues', []),
            ('crm_clients', [{'id': 'akte-1', 'full_name': 'Akte Eins', 'status': 'lead'}]),
        ])
        client = stand.SupabaseRest('https://example.test', 'secret', opener)
        published = publish_run({
            'id': 'job-9', 'workspaceId': 'cfo', 'status': 'queued', 'title': 'Beleg',
            'revision': 1, 'preview': '', 'updatedAt': '2026-11-30T18:00:00+00:00',
        }, client)
        self.assertEqual(published['role'], 'cfo')
        self.assertIn('on_conflict=id', opener.calls[0][1])
        payload = stand_payload('cfo', [{'id': 'local'}], client)
        self.assertEqual(payload['runs'], [{'id': 'local'}])
        self.assertEqual(payload['clients'], [{'id': 'akte-1', 'full_name': 'Akte Eins', 'status': 'lead'}])
        self.assertEqual(payload['source'], 'supabase')
        remote = stand_payload('cfo', None, client)
        self.assertEqual(remote['runs'][0]['workspaceId'], 'cfo')
        self.assertEqual(job_from_row(opener.routes[0][1][0])['context'], {})

    def test_linear_sync_replaces_the_snapshot(self):
        opener = Opener([
            ('graphql', {'data': {'issues': {'nodes': [
                {'identifier': 'ELD-212', 'title': 'Liste', 'url': 'https://linear.app/eldanioo/issue/ELD-212/liste',
                 'description': 'COO.', 'updatedAt': '2026-11-30T18:02:18+00:00', 'state': {'name': 'Todo', 'type': 'unstarted'}},
                {'identifier': 'ELD-1', 'title': 'Fertig', 'url': 'https://linear.app/eldanioo/issue/ELD-1/fertig',
                 'description': 'CTO.', 'updatedAt': '2026-11-30T18:02:18+00:00', 'state': {'name': 'Done', 'type': 'completed'}},
            ], 'pageInfo': {'hasNextPage': False, 'endCursor': None}}}}),
        ])
        client = stand.SupabaseRest('https://example.test', 'secret', opener)
        rows = sync_linear(client, 'test-key', opener)
        self.assertEqual([row['identifier'] for row in rows], ['ELD-212'])
        self.assertTrue(any('workspace_issues?on_conflict=identifier' in url for _, url in opener.calls))
        self.assertTrue(any('identifier=not.in.(ELD-212)' in url for _, url in opener.calls))

    def test_linear_sync_clears_stored_issues_when_none_stay_open(self):
        opener = Opener([
            ('graphql', {'data': {'issues': {'nodes': [
                {'identifier': 'ELD-1', 'title': 'Fertig', 'url': 'https://linear.app/eldanioo/issue/ELD-1/fertig',
                 'description': 'CTO.', 'updatedAt': '2026-11-30T18:02:18+00:00', 'state': {'name': 'Done', 'type': 'completed'}},
                {'identifier': 'ELD-2', 'title': 'Abbruch', 'url': 'https://linear.app/eldanioo/issue/ELD-2/abbruch',
                 'description': 'CMO.', 'updatedAt': '2026-11-30T18:02:18+00:00', 'state': {'name': 'Canceled', 'type': 'canceled'}},
            ], 'pageInfo': {'hasNextPage': False, 'endCursor': None}}}}),
        ])
        client = stand.SupabaseRest('https://example.test', 'secret', opener)
        self.assertEqual(sync_linear(client, 'test-key', opener), [])
        posts = [url for method, url in opener.calls if method == 'POST' and 'workspace_issues' in url]
        deletes = [url for method, url in opener.calls if method == 'DELETE']
        self.assertEqual(posts, [])
        self.assertTrue(any('workspace_issues?identifier=not.is.null' in url for url in deletes))

    def test_linear_sync_is_throttled(self):
        stand._last_linear_sync = 0
        opener = Opener([
            ('graphql', {'data': {'issues': {'nodes': [], 'pageInfo': {'hasNextPage': False, 'endCursor': None}}}}),
        ])
        client = stand.SupabaseRest('https://example.test', 'secret', opener)
        clock = {'t': 1000.0}
        self.assertTrue(maybe_sync_linear(client, opener, now_fn=lambda: clock['t'], interval=900, key='test-key'))
        clock['t'] = 1001.0
        self.assertFalse(maybe_sync_linear(client, opener, now_fn=lambda: clock['t'], interval=900, key='test-key'))
        clock['t'] = 2000.0
        self.assertTrue(maybe_sync_linear(client, opener, now_fn=lambda: clock['t'], interval=900, key='test-key'))

    def test_runtime_publishes_the_slim_snapshot(self):
        seen = []
        with tempfile.TemporaryDirectory() as folder:
            runtime = Runtime(Path(folder) / 'runs.sqlite', publisher=seen.append)
            item = {
                'id': 'job-1', 'workspaceId': 'coo', 'status': 'queued', 'title': 'Auftrag',
                'revision': 0, 'preview': 'Entwurf', 'events': [], 'context': {'clientName': 'Akte'},
                'brain': {'systemPrompt': 'geheim'}, 'createdAt': '2026-11-30T18:00:00+00:00',
            }
            with runtime.db() as db:
                runtime._change(db, item, status='pending_approval')
        self.assertEqual(seen[0]['status'], 'pending_approval')
        self.assertNotIn('context', seen[0])
        self.assertNotIn('brain', seen[0])
        self.assertEqual(run_row(seen[0])['preview'], '')

    def test_pages_and_migration_agree(self):
        config = (ROOT / 'workspace-ui/src/lib/supabase/config.js').read_text(encoding='utf-8')
        stand_js = (ROOT / 'workspaces/_shared/stand.js').read_text(encoding='utf-8')
        runtime_js = (ROOT / 'workspaces/_shared/runtime.js').read_text(encoding='utf-8')
        sql = (ROOT / 'supabase/migrations/20261130230444_csuite_runs_and_workspace_issues.sql').read_text(encoding='utf-8')
        key = 'sb_publishable_SF1nvfQ0BUHeEQURw3Fb8Q_6Y78lNVr'
        self.assertIn(key, config)
        self.assertIn(key, stand_js)
        self.assertIn('csuite_runs', stand_js)
        self.assertIn('workspace_issues', stand_js)
        self.assertIn('client_workspaces', stand_js)
        self.assertNotIn('SERVICE_ROLE', stand_js)
        self.assertIn('readSupabaseRuns', runtime_js)
        self.assertIn('mountWorkspaceStand', (ROOT / 'workspaces/cmo/dashboard.html').read_text(encoding='utf-8'))
        self.assertIn('mountWorkspaceStand', (ROOT / 'workspaces/cso/dashboard.html').read_text(encoding='utf-8'))
        self.assertIn('private.my_role()', sql)
        self.assertNotIn('for insert', sql)
        self.assertNotIn('for update', sql)
        self.assertIn("role in ('coo', 'cmo', 'cso', 'cpo', 'cto', 'cfo')", sql)


class CopilotStandTests(unittest.TestCase):
    def test_keeps_titles_and_drops_client_names(self):
        class Fake:
            def request(self, method, path):
                if 'csuite_runs' in path:
                    return [{'id': 'run-1', 'role': 'cfo', 'status': 'pending_approval', 'title': 'Kasse', 'preview': 'geheim'}]
                return [{'identifier': 'ELD-2', 'role': 'cto', 'title': 'Deploy', 'state': 'Todo', 'full_name': 'Ada'}]

        stand_view = stand.copilot_stand(Fake())
        self.assertTrue(stand_view['available'])
        self.assertEqual(stand_view['runs'][0]['title'], 'Kasse')
        self.assertNotIn('preview', stand_view['runs'][0])
        self.assertNotIn('full_name', stand_view['issues'][0])
        self.assertNotIn('Ada', json.dumps(stand_view))

    def test_reports_missing_credentials(self):
        with patch.object(stand, 'configured_client', return_value=None):
            self.assertEqual(stand.copilot_stand(), {'available': False})


class FileKeyTests(unittest.TestCase):
    def test_coach_env_is_read_before_the_older_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            env = root / '.env'
            env.mkdir()
            (env / 'fitness.env').write_text('LINEAR_API_KEY=aus-fitness\n', encoding='utf-8')
            (env / 'coach.env').write_text(
                'LINEAR_API_KEY=aus-coach\nSTRIPE_RESTRICTED_KEY=rk_test\nSUPABASE_SECRET_KEY=\n',
                encoding='utf-8',
            )
            with patch.object(stand.Path, 'home', return_value=root), \
                 patch.dict(stand.os.environ, {}, clear=False):
                stand.os.environ.pop('LINEAR_API_KEY', None)
                self.assertEqual(stand.linear_key(), 'aus-coach')
                self.assertEqual(stand._file_key('STRIPE_RESTRICTED_KEY'), 'rk_test')
                self.assertEqual(stand._file_key('SUPABASE_SECRET_KEY'), '')


if __name__ == '__main__':
    unittest.main()
