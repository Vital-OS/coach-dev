import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'src' / 'api'))

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import coach_kalenda_proxy as proxy


def client(check, calls):
    def send(method, url, token, body, ctype):
        calls.append((method, url, token, body))
        return 200, b'{"ok":true}', 'application/json'
    app = FastAPI()
    app.include_router(proxy.create_router(check, send))
    return TestClient(app)


def coach(_t):
    return 'uid'


def deny(_t):
    raise HTTPException(403, 'Nur für Coaches.')


def test_ohne_token_401():
    assert client(coach, []).get('/api/kalenda/admin/bookings').status_code == 401


def test_nicht_coach_403_und_kein_aufruf(monkeypatch):
    monkeypatch.setenv('KALENDA_ADMIN_TOKEN', 'geheim')
    calls = []
    r = client(deny, calls).get('/api/kalenda/admin/bookings', headers={'Authorization': 'Bearer x'})
    assert r.status_code == 403 and calls == []


def test_coach_wird_weitergeleitet_mit_serverseitigem_token(monkeypatch):
    monkeypatch.setenv('KALENDA_ADMIN_TOKEN', 'geheim')
    monkeypatch.setenv('KALENDA_API_URL', 'https://k.example')
    calls = []
    r = client(coach, calls).get('/api/kalenda/admin/bookings?status=confirmed', headers={'Authorization': 'Bearer x'})
    assert r.status_code == 200 and r.json() == {'ok': True}
    assert calls == [('GET', 'https://k.example/api/admin/bookings?status=confirmed', 'geheim', None)]
    assert 'geheim' not in r.text


def test_pfad_mit_punkten_abgelehnt(monkeypatch):
    monkeypatch.setenv('KALENDA_ADMIN_TOKEN', 'geheim')
    r = client(coach, []).get('/api/kalenda/admin/..%2Fx', headers={'Authorization': 'Bearer x'})
    assert r.status_code in (400, 404)


def test_ohne_serverseitigen_token_503(monkeypatch):
    monkeypatch.delenv('KALENDA_ADMIN_TOKEN', raising=False)
    r = client(coach, []).get('/api/kalenda/admin/bookings', headers={'Authorization': 'Bearer x'})
    assert r.status_code == 503
