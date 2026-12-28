#!/usr/bin/env python3
"""SSH tunnel from loopback ports to the Spark: models (18800-18802) and the
AskOrAct database (15433).

The tunnel only forwards ports. It never starts or stops a model service on
the Spark; those are on demand and managed with ops/spark-models/manage-qwen.sh.
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
import threading
from collections.abc import Callable

SPARK_TUNNEL_FORWARDS = (
    ("18800", "18914"),
    ("18801", "18915"),
    ("18802", "18916"),
    # AskOrAct PostgreSQL on the Spark (loopback there, loopback here).
    ("15433", "5433"),
)
DATABASE_LOCAL_PORT = 15433


def local_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    """True when something already listens on the port (for example another tunnel)."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.settimeout(0.5)
        return probe.connect_ex((host, port)) == 0
VISION_LOCAL_PORT = "18803"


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
                    print("Spark tunnel started (models 18800–18802, database 15433).")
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
    forwards = list(SPARK_TUNNEL_FORWARDS)
    vision_port = os.environ.get("ASKORACT_SPARK_VISION_PORT", "").strip()
    if vision_port.isdigit():
        forwards.append((VISION_LOCAL_PORT, vision_port))
    for local_port, remote_port in forwards:
        if local_port_in_use(int(local_port)):
            # One busy port must not stop the other forwards from opening.
            print(
                f"Port {local_port} is already open on this computer (another "
                "tunnel?); reusing it and not forwarding it again."
            )
            continue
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
