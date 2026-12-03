#!/usr/bin/env python3
"""Run the loopback-only development API using server-side desktop env vars.

Loads allowlisted keys from ``desktop/.env`` first, then the parent
``askoract/.env`` for any still-unset names. Never prints secret values.
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
import subprocess
import threading
from pathlib import Path
from collections.abc import Callable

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
    }
)
SPARK_TUNNEL_FORWARDS = (
    ("18800", "18914"),
    ("18801", "18915"),
    ("18802", "18916"),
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
    os.environ.setdefault(
        "ASKORACT_QWEN_8B_API_URL", "http://127.0.0.1:18800/v1"
    )
    os.environ.setdefault(
        "ASKORACT_QWEN_32B_API_URL", "http://127.0.0.1:18801/v1"
    )
    os.environ.setdefault("ASKORACT_SPARK_SSH_TARGET", "askoract")
    return found


def qwen_config_status() -> dict[str, bool]:
    """Return configured/missing booleans for Qwen demo feedback (no secrets)."""
    url_configured = bool(os.environ.get("QWEN_API_URL", "").strip())
    key_configured = bool(os.environ.get("QWEN_API_KEY", "").strip())
    model_configured = bool(os.environ.get("QWEN_MODEL", "").strip())
    spark_8b_configured = bool(
        os.environ.get("ASKORACT_QWEN_8B_API_URL", "").strip()
    )
    spark_32b_configured = bool(
        os.environ.get("ASKORACT_QWEN_32B_API_URL", "").strip()
    )
    return {
        "QWEN_API_URL_configured": url_configured,
        "QWEN_API_KEY_configured": key_configured,
        "QWEN_MODEL_configured": model_configured,
        "ASKORACT_QWEN_8B_API_URL_configured": spark_8b_configured,
        "ASKORACT_QWEN_32B_API_URL_configured": spark_32b_configured,
        "qwen_feedback_configured": (
            spark_8b_configured
            or spark_32b_configured
            or (url_configured and key_configured)
        ),
        "DATABASE_URL_configured": bool(os.environ.get("DATABASE_URL", "").strip()),
    }


class SparkTunnelSupervisor:
    def __init__(
        self,
        command: list[str],
        *,
        popen: Callable[..., subprocess.Popen[bytes]] = subprocess.Popen,
        retry_initial_seconds: float = 1,
        retry_max_seconds: float = 30,
    ) -> None:
        self._command = command
        self._popen = popen
        self._retry_initial_seconds = retry_initial_seconds
        self._retry_max_seconds = retry_max_seconds
        self._stop_event = threading.Event()
        self._process_lock = threading.Lock()
        self._process: subprocess.Popen[bytes] | None = None
        self._thread: threading.Thread | None = None

    def start(self) -> SparkTunnelSupervisor:
        self._thread = threading.Thread(
            target=self._run,
            name="askoract-spark-tunnel",
            daemon=True,
        )
        self._thread.start()
        return self

    def _run(self) -> None:
        retry_delay = self._retry_initial_seconds
        while not self._stop_event.is_set():
            try:
                process = self._popen(
                    self._command,
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    start_new_session=True,
                )
            except OSError as error:
                print(
                    f"Spark model tunnel unavailable: {error.__class__.__name__}; retrying.",
                    file=sys.stderr,
                )
                process = None

            if process is not None:
                if self._stop_event.wait(0.2):
                    stop_spark_tunnel_process(process)
                    return
                if process.poll() is None:
                    with self._process_lock:
                        self._process = process
                    print("Spark model tunnel started on loopback ports 18800–18802.")
                    while not self._stop_event.wait(0.5) and process.poll() is None:
                        pass
                    with self._process_lock:
                        if self._process is process:
                            self._process = None
                    if self._stop_event.is_set():
                        stop_spark_tunnel_process(process)
                        return
                    print("Spark model tunnel disconnected; retrying.", file=sys.stderr)
                else:
                    print(
                        "Spark model tunnel could not be established; retrying.",
                        file=sys.stderr,
                    )

            if self._stop_event.wait(retry_delay):
                return
            retry_delay = min(retry_delay * 2, self._retry_max_seconds)

    def stop(self) -> None:
        self._stop_event.set()
        with self._process_lock:
            process = self._process
        stop_spark_tunnel_process(process)
        if self._thread is not None:
            self._thread.join(timeout=5)


def start_spark_tunnel() -> SparkTunnelSupervisor | None:
    target = os.environ.get("ASKORACT_SPARK_SSH_TARGET", "").strip()
    if not target:
        return None
    ssh = shutil.which("ssh")
    if not ssh:
        print("Spark model tunnel unavailable: ssh executable not found.", file=sys.stderr)
        return None

    command = [
        ssh,
        "-N",
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=5",
        "-o",
        "ExitOnForwardFailure=yes",
        "-o",
        "ServerAliveInterval=15",
        "-o",
        "ServerAliveCountMax=3",
    ]
    for local_port, remote_port in SPARK_TUNNEL_FORWARDS:
        command.extend(
            ["-L", f"127.0.0.1:{local_port}:127.0.0.1:{remote_port}"]
        )
    command.append(target)
    return SparkTunnelSupervisor(command).start()


def stop_spark_tunnel_process(process: subprocess.Popen[bytes] | None) -> None:
    if process is None or process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)


def stop_spark_tunnel(
    supervisor: SparkTunnelSupervisor | None,
) -> None:
    if supervisor is not None:
        supervisor.stop()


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
    tunnel = start_spark_tunnel()
    try:
        serve_agent_api(runs_root, host="127.0.0.1", port=args.port)
    finally:
        stop_spark_tunnel(tunnel)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
