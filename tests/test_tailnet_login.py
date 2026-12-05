"""Tailnet-Login: Custom Token nur für den Owner im Tailnet, standardmäßig aus."""
import base64
import json
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import coach_tailnet_login as tl
from coach_workspace_api import OWNER_UID

LOGIN = 'owner@example.test'
ORIGIN = 'https://vos-coach.web.app'
HOST = 'https://ideapad.example.ts.net:8443'
GOOD = {'tailscale-user-login': LOGIN, 'origin': ORIGIN}


def client(minted=None, peer='100.101.102.103', base_url=HOST, router=None):
    app = FastAPI()
    app.include_router(router or tl.create_router(mint=minted or (lambda: 'custom-token')))
    return TestClient(app, base_url=base_url, client=(peer, 4242))


class TailnetLoginTests(unittest.TestCase):
    def setUp(self):
        patcher = patch.dict('os.environ', {'COACH_TAILNET_LOGIN': LOGIN}, clear=False)
        patcher.start()
        self.addCleanup(patcher.stop)

    def post(self, c=None, **headers):
        return (c or client()).post('/api/tailnet-login/token', headers=headers)

    def test_allowed_owner_gets_token_without_cache(self):
        response = self.post(**GOOD)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['token'], 'custom-token')
        self.assertEqual(response.headers['cache-control'], 'no-store')
        status = client().get('/api/tailnet-login/status', headers=GOOD)
        self.assertEqual((status.status_code, status.json()), (200, {'available': True}))

    def test_login_case_and_origin_slash_are_normalised(self):
        response = self.post(**{'tailscale-user-login': LOGIN.upper(), 'origin': ORIGIN + '/'})
        self.assertEqual(response.status_code, 200)

    def test_feature_off_without_variable(self):
        with patch.dict('os.environ', {'COACH_TAILNET_LOGIN': ''}):
            self.assertEqual(self.post(**GOOD).status_code, 404)
            self.assertEqual(client().get('/api/tailnet-login/status', headers=GOOD).status_code, 404)

    def test_wrong_or_missing_login_is_rejected(self):
        for headers in ({'origin': ORIGIN}, {**GOOD, 'tailscale-user-login': 'other@example.test'}, {**GOOD, 'tailscale-user-login': ''}):
            self.assertEqual(self.post(**headers).status_code, 403, headers)

    def test_funnel_is_rejected_even_with_forged_login(self):
        self.assertEqual(self.post(**GOOD, **{'tailscale-funnel-request': '?1'}).status_code, 403)

    def test_foreign_or_missing_origin_is_rejected(self):
        self.assertEqual(self.post(**{**GOOD, 'origin': 'https://evil.example'}).status_code, 403)
        self.assertEqual(self.post(**{'tailscale-user-login': LOGIN}).status_code, 403)
        # Lokaler Dev-Server ist nur mit expliziter Freigabe erlaubt.
        self.assertEqual(self.post(**{**GOOD, 'origin': 'http://localhost:5902'}).status_code, 403)
        with patch.dict('os.environ', {'COACH_TAILNET_LOGIN_ORIGINS': 'http://localhost:5902'}):
            self.assertEqual(self.post(**{**GOOD, 'origin': 'http://localhost:5902'}).status_code, 200)
            self.assertEqual(self.post(**GOOD).status_code, 403)

    def test_forged_header_without_tailnet_peer_is_rejected(self):
        for peer in ('127.0.0.1', '203.0.113.9', 'testclient'):
            self.assertEqual(self.post(client(peer=peer), **GOOD).status_code, 403, peer)

    def test_non_tailnet_host_is_rejected(self):
        self.assertEqual(self.post(client(base_url='https://public.example.com'), **GOOD).status_code, 403)
        self.assertEqual(self.post(client(base_url='http://127.0.0.1:9150'), **GOOD).status_code, 403)

    def test_rejections_never_mint_or_leak_token(self):
        calls = []
        c = client(minted=lambda: calls.append(1) or 'secret-token')
        for headers in ({}, {'origin': 'https://evil.example', 'tailscale-user-login': LOGIN}):
            response = c.post('/api/tailnet-login/token', headers=headers)
            self.assertEqual(response.status_code, 403)
            self.assertNotIn('secret-token', response.text)
        self.assertEqual(calls, [])

    def test_log_has_no_token_or_login(self):
        with self.assertLogs('uvicorn.error', level='INFO') as logs:
            self.post(client(minted=lambda: 'secret-token'), **GOOD)
            self.post(**{**GOOD, 'origin': 'https://evil.example'})
        text = '\n'.join(logs.output)
        self.assertNotIn('secret-token', text)
        self.assertNotIn(LOGIN, text)
        self.assertIn('ausgestellt', text)
        self.assertIn('abgelehnt', text)

    def test_rate_limit(self):
        c = client()
        codes = [self.post(c, **GOOD).status_code for _ in range(tl.RATE_LIMIT + 2)]
        self.assertEqual(codes, [200] * tl.RATE_LIMIT + [429, 429])

    def test_mint_failure_is_503_without_details(self):
        def boom():
            raise RuntimeError('Dienstkonto-Pfad /geheim')
        with self.assertLogs('uvicorn.error', level='ERROR'):
            response = self.post(client(minted=boom), **GOOD)
        self.assertEqual(response.status_code, 503)
        self.assertNotIn('geheim', response.text)

    def test_real_token_is_for_owner_uid_and_signed_locally(self):
        import firebase_admin
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from firebase_admin import credentials

        key = rsa.generate_private_key(public_exponent=65537, key_size=2048).private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
        cert = {'type': 'service_account', 'project_id': 'test-project', 'private_key': key,
                'client_email': 'sa@test-project.iam.gserviceaccount.com', 'token_uri': 'https://oauth2.googleapis.com/token'}
        app = firebase_admin.initialize_app(credentials.Certificate(cert), name='tailnet-login-test')
        self.addCleanup(firebase_admin.delete_app, app)
        from firebase_admin import auth
        real = auth.create_custom_token
        with patch('coach_plan_push.get_db'), patch('firebase_admin.auth.create_custom_token',
                                                    lambda uid, claims=None: real(uid, claims, app=app)):
            token = tl.mint_custom_token()
        payload = token.split('.')[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))
        self.assertEqual(claims['uid'], OWNER_UID)
        self.assertEqual(claims['iss'], 'sa@test-project.iam.gserviceaccount.com')
        self.assertLessEqual(claims['exp'] - claims['iat'], 3600)


if __name__ == '__main__':
    unittest.main()
