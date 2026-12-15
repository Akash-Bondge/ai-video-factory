from typing import Any

from aivf_backend.worker import DummyProvider, Worker


class FakeRpc:
    """Mimics the database job functions closely enough to exercise the worker's control flow."""

    def __init__(
        self, job: dict[str, Any] | None, budget_ok: bool = True, cancel_after: int | None = None
    ) -> None:
        self.job = job
        self.budget_ok = budget_ok
        self.cancel_after = cancel_after
        self.beats = 0
        self.calls: list[tuple[str, dict[str, Any]]] = []

    def call(self, fn: str, **args: Any) -> Any:
        self.calls.append((fn, args))
        if fn == "claim_job":
            job, self.job = self.job, None
            return [job] if job else []
        if fn == "reserve_job_budget":
            return self.budget_ok
        if fn == "heartbeat_job":
            self.beats += 1
            return self.cancel_after is not None and self.beats >= self.cancel_after
        if fn == "finish_job":
            return args["p_outcome"]
        raise AssertionError(fn)

    def provider_key(self, provider_id: str) -> str:
        return "dummy"

    def outcome(self) -> dict[str, Any]:
        return next(a for f, a in self.calls if f == "finish_job")


def job(**payload: Any) -> dict[str, Any]:
    return {
        "id": "j1",
        "kind": "dummy.render",
        "attempts": 1,
        "timeout_seconds": 600,
        "provider_id": "p",
        "payload": payload,
    }


def worker(rpc: FakeRpc) -> Worker:
    return Worker(rpc, {"dummy": DummyProvider(sleep=lambda _s: None)}, worker_id="test")  # type: ignore[arg-type]


def test_empty_queue() -> None:
    assert worker(FakeRpc(None)).run_once() is False


def test_job_succeeds_with_result() -> None:
    rpc = FakeRpc(job(seconds=3))
    assert worker(rpc).run_once()
    assert rpc.outcome()["p_outcome"] == "succeeded" and rpc.outcome()["p_result"]["seconds"] == 3


def test_blocked_by_budget_never_runs() -> None:
    rpc = FakeRpc(job(), budget_ok=False)
    worker(rpc).run_once()
    assert [f for f, _ in rpc.calls] == ["claim_job", "reserve_job_budget"]


def test_failure_is_reported_for_retry() -> None:
    rpc = FakeRpc(job(fail_attempts=1))
    worker(rpc).run_once()
    assert rpc.outcome()["p_outcome"] == "failed" and "Simulated failure" in rpc.outcome()["p_error"]


def test_cancel_requested_stops_the_job() -> None:
    rpc = FakeRpc(job(seconds=50), cancel_after=1)
    worker(rpc).run_once()
    assert rpc.outcome()["p_outcome"] == "cancelled" and rpc.beats == 1


def test_timeout_fails_the_attempt() -> None:
    j = job(seconds=5)
    j["timeout_seconds"] = -1
    rpc = FakeRpc(j)
    worker(rpc).run_once()
    assert rpc.outcome()["p_outcome"] == "failed" and "Timed out" in rpc.outcome()["p_error"]
