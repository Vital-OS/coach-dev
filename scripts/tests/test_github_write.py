import unittest
from unittest.mock import patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import coach_github_write as write


class ApplyTests(unittest.TestCase):
    def test_comment_sends_json_to_the_issue(self):
        seen = {}

        def runner(args, payload):
            seen["args"] = args
            seen["payload"] = payload
            return '{"number": 12, "html_url": "https://github.com/nimmsel23/vos/issues/12#issuecomment-1"}'

        result = write.apply(runner, "comment", number=12, body="  Nachtrag  ")
        self.assertEqual(result["url"], "https://github.com/nimmsel23/vos/issues/12#issuecomment-1")
        self.assertIn("repos/nimmsel23/vos/issues/12/comments", seen["args"])
        self.assertEqual(seen["payload"], '{"body": "Nachtrag"}')

    def test_state_only_open_or_closed(self):
        with self.assertRaises(HTTPException) as raised:
            write.apply(lambda *_: "{}", "state", number=4, state="merged")
        self.assertEqual(raised.exception.status_code, 422)

    def test_list_maps_gh_rows(self):
        raw = '[{"number": 3, "title": "Tor", "state": "OPEN", "labels": [{"name": "cto"}], "assignees": [{"login": "nimmdaniel"}], "url": "https://github.com/nimmsel23/vos/issues/3", "updatedAt": "2026-12-15T00:00:00Z"}]'
        result = write.apply(lambda *_: raw, "list")
        issue = result["issues"][0]
        self.assertEqual(issue["assignee"]["login"], "nimmdaniel")
        self.assertEqual(issue["labels"][0]["name"], "cto")
        self.assertEqual(issue["html_url"], "https://github.com/nimmsel23/vos/issues/3")

    def test_runner_uses_nimmdaniel_not_the_service_token(self):
        seen = {}

        class Result:
            def __init__(self, code, out="", err=""):
                self.returncode = code
                self.stdout = out
                self.stderr = err

        def fake_run(cmd, **kwargs):
            if cmd[1:4] == ["auth", "token", "--user"]:
                seen["account"] = cmd[4]
                seen["auth_env_has_service_token"] = "GITHUB_TOKEN" in kwargs["env"]
                return Result(0, "nimmdaniel-token\n")
            seen["call_env_token"] = kwargs["env"].get("GH_TOKEN")
            seen["call_has_service_token"] = "GITHUB_TOKEN" in kwargs["env"]
            return Result(0, "[]")

        with patch.dict("os.environ", {"GITHUB_TOKEN": "anderes-konto"}, clear=False), \
             patch("coach_github_write.shutil.which", return_value="gh"), \
             patch("coach_github_write.subprocess.run", side_effect=fake_run):
            write.gh_runner(["issue", "list"], None)
        self.assertEqual(seen["account"], "nimmdaniel")
        self.assertFalse(seen["auth_env_has_service_token"])
        self.assertEqual(seen["call_env_token"], "nimmdaniel-token")
        self.assertFalse(seen["call_has_service_token"])

    def test_route_stays_behind_the_zentrale_owner(self):
        from coach_csuite_runtime import install_routes

        app = FastAPI()
        install_routes(app, runtime=object(), guard=lambda _request: None)
        response = TestClient(app).post("/zentrale/github", json={"action": "list"})
        self.assertIn(response.status_code, (401, 403))


if __name__ == "__main__":
    unittest.main()
