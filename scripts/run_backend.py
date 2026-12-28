#!/usr/bin/env python3
"""Run the loopback-only development API using server-side desktop env vars.

Loads allowlisted keys from ``desktop/.env`` first, then the parent
``askoract/.env`` for any still-unset names. Never prints secret values.
"""

from __future__ import annotations

import argparse
import os
import base64
import secrets
import signal
import socket
import sys
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))

from spark_tunnel import (  # noqa: E402
    SPARK_TUNNEL_FORWARDS,
    SparkTunnelSupervisor,
    start_spark_tunnel,
    stop_spark_tunnel,
    stop_spark_tunnel_process,
)

__all__ = [
    "SPARK_TUNNEL_FORWARDS",
    "SparkTunnelSupervisor",
    "start_spark_tunnel",
    "stop_spark_tunnel",
    "stop_spark_tunnel_process",
]

DESKTOP_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = DESKTOP_ROOT.parent
ALLOWED_ENV_KEYS = frozenset(
    {
        "DATABASE_URL",
        "QWEN_API_URL",
        "QWEN_API_KEY",
        "QWEN_MODEL",
        "ASKORACT_QWEN_8B_API_URL",
        "ASKORACT_QWEN_32B_API_URL",
        "ASKORACT_SPARK_SSH_TARGET",
        "ASKORACT_ALLOW_EXTERNAL_MODEL",
        "ASKORACT_VISION_API_URL",
        "ASKORACT_VISION_MODEL",
        "ASKORACT_SPARK_VISION_PORT",
        "ASKORACT_IDENTITY_KEY",
        "ASKORACT_REQUIRE_IDENTITY_REVIEW",
    }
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
    ``.env``. The database is the exception: the core repo owns it, so the
    parent ``DATABASE_URL`` wins over a (possibly stale) desktop copy.
    Returns the env files that existed (for diagnostics only).
    """
    desktop = desktop_root or DESKTOP_ROOT
    parent = repo_root or REPO_ROOT
    candidates = [desktop / ".env", parent / ".env"]
    found: list[Path] = []
    if "DATABASE_URL" not in os.environ and (parent / ".env").is_file():
        parent_url = _parse_env_assignments(
            (parent / ".env").read_text(encoding="utf-8")
        ).get("DATABASE_URL", "")
        if parent_url:
            os.environ["DATABASE_URL"] = parent_url
    for path in candidates:
        if path.is_file():
            found.append(path)
            _apply_env_file(path)
    os.environ.setdefault(
        "ASKORACT_QWEN_8B_API_URL", "http://127.0.0.1:18800/v1"
    )
    os.environ.setdefault(
        "ASKORACT_QWEN_32B_API_URL", "http://127.0.0.1:18801/v1"
    )
    os.environ.setdefault("ASKORACT_SPARK_SSH_TARGET", "askoract")
    # Vision is off until the Spark vision service has a port: setting
    # ASKORACT_SPARK_VISION_PORT adds a tunnel forward and points the API at it.
    if os.environ.get("ASKORACT_SPARK_VISION_PORT", "").strip().isdigit():
        os.environ.setdefault(
            "ASKORACT_VISION_API_URL", "http://127.0.0.1:18803/v1"
        )
    return found


EXTERNAL_OPT_IN_VALUES = frozenset({"1", "true", "yes", "on"})


def qwen_config_status() -> dict[str, bool]:
    """Return configured/missing booleans for model feedback (no secrets)."""

    def has(name: str) -> bool:
        return bool(os.environ.get(name, "").strip())

    spark_8b = has("ASKORACT_QWEN_8B_API_URL")
    spark_32b = has("ASKORACT_QWEN_32B_API_URL")
    external_enabled = (
        os.environ.get("ASKORACT_ALLOW_EXTERNAL_MODEL", "").strip().lower()
        in EXTERNAL_OPT_IN_VALUES
        and has("QWEN_API_URL")
        and has("QWEN_API_KEY")
    )
    return {
        "QWEN_API_URL_configured": has("QWEN_API_URL"),
        "QWEN_API_KEY_configured": has("QWEN_API_KEY"),
        "QWEN_MODEL_configured": has("QWEN_MODEL"),
        "ASKORACT_QWEN_8B_API_URL_configured": spark_8b,
        "ASKORACT_QWEN_32B_API_URL_configured": spark_32b,
        "external_model_enabled": external_enabled,
        "qwen_feedback_configured": spark_8b or spark_32b or external_enabled,
        "DATABASE_URL_configured": has("DATABASE_URL"),
    }


IDENTITY_KEY_FILE = Path.home() / ".config" / "askoract" / "identity.key"


def ensure_identity_key(key_file: Path | None = None) -> bool:
    """Make sure the key that encrypts document numbers exists on this computer.

    The key lives in a private file outside the repository and outside the
    database. It is never printed. Returns True when a key is available.
    """
    if os.environ.get("ASKORACT_IDENTITY_KEY", "").strip():
        return True
    path = key_file or IDENTITY_KEY_FILE
    try:
        if not path.is_file():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.touch(mode=0o600, exist_ok=False)
            path.write_text(
                base64.urlsafe_b64encode(secrets.token_bytes(32)).decode("ascii"),
                encoding="ascii",
            )
        os.environ["ASKORACT_IDENTITY_KEY"] = path.read_text(encoding="ascii").strip()
    except OSError:
        return False
    return bool(os.environ["ASKORACT_IDENTITY_KEY"])


def database_endpoint() -> tuple[str, int] | None:
    """Host and port of the configured database. Never returns or logs the URL."""
    try:
        parsed = urlsplit(os.environ.get("DATABASE_URL", "").strip())
        host, port = parsed.hostname, parsed.port or 5432
    except ValueError:
        return None
    return (host, port) if host else None


def wait_for_database(timeout_seconds: float = 12.0) -> bool | None:
    """True/False for reachable/not; None when no database is configured."""
    endpoint = database_endpoint()
    if endpoint is None:
        return None
    deadline = time.monotonic() + timeout_seconds
    while True:
        try:
            with socket.create_connection(endpoint, timeout=1.5):
                return True
        except OSError:
            if time.monotonic() >= deadline:
                return False
            time.sleep(0.5)


def report_database(reachable: bool | None) -> None:
    if reachable is None:
        print("Database: not configured (optional; workflow status is not stored).")
    elif reachable:
        print("Database: reachable.")
    else:
        print(
            "Database: NOT REACHABLE. The AskOrAct database is on the Spark and "
            "is reached through the SSH tunnel (local port 15433). Check that "
            "`ssh askoract` works and that askoract-postgres.service is running "
            "there. Replies still work; workflow status is not stored.",
            file=sys.stderr,
        )


def _raise_keyboard_interrupt(_signum: int, _frame: object) -> None:
    raise KeyboardInterrupt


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
            "ASKORACT_QWEN_8B_API_URL_configured",
            "ASKORACT_QWEN_32B_API_URL_configured",
            "external_model_enabled",
            "DATABASE_URL_configured",
            "qwen_feedback_configured",
        ):
            print(f"{key}={str(status[key]).lower()}")
        return 0 if status["qwen_feedback_configured"] else 1

    sys.path.insert(0, str(REPO_ROOT / "src"))

    if args.migrate:
        from agent.cli import main as cli_main

        # The database is reached through the tunnel, so open it first.
        tunnel = start_spark_tunnel()
        try:
            reachable = wait_for_database()
            report_database(reachable)
            if reachable is False:
                return 1
            return cli_main(["db", "migrate"])
        finally:
            stop_spark_tunnel(tunnel)

    from agent.api.agent_api import serve_agent_api

    runs_root = Path(os.environ.get("ASKORACT_RUNS_ROOT", REPO_ROOT / "runs"))
    # SIGTERM must reach the finally block so the tunnel is closed on exit.
    signal.signal(signal.SIGTERM, _raise_keyboard_interrupt)
    if not ensure_identity_key():
        print(
            "Identity key unavailable: document numbers will not be stored.",
            file=sys.stderr,
        )
    tunnel = start_spark_tunnel()
    threading.Thread(
        target=lambda: report_database(wait_for_database()),
        name="askoract-database-check",
        daemon=True,
    ).start()
    try:
        serve_agent_api(runs_root, host="127.0.0.1", port=args.port)
    except KeyboardInterrupt:
        pass
    finally:
        stop_spark_tunnel(tunnel)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
