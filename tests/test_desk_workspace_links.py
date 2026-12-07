"""The Supabase link names each real C-suite workspace and no invented folder."""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SQL = (ROOT / "supabase/migrations/20261130173009_desk_workspace_links.sql").read_text()


class DeskWorkspaceLinksTest(unittest.TestCase):
    def test_every_workspace_is_linked_and_exists(self):
        rows = dict(re.findall(
            r"\('([a-z0-9-]+)', '[a-z0-9-]+', ('workspaces/[a-z0-9-]+'|null)\)",
            SQL,
        ))
        folders = sorted(
            p.name for p in (ROOT / "workspaces").iterdir()
            if (p / "config.json").is_file()
        )
        linked = sorted(
            role for role, workspace in rows.items()
            if workspace == f"'workspaces/{role}'"
        )
        self.assertEqual(linked, folders)
        for role in folders:
            config = json.loads((ROOT / "workspaces" / role / "config.json").read_text())
            self.assertEqual(config["id"], role)
        for role in ("ceo", "cro", "senior-ceo"):
            self.assertEqual(rows[role], "null")
            self.assertFalse((ROOT / "workspaces" / role).exists())

    def test_crm_migration_matches_remote_version_and_config(self):
        crm = (ROOT / "supabase/migrations/20261129110748_crm_clients_anamnesis_notes.sql").read_text()
        config = (ROOT / "supabase/config.toml").read_text()
        self.assertIn("create table public.crm_clients", crm)
        self.assertIn('project_id = "vos"', config)
        self.assertIn("major_version = 17", config)
        self.assertNotIn("[remotes.", config)

    def test_anon_cannot_read_and_payloads_are_absent(self):
        self.assertIn("enable row level security", SQL)
        self.assertIn("revoke all on public.desk_workspace_links from public, anon, authenticated", SQL)
        self.assertIn("private.my_role() = 'coach'", SQL)
        self.assertNotIn("jsonb", SQL)


if __name__ == "__main__":
    unittest.main()
