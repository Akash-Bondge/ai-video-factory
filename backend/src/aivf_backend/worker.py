"""Background job worker (D-007).

Claims jobs from Postgres through security-definer functions, holds budget before any paid step,
heartbeats a lease so a crashed worker's job is recovered, and supports cancel, retry and timeouts.
Run with: pnpm dev:worker
"""

import logging
import os
import signal
import socket
import time
import uuid
from collections.abc import Callable
from typing import Any, Protocol

import httpx

from .config import Settings, get_settings

log = logging.getLogger("aivf.worker")
LEASE_SECONDS = 30
IDLE_SLEEP = 2.0


class JobCancelled(Exception):
    pass


class JobTimedOut(Exception):
    pass


Progress = Callable[[int], None]


class Provider(Protocol):
    def run(self, job: dict[str, Any], progress: Progress) -> dict[str, Any]: ...


class DummyProvider:
    """No network calls, no real cost.

    Payload: seconds (1-600); fail_attempts makes the first N attempts fail (to test retries).
    """

    def __init__(self, sleep: Callable[[float], None] = time.sleep) -> None:
        self.sleep = sleep

    def run(self, job: dict[str, Any], progress: Progress) -> dict[str, Any]:
        payload = job.get("payload") or {}
        seconds = max(1, min(600, int(payload.get("seconds", 10))))
        if job["attempts"] <= int(payload.get("fail_attempts", 0)):
            progress(30)
            raise RuntimeError(f"Simulated failure on attempt {job['attempts']}")
        for step in range(seconds):
            self.sleep(1)
            progress(int((step + 1) * 100 / seconds))
        return {"message": "Dummy output created", "seconds": seconds, "attempt": job["attempts"]}


PROVIDERS: dict[str, Provider] = {"dummy": DummyProvider()}


class Rpc:
    def __init__(self, settings: Settings, client: httpx.Client) -> None:
        key = settings.supabase_secret_key.get_secret_value()
        if not key:
            raise SystemExit("SUPABASE_SECRET_KEY is not set; the worker needs it")
        self.base = f"{settings.supabase_url.rstrip('/')}/rest/v1"
        self.headers = {"apikey": key, "Authorization": f"Bearer {key}"}
        self.client = client

    def call(self, fn: str, **args: Any) -> Any:
        resp = self.client.post(f"{self.base}/rpc/{fn}", json=args, headers=self.headers)
        if resp.status_code >= 400:
            raise RuntimeError(f"{fn} failed ({resp.status_code}): {resp.json().get('message', '')}")
        return resp.json() if resp.content else None

    def provider_key(self, provider_id: str) -> str | None:
        resp = self.client.get(
            f"{self.base}/providers",
            params={"select": "key", "id": f"eq.{provider_id}"},
            headers=self.headers,
        )
        rows = resp.json() if resp.status_code == 200 else []
        return rows[0]["key"] if rows else None


class Worker:
    def __init__(
        self, rpc: Rpc, providers: dict[str, Provider] | None = None, worker_id: str | None = None
    ) -> None:
        self.rpc = rpc
        self.providers = providers or PROVIDERS
        self.id = worker_id or f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4().hex[:6]}"
        self.stopping = False

    def run_once(self) -> bool:
        """Process at most one job. Returns False when the queue was empty."""
        claimed = self.rpc.call("claim_job", p_worker=self.id, p_lease_seconds=LEASE_SECONDS)
        if not claimed:
            return False
        job = claimed[0]
        log.info("claimed job %s (%s), attempt %s", job["id"], job["kind"], job["attempts"])
        if not self.rpc.call("reserve_job_budget", p_job=job["id"], p_worker=self.id):
            log.warning("job %s blocked by budget", job["id"])
            return True

        provider = self.providers.get(self.rpc.provider_key(job["provider_id"]) or "")
        started = time.monotonic()
        last_beat = 0.0

        def progress(pct: int) -> None:
            nonlocal last_beat
            if time.monotonic() - started > job["timeout_seconds"]:
                raise JobTimedOut(f"Timed out after {job['timeout_seconds']} s")
            if time.monotonic() - last_beat >= 1 or pct >= 100:
                last_beat = time.monotonic()
                if self.rpc.call(
                    "heartbeat_job",
                    p_job=job["id"],
                    p_worker=self.id,
                    p_progress=pct,
                    p_lease_seconds=LEASE_SECONDS,
                ):
                    raise JobCancelled

        try:
            if provider is None:
                raise RuntimeError("No adapter for this provider")
            result = provider.run(job, progress)
            outcome = self.rpc.call(
                "finish_job", p_job=job["id"], p_worker=self.id, p_outcome="succeeded", p_result=result
            )
        except JobCancelled:
            outcome = self.rpc.call("finish_job", p_job=job["id"], p_worker=self.id, p_outcome="cancelled")
        except Exception as exc:  # noqa: BLE001 - every failure is recorded on the job and retried
            outcome = self.rpc.call(
                "finish_job", p_job=job["id"], p_worker=self.id, p_outcome="failed", p_error=str(exc)[:500]
            )
        log.info("job %s -> %s", job["id"], outcome)
        return True

    def run_forever(self) -> None:
        log.info("worker %s started", self.id)
        while not self.stopping:
            try:
                if not self.run_once():
                    time.sleep(IDLE_SLEEP)
            except httpx.HTTPError as exc:
                log.warning("database unreachable (%s); retrying", type(exc).__name__)
                time.sleep(5)
        log.info("worker stopped")


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    with httpx.Client(timeout=15) as client:
        worker = Worker(Rpc(get_settings(), client))

        def stop(*_: object) -> None:
            log.info("stopping after the current job…")
            worker.stopping = True

        signal.signal(signal.SIGTERM, stop)
        signal.signal(signal.SIGINT, stop)
        worker.run_forever()


if __name__ == "__main__":
    main()
