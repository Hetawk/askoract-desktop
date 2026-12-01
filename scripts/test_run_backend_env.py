#!/usr/bin/env python3
"""Unit tests for allowlisted desktop/parent .env loading (no real secrets)."""

from __future__ import annotations

import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from run_backend import (
    load_development_environment,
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


if __name__ == "__main__":
    unittest.main()
