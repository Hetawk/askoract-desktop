#!/usr/bin/env python3
"""Run the loopback-only development API using server-side desktop env vars."""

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


def load_development_environment() -> None:
    env_file = DESKTOP_ROOT / ".env"
    if not env_file.is_file():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        key, separator, value = stripped.partition("=")
        if not separator:
            continue
        key = key.strip()
        if key.startswith("export "):
            key = key.removeprefix("export ").strip()
        if key not in ALLOWED_ENV_KEYS or key in os.environ:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", maxsplit=1)[0].rstrip()
        os.environ[key] = value


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument(
        "--migrate",
        action="store_true",
        help="apply pending PostgreSQL metadata migrations and exit",
    )
    args = parser.parse_args()
    load_development_environment()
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
