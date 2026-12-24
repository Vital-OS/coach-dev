import json
import unittest
from unittest.mock import patch

import coach_client_copilot as copilot


class WacliParsingTests(unittest.TestCase):
    def test_phone_normalization_keeps_country_code(self):
        self.assertEqual(copilot._normalize_phone("+43 (660) 123-4567"), "436601234567")
        self.assertEqual(copilot._normalize_phone("0043 660 123 4567"), "436601234567")

    def test_wacli_canonical_message_fields_preserve_both_senders(self):
        sent = copilot._message_parts({
            "Text": "anonymized fixture", "FromMe": True,
            "Timestamp": "2026-12-05T10:00:00Z", "SenderName": "Self",
        })
        received = copilot._message_parts({
            "Text": "another anonymized fixture", "FromMe": False,
            "Timestamp": "2026-12-05T10:01:00Z", "SenderName": "Fixture",
        })
        self.assertEqual(sent["sender"], "Daniel")
        self.assertEqual(received["sender"], "Fixture")
        self.assertEqual(received["when"], "2026-12-05T10:01:00Z")

    def test_chat_lookup_matches_exact_phone_and_excludes_groups(self):
        with patch.object(copilot, "_client_profile", return_value=(None, {
            "name": "Matthias Mayer", "phone": "+43 660 1234567",
        })), patch.object(copilot, "_run_wacli", return_value={"chats": [
            {"jid": "436601234567@s.whatsapp.net", "name": "Matthias"},
            {"jid": "436601234567-123@g.us", "name": "Training Gruppe"},
            {"jid": "436601234567@s.whatsapp.net", "name": "Matthias"},
        ]}):
            matches, matched_by, query = copilot._list_chats("matthias-mayer")
        self.assertEqual(matched_by, "phone")
        self.assertEqual(query, "436601234567")
        self.assertEqual(len(matches), 2)

    def test_phone_under_contact_is_used_like_in_client_json(self):
        with patch.object(copilot, "_client_profile", return_value=(None, {
            "name": "Matthias Mayer", "contact": {"phone": "+43 660 1234567"},
        })), patch.object(copilot, "_run_wacli", return_value={"chats": [
            {"jid": "436601234567@s.whatsapp.net", "name": "Matthias"},
        ]}):
            _matches, matched_by, query = copilot._list_chats("matthias-mayer")
        self.assertEqual(matched_by, "phone")
        self.assertEqual(query, "436601234567")

    def test_missing_phone_requires_manual_chat_selection(self):
        with patch.object(copilot, "_client_profile", return_value=(None, {"name": "Matthias Mayer"})), \
             patch.object(copilot, "_run_wacli", return_value={"chats": [
                 {"jid": "123@s.whatsapp.net", "name": "Matthias"},
             ]}):
            matches, matched_by, _query = copilot._list_chats("matthias-mayer")
        self.assertEqual(matched_by, "manual")
        self.assertEqual(matches[0]["id"], "123@s.whatsapp.net")

    def test_message_fetch_is_read_only_and_respects_after_and_limit(self):
        seen = []

        def fake_run(args):
            seen.extend(args)
            return {"messages": [
                {"timestamp": "2026-12-01T10:00:00Z", "fromMe": True, "text": "Erster"},
                {"timestamp": "2026-12-01T11:00:00Z", "fromMe": False, "text": "Zweiter"},
            ]}

        with patch.object(copilot, "_run_wacli", side_effect=fake_run):
            rows = copilot._read_messages("123@s.whatsapp.net", "2026-12-01T09:00:00Z")
        self.assertIn("--after", seen)
        self.assertIn("2026-12-01T09:00:00Z", seen)
        self.assertIn("100", seen)
        self.assertEqual([row["sender"] for row in rows], ["Daniel", "Klient"])

    def test_raw_chat_is_not_returned_by_draft_endpoint(self):
        raw_chat = "private fixture message"
        with patch.object(copilot, "_client_profile", return_value=(None, {"name": "Fixture"})), \
             patch.object(copilot, "_list_chats", return_value=([{"id": "fixture@s.whatsapp.net"}], "phone", "123")), \
             patch.object(copilot, "_read_messages", return_value=[{"when": "today", "sender": "Klient", "text": raw_chat}]), \
             patch.object(copilot.shutil, "which", return_value="/usr/bin/vibe"), \
             patch("coach_csuite.run_engine", return_value=("## Gesprächsnotiz\nVereinbarung: offen", "vibe")):
            response = copilot.draft(
                "fixture", copilot.DraftBody(chatId="fixture@s.whatsapp.net", engine="vibe"), None,
            )
        payload = json.loads(response.body)
        self.assertFalse(payload["rawChatStored"])
        self.assertNotIn(raw_chat, response.body.decode())
        self.assertEqual(payload["messageCount"], 1)


if __name__ == "__main__":
    unittest.main()
