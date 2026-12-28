#!/usr/bin/env python3
"""Unit tests for allowlisted desktop/parent .env loading (no real secrets)."""

from __future__ import annotations

import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from run_backend import (
    database_endpoint,
    ensure_identity_key,
    load_development_environment,
    report_database,
    wait_for_database,
    qwen_config_status,
)


class RunBackendEnvTests(unittest.TestCase):
    def test_loads_desktop_then_parent_without_overriding_process_env(self) -> None:
        with TemporaryDirectory() as temp_dir:
            desktop = Path(temp_dir) / "desktop"
            parent = Path(temp_dir)
            desktop.mkdir()
            (desktop / ".env").write_text(
                "QWEN_API_URL=https://desktop.example/v1\n"
                "QWEN_API_KEY=desktop-key\n"
                "QWEN_MODEL=desktop-model\n",
                encoding="utf-8",
            )
            (parent / ".env").write_text(
                "QWEN_API_URL=https://parent.example/v1\n"
                "QWEN_API_KEY=parent-key\n"
                "DATABASE_URL=postgresql://parent/db\n",
                encoding="utf-8",
            )

            with patch.dict(os.environ, {}, clear=True):
                os.environ["QWEN_MODEL"] = "already-set"
                found = load_development_environment(
                    desktop_root=desktop, repo_root=parent
                )
                self.assertEqual(found, [desktop / ".env", parent / ".env"])
                self.assertEqual(
                    os.environ["QWEN_API_URL"], "https://desktop.example/v1"
                )
                self.assertEqual(os.environ["QWEN_API_KEY"], "desktop-key")
                self.assertEqual(os.environ["QWEN_MODEL"], "already-set")
                self.assertEqual(
                    os.environ["DATABASE_URL"], "postgresql://parent/db"
                )
                status = qwen_config_status()
                self.assertTrue(status["qwen_feedback_configured"])
                self.assertTrue(status["QWEN_API_URL_configured"])
                self.assertTrue(status["QWEN_API_KEY_configured"])
                self.assertTrue(status["QWEN_MODEL_configured"])
                self.assertTrue(status["DATABASE_URL_configured"])
                for value in status.values():
                    self.assertIsInstance(value, bool)

    def test_parent_fills_missing_desktop_keys(self) -> None:
        with TemporaryDirectory() as temp_dir:
            desktop = Path(temp_dir) / "desktop"
            parent = Path(temp_dir)
            desktop.mkdir()
            (desktop / ".env").write_text(
                "DATABASE_URL=postgresql://desktop/db\n",
                encoding="utf-8",
            )
            (parent / ".env").write_text(
                "QWEN_API_URL=https://parent.example/v1\n"
                "QWEN_API_KEY=parent-key\n",
                encoding="utf-8",
            )

            with patch.dict(os.environ, {}, clear=True):
                load_development_environment(
                    desktop_root=desktop, repo_root=parent
                )
                self.assertEqual(
                    os.environ["QWEN_API_URL"], "https://parent.example/v1"
                )
                self.assertEqual(os.environ["QWEN_API_KEY"], "parent-key")
                self.assertEqual(
                    os.environ["DATABASE_URL"], "postgresql://desktop/db"
                )
                self.assertTrue(qwen_config_status()["qwen_feedback_configured"])

    def test_parent_database_setting_wins_over_a_stale_desktop_copy(self) -> None:
        with TemporaryDirectory() as temp_dir:
            desktop = Path(temp_dir) / "desktop"
            parent = Path(temp_dir)
            desktop.mkdir()
            (desktop / ".env").write_text(
                "DATABASE_URL=postgresql://old-host/db\n", encoding="utf-8"
            )
            (parent / ".env").write_text(
                "DATABASE_URL=postgresql://127.0.0.1:15433/db\n",
                encoding="utf-8",
            )
            with patch.dict(os.environ, {}, clear=True):
                load_development_environment(
                    desktop_root=desktop, repo_root=parent
                )
                self.assertEqual(database_endpoint(), ("127.0.0.1", 15433))
            with patch.dict(
                os.environ, {"DATABASE_URL": "postgresql://process/db"}, clear=True
            ):
                load_development_environment(
                    desktop_root=desktop, repo_root=parent
                )
                self.assertEqual(database_endpoint(), ("process", 5432))

    def test_database_check_reports_without_showing_the_url(self) -> None:
        import contextlib
        import io
        import socket

        with patch.dict(os.environ, {}, clear=True):
            self.assertIsNone(wait_for_database(timeout_seconds=0))
        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        port = listener.getsockname()[1]
        marker = "not-a-real-credential"
        # Built from parts so no credential-shaped URL sits in the source.
        url = "postgresql://" + "app" + ":" + marker + f"@127.0.0.1:{port}/askoract"
        try:
            with patch.dict(os.environ, {"DATABASE_URL": url}, clear=True):
                self.assertTrue(wait_for_database(timeout_seconds=1))
        finally:
            listener.close()
        with patch.dict(os.environ, {"DATABASE_URL": url}, clear=True):
            self.assertFalse(wait_for_database(timeout_seconds=0))
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            report_database(False)
            report_database(True)
            report_database(None)
        text = out.getvalue() + err.getvalue()
        self.assertIn("NOT REACHABLE", text)
        self.assertNotIn(marker, text)
        self.assertNotIn("postgresql://", text)

    def test_identity_key_is_created_once_in_a_private_file(self) -> None:
        import base64
        import stat

        with TemporaryDirectory() as temp_dir:
            key_file = Path(temp_dir) / "nested" / "identity.key"
            with patch.dict(os.environ, {}, clear=True):
                self.assertTrue(ensure_identity_key(key_file))
                first = os.environ["ASKORACT_IDENTITY_KEY"]
            self.assertEqual(len(base64.urlsafe_b64decode(first)), 32)
            if os.name != "nt":
                self.assertEqual(stat.S_IMODE(key_file.stat().st_mode), 0o600)
            with patch.dict(os.environ, {}, clear=True):
                self.assertTrue(ensure_identity_key(key_file))
                self.assertEqual(os.environ["ASKORACT_IDENTITY_KEY"], first)


if __name__ == "__main__":
    unittest.main()
