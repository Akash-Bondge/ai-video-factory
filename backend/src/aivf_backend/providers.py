"""Provider adapter interface (Phase 3 design; real providers are added in Phase 4, one at a time).

Every AI service the factory may use (images, video, voice, transcription) is wrapped in an adapter
with the same shape, so the worker, budget checks and cost estimates never depend on one vendor.
See docs/provider-adapters.md for the rules a new adapter must follow.

Only the Dummy adapter exists. It makes no network calls and spends no money.
"""

import time
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any, Protocol


class Capability(StrEnum):
    IMAGE = "image"
    VIDEO = "video"
    VOICE = "voice"
    TRANSCRIPTION = "transcription"


class JobState(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    SUCCEEDED = "succeeded"
    FAILED = "failed"


@dataclass(frozen=True)
class Request:
    """One unit of work. `quantity` is in the billing unit: images, seconds, characters or minutes."""

    capability: Capability
    prompt: str = ""
    negative_prompt: str = ""
    quantity: float = 1
    aspect_ratio: str = "9:16"
    options: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class Estimate:
    """Cost before anything runs. A None unit cost means unknown: block it, never treat it as free."""

    unit_cost_usd: float | None
    quantity: float

    @property
    def total_usd(self) -> float | None:
        return None if self.unit_cost_usd is None else round(self.unit_cost_usd * self.quantity, 4)


@dataclass(frozen=True)
class Status:
    state: JobState
    progress: int = 0
    error: str | None = None


@dataclass(frozen=True)
class Result:
    """Files are written by the adapter into `output_dir` (inside ASSETS_ROOT) and recorded by the worker."""

    files: list[str]
    actual_cost_usd: float | None
    raw: dict[str, Any] = field(default_factory=dict)


class ProviderAdapter(Protocol):
    key: str
    capabilities: frozenset[Capability]

    def estimate(self, request: Request) -> Estimate: ...

    def submit(self, request: Request) -> str:
        """Start the work; return the provider's job reference. Must be safe to retry."""
        ...

    def poll(self, reference: str) -> Status: ...

    def fetch_result(self, reference: str, output_dir: str) -> Result: ...

    def cancel(self, reference: str) -> None: ...


class DummyAdapter:
    """Pretends to generate: completes after `steps` polls. Free and offline."""

    key = "dummy"
    capabilities = frozenset(Capability)

    def __init__(self, unit_cost_usd: float | None = 0.40, steps: int = 3) -> None:
        self.unit_cost_usd = unit_cost_usd
        self.steps = steps
        self._polls: dict[str, int] = {}
        self._cancelled: set[str] = set()

    def estimate(self, request: Request) -> Estimate:
        return Estimate(self.unit_cost_usd, request.quantity)

    def submit(self, request: Request) -> str:
        if request.capability not in self.capabilities:
            raise ValueError(f"dummy cannot do {request.capability}")
        ref = f"dummy-{len(self._polls) + 1}"
        self._polls[ref] = 0
        return ref

    def poll(self, reference: str) -> Status:
        if reference in self._cancelled:
            return Status(JobState.FAILED, error="cancelled")
        self._polls[reference] += 1
        done = self._polls[reference] >= self.steps
        return Status(
            JobState.SUCCEEDED if done else JobState.RUNNING,
            min(100, self._polls[reference] * 100 // self.steps),
        )

    def fetch_result(self, reference: str, output_dir: str) -> Result:
        return Result(
            files=[], actual_cost_usd=self.unit_cost_usd, raw={"reference": reference, "dummy": True}
        )

    def cancel(self, reference: str) -> None:
        self._cancelled.add(reference)


def run_to_completion(
    adapter: ProviderAdapter,
    request: Request,
    output_dir: str,
    progress: Callable[[int], None],
    *,
    interval: float = 1.0,
    sleep: Callable[[float], None] = time.sleep,
    max_polls: int = 10_000,
) -> Result:
    """Submit, poll until done, then fetch. If `progress` raises, the provider job is cancelled."""
    reference = adapter.submit(request)
    try:
        for _ in range(max_polls):
            status = adapter.poll(reference)
            progress(status.progress)
            if status.state is JobState.SUCCEEDED:
                return adapter.fetch_result(reference, output_dir)
            if status.state is JobState.FAILED:
                raise RuntimeError(status.error or "provider reported a failure")
            sleep(interval)
        raise TimeoutError("provider did not finish")
    except BaseException:
        adapter.cancel(reference)
        raise
