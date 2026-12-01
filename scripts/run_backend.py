#!/usr/bin/env python3
"""Run the loopback-only development API using server-side desktop env vars.

Loads allowlisted keys from ``desktop/.env`` first, then the parent
``askoract/.env`` for any still-unset names. Never prints secret values.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

DESKTOP_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = DESKTOP_ROOT.parent
ALLOWED_ENV_KEYS = frozenset(
    {"DATABASE_URL", "QWEN_API_URL", "QWEN_API_KEY", "QWEN_MODEL"}
)


def _parse_env_assignments(text: str) -> dict[str, str]:
    assignments: dict[str, str] = {}
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        key, separator, value = stripped.partition("=")
        if not separator:
            continue
        key = key.strip()
        if key.startswith("export "):
            key = key.removeprefix("export ").strip()
        if key not in ALLOWED_ENV_KEYS:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", maxsplit=1)[0].rstrip()
        assignments[key] = value
    return assignments


def _apply_env_file(env_file: Path) -> None:
    if not env_file.is_file():
        return
    for key, value in _parse_env_assignments(
        env_file.read_text(encoding="utf-8")
    ).items():
        if key in os.environ:
            continue
        os.environ[key] = value


def load_development_environment(
    *,
    desktop_root: Path | None = None,
    repo_root: Path | None = None,
) -> list[Path]:
    """Load allowlisted keys without overriding the process environment.

    Preference order: existing ``os.environ`` → ``desktop/.env`` → parent
    ``.env``. Returns the env files that existed (for diagnostics only).
    """
    desktop = desktop_root or DESKTOP_ROOT
    parent = repo_root or REPO_ROOT
    candidates = [desktop / ".env", parent / ".env"]
    found: list[Path] = []
    for path in candidates:
        if path.is_file():
            found.append(path)
            _apply_env_file(path)
    return found


def qwen_config_status() -> dict[str, bool]:
    """Return configured/missing booleans for Qwen demo feedback (no secrets)."""
    url_configured = bool(os.environ.get("QWEN_API_URL", "").strip())
    key_configured = bool(os.environ.get("QWEN_API_KEY", "").strip())
    model_configured = bool(os.environ.get("QWEN_MODEL", "").strip())
    return {
        "QWEN_API_URL_configured": url_configured,
        "QWEN_API_KEY_configured": key_configured,
        "QWEN_MODEL_configured": model_configured,
        "qwen_feedback_configured": url_configured and key_configured,
        "DATABASE_URL_configured": bool(os.environ.get("DATABASE_URL", "").strip()),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument(
        "--migrate",
        action="store_true",
        help="apply pending PostgreSQL metadata migrations and exit",
    )
    parser.add_argument(
        "--check-config",
        action="store_true",
        help=(
            "load desktop/parent .env (allowlisted names only) and print "
            "configured=true/false booleans; never print secret values"
        ),
    )
    args = parser.parse_args()
    load_development_environment()

    if args.check_config:
        status = qwen_config_status()
        for key in (
            "QWEN_API_URL_configured",
            "QWEN_API_KEY_configured",
            "QWEN_MODEL_configured",
            "DATABASE_URL_configured",
            "qwen_feedback_configured",
        ):
            print(f"{key}={str(status[key]).lower()}")
        return 0 if status["qwen_feedback_configured"] else 1

    sys.path.insert(0, str(REPO_ROOT / "src"))

    if args.migrate:
        from agent.cli import main as cli_main

        return cli_main(["db", "migrate"])

    from agent.api.agent_api import serve_agent_api

    runs_root = Path(os.environ.get("ASKORACT_RUNS_ROOT", REPO_ROOT / "runs"))
    serve_agent_api(runs_root, host="127.0.0.1", port=args.port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
