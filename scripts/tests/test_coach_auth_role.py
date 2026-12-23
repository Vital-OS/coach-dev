"""Identity Bridge: Rollenvergabe (coach_auth_role)."""
import json
import tempfile
import unittest
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import coach_auth_role as ar

UID = 'abcDEF123456'


def make_root(entries):
    root = Path(tempfile.mkdtemp())
    for name, profile in entries.items():
        (root / name).mkdir()
        (root / name / 'client.json').write_text(json.dumps(profile), 'utf-8')
    return root


class RoleLogic(unittest.TestCase):
    def test_local_clients_only_role_client(self):
        root = make_root({
            'a': {'firebase_uid': UID, 'status': 'aktiv'},
            'b': {'firebase_uids': ['zzzzzz111111'], 'role': 'client'},
            'c': {'firebase_uid': 'friend1234567', 'status': 'freund'},
            'd': {'firebase_uid': 'selfself12345', 'role': 'coach'},
        })
        self.assertEqual(ar.local_client_uids(root), {UID, 'zzzzzz111111'})
        self.assertIsNone(ar.local_client_uids(Path('/nicht/vorhanden')))
        self.assertIsNone(ar.local_client_uids(None))

    def test_decide(self):
        d = lambda uid=UID, claims=None, **kw: ar.decide_role(uid, claims or {}, **{
            'firestore_role': None, 'local_uids': None, 'client_status': None, **kw})
        self.assertEqual(d(uid=ar.OWNER_UID), 'coach')
        self.assertEqual(d(claims={'coach': True}), 'coach')
        self.assertEqual(d(firestore_role='coach'), 'coach')
        self.assertEqual(d(local_uids={UID}), 'client')
        self.assertEqual(d(local_uids=set(), client_status='client'), 'none')  # lokale Ablage gewinnt
        self.assertEqual(d(client_status='client'), 'client')  # Fallback ohne Ablage
        self.assertEqual(d(client_status='friend'), 'none')

    def test_merge_keeps_foreign_and_coach_claims(self):
        self.assertEqual(ar.merge_claims({'x': 1, 'coach': True, 'role': 'client'}, 'none'),
                         {'x': 1, 'coach': True, 'role': 'none', 'client': False})
        self.assertEqual(ar.merge_claims({}, 'client'), {'role': 'client', 'client': True})
        self.assertEqual(ar.merge_claims({}, 'coach'), {'coach': True, 'role': 'coach', 'client': False})


class Endpoint(unittest.TestCase):
    def client(self, resolve):
        app = FastAPI()
        app.include_router(ar.create_router(resolve=resolve, root_provider=lambda: 'ROOT'))
        return TestClient(app)

    def test_requires_bearer(self):
        c = self.client(lambda t, r: {'role': 'none'})
        self.assertEqual(c.post('/api/auth/role').status_code, 401)

    def test_passes_token_and_root(self):
        seen = {}
        def resolve(token, root):
            seen.update(token=token, root=root)
            return {'role': 'client', 'claimsUpdated': True}
        r = self.client(resolve).post('/api/auth/role', headers={'Authorization': 'Bearer ' + 'x' * 30})
        self.assertEqual(r.json(), {'role': 'client', 'claimsUpdated': True})
        self.assertEqual(seen, {'token': 'x' * 30, 'root': 'ROOT'})
        self.assertEqual(r.headers['cache-control'], 'no-store')

    def test_invalid_token_is_401(self):
        def resolve(token, root):
            raise HTTPException(401, 'ungültig')
        r = self.client(resolve).post('/api/auth/role', headers={'Authorization': 'Bearer ' + 'x' * 30})
        self.assertEqual(r.status_code, 401)


if __name__ == '__main__':
    unittest.main()
