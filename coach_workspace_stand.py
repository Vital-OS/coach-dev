"""Publish a slim C-suite stand to Supabase and read Linear into that stand.

The laptop sqlite file remains the queue the engine updates. Supabase is what
a workspace shows after the chat or the laptop is gone. The runtime publishes
only after that SQLite transaction commits. Service-role keys stay in the
environment. This module never prints them. An empty Linear result clears the
stored issue snapshot.
"""

import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

SUPABASE_URL = 'https://flujtgatnpqhfgxfdzxx.supabase.co'
ROLES = ('coo', 'cmo', 'cso', 'cpo', 'cto', 'cfo')
ROLE_MARK = re.compile(r'\b(COO|CMO|CSO|CPO|CTO|CFO)\b')
LINEAR_QUERY = '''
query WorkspaceIssues($after: String) {
  issues(first: 50, after: $after, filter: { team: { key: { eq: "ELD" } } }) {
    nodes { identifier title url description updatedAt state { name type } }
    pageInfo { hasNextPage endCursor }
  }
}
'''
_last_linear_sync = 0.0


def workspace_role(text):
    match = ROLE_MARK.search(text or '')
    return match.group(1).lower() if match else None


def run_row(item):
    role = item.get('workspaceId')
    if role not in ROLES or not item.get('id'):
        return None
    updated = item.get('updatedAt') or item.get('updated_at')
    if not updated:
        return None
    return {
        'id': str(item['id']),
        'role': role,
        'status': str(item.get('status') or 'queued'),
        'title': str(item.get('title') or '')[:300],
        'revision': max(0, int(item.get('revision') or 0)),
        # Der Entwurf kann Klienten- und Trainingsdetails enthalten (Owner 2026-12-04):
        # Supabase bekommt nur Status und Titel, nie den Text. Spalte bleibt (not null).
        'preview': '',
        'updated_at': updated,
    }


def job_from_row(row):
    return {
        'id': row['id'],
        'workspaceId': row['role'],
        'status': row['status'],
        'title': row.get('title') or '',
        'revision': row.get('revision') or 0,
        'preview': row.get('preview') or '',
        'updatedAt': row.get('updated_at'),
        'createdAt': row.get('updated_at'),
        'error': None,
        'events': [],
        'context': {},
    }


def issue_row(issue):
    state = issue.get('state') if isinstance(issue.get('state'), dict) else {}
    status_type = issue.get('statusType') or state.get('type') or ''
    if status_type in ('completed', 'canceled'):
        return None
    role = workspace_role(f"{issue.get('title') or ''}\n{issue.get('description') or ''}")
    identifier = str(issue.get('identifier') or '')
    url = str(issue.get('url') or '')
    updated = issue.get('updatedAt') or issue.get('updated_at')
    if role not in ROLES or not re.fullmatch(r'ELD-\d+', identifier):
        return None
    if not url.startswith('https://linear.app/') or not updated:
        return None
    return {
        'identifier': identifier,
        'role': role,
        'title': str(issue.get('title') or '')[:300],
        'url': url,
        'state': str(issue.get('status') or state.get('name') or status_type or 'Todo')[:80],
        'updated_at': updated,
    }


def _file_key(name):
    for path in (
        Path.home() / '.env' / 'linear.env',
        Path.home() / '.env' / 'coach.env',
        Path.home() / '.env' / 'fitness.env',
        Path.home() / '.env' / 'aos.env',
        Path.home() / '.env' / 'supabase.env',
    ):
        if not path.is_file():
            continue
        try:
            lines = path.read_text(encoding='utf-8').splitlines()
        except OSError:
            continue
        for line in lines:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, _, value = line.partition('=')
            if key.strip() == name:
                found = value.strip().strip('"').strip("'")
                if found:
                    return found
    return ''


def credentials():
    url = (os.environ.get('SUPABASE_URL') or SUPABASE_URL).rstrip('/')
    key = (os.environ.get('SUPABASE_SECRET_KEY') or os.environ.get('SUPABASE_SERVICE_ROLE_KEY') or '').strip()
    if not key:
        key = _file_key('SUPABASE_SECRET_KEY') or _file_key('SUPABASE_SERVICE_ROLE_KEY')
    if not key:
        return None
    return url, key


def linear_key():
    key = (os.environ.get('LINEAR_API_KEY') or '').strip()
    return key or _file_key('LINEAR_API_KEY')


class SupabaseRest:
    def __init__(self, url, key, opener=None):
        self.url = url.rstrip('/')
        self.key = key
        self.opener = opener or urllib.request.urlopen

    def request(self, method, path, body=None, extra_headers=None):
        data = None if body is None else json.dumps(body).encode()
        headers = {
            'apikey': self.key,
            'Authorization': f'Bearer {self.key}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }
        if extra_headers:
            headers.update(extra_headers)
        req = urllib.request.Request(self.url + path, data=data, headers=headers, method=method)
        try:
            with self.opener(req, timeout=8) as res:
                raw = res.read()
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode('utf-8', 'replace')[:300]
            raise RuntimeError(f'Supabase {method} {path} -> {exc.code} {detail}') from exc
        if not raw:
            return None
        return json.loads(raw)

    def stand(self, role):
        if role not in ROLES:
            raise ValueError(role)
        runs = self.request(
            'GET',
            f'/rest/v1/csuite_runs?role=eq.{role}&select=id,role,status,title,revision,preview,updated_at&order=updated_at.desc',
        ) or []
        issues = self.request(
            'GET',
            f'/rest/v1/workspace_issues?role=eq.{role}&select=identifier,role,title,url,state,updated_at&order=updated_at.desc',
        ) or []
        clients = self.request(
            'GET',
            '/rest/v1/crm_clients?select=id,full_name,status&order=updated_at.desc&limit=12',
        ) or []
        return {'runs': runs, 'issues': issues, 'clients': clients}

    def upsert_runs(self, rows):
        if not rows:
            return
        self.request('POST', '/rest/v1/csuite_runs?on_conflict=id', rows, {
            'Prefer': 'resolution=merge-duplicates,return=minimal',
        })

    def replace_issues(self, rows):
        if not rows:
            # Every open issue was filtered out. Drop the previous snapshot.
            self.request('DELETE', '/rest/v1/workspace_issues?identifier=not.is.null', extra_headers={
                'Prefer': 'return=minimal',
            })
            return
        self.request('POST', '/rest/v1/workspace_issues?on_conflict=identifier', rows, {
            'Prefer': 'resolution=merge-duplicates,return=minimal',
        })
        identifiers = ','.join(row['identifier'] for row in rows)
        self.request('DELETE', f'/rest/v1/workspace_issues?identifier=not.in.({identifiers})', extra_headers={
            'Prefer': 'return=minimal',
        })


def configured_client(opener=None):
    found = credentials()
    if not found:
        return None
    url, key = found
    return SupabaseRest(url, key, opener)


def publish_run(item, client=None):
    row = run_row(item)
    if row is None:
        return None
    client = configured_client() if client is None else client
    if client is None:
        return None
    client.upsert_runs([row])
    return row


def copilot_stand(client=None):
    """Auftragstitel und Issues für den Seitenchat. Ohne Klientennamen, ohne Entwürfe."""
    client = configured_client() if client is None else client
    if client is None:
        return {'available': False}
    runs = client.request(
        'GET',
        '/rest/v1/csuite_runs?select=id,role,status,title&order=updated_at.desc&limit=24',
    ) or []
    issues = client.request(
        'GET',
        '/rest/v1/workspace_issues?select=identifier,role,title,state&order=updated_at.desc&limit=40',
    ) or []
    keep_run = ('id', 'role', 'status', 'title')
    keep_issue = ('identifier', 'role', 'title', 'state')
    return {
        'available': True,
        'source': 'supabase',
        'runs': [{key: row.get(key) for key in keep_run} for row in runs if isinstance(row, dict)],
        'issues': [{key: row.get(key) for key in keep_issue} for row in issues if isinstance(row, dict)],
    }


def stand_payload(role, local_runs, client=None):
    remote = {'runs': [], 'issues': [], 'clients': []}
    source = 'local'
    if client is not None:
        remote = client.stand(role)
        source = 'supabase'
    runs = local_runs if local_runs is not None else [job_from_row(row) for row in remote['runs']]
    return {
        'ok': True,
        'role': role,
        'source': source,
        'runs': runs,
        'issues': remote['issues'],
        'clients': [
            {'id': row.get('id'), 'full_name': row.get('full_name') or '', 'status': row.get('status') or ''}
            for row in remote['clients']
        ],
    }


def fetch_linear_issues(key, opener, pages=5):
    issues = []
    cursor = None
    for _ in range(pages):
        payload = json.dumps({'query': LINEAR_QUERY, 'variables': {'after': cursor}}).encode()
        req = urllib.request.Request(
            'https://api.linear.app/graphql',
            data=payload,
            headers={'Authorization': key, 'Content-Type': 'application/json', 'Accept': 'application/json'},
            method='POST',
        )
        with opener(req, timeout=8) as res:
            data = json.loads(res.read())
        connection = data['data']['issues']
        issues.extend(connection['nodes'])
        if not connection['pageInfo']['hasNextPage']:
            break
        cursor = connection['pageInfo']['endCursor']
    return issues


def sync_linear(client, key, opener):
    rows = [row for row in (issue_row(issue) for issue in fetch_linear_issues(key, opener)) if row]
    client.replace_issues(rows)
    return rows


def maybe_sync_linear(client, opener=None, now_fn=time.time, interval=900, key=None):
    global _last_linear_sync
    key = linear_key() if key is None else key
    if not key or client is None:
        return False
    current = now_fn()
    if current - _last_linear_sync < interval:
        return False
    _last_linear_sync = current
    try:
        sync_linear(client, key, opener or urllib.request.urlopen)
    except Exception:
        return False
    return True
