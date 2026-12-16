import pytest

from aivf_backend.providers import Capability, DummyAdapter, JobState, Request, run_to_completion


def test_unknown_price_is_never_free() -> None:
    est = DummyAdapter(unit_cost_usd=None).estimate(Request(Capability.IMAGE, quantity=4))
    assert est.total_usd is None


def test_estimate_multiplies_quantity() -> None:
    assert DummyAdapter(unit_cost_usd=0.04).estimate(Request(Capability.VIDEO, quantity=8)).total_usd == 0.32


def test_run_to_completion_reports_progress_and_returns_result() -> None:
    seen: list[int] = []
    result = run_to_completion(
        DummyAdapter(steps=3), Request(Capability.IMAGE), "out", seen.append, sleep=lambda _: None
    )
    assert seen == [33, 66, 100]
    assert result.raw["dummy"] is True


def test_stopping_cancels_the_provider_job() -> None:
    adapter = DummyAdapter(steps=5)

    def stop(pct: int) -> None:
        if pct > 30:
            raise KeyboardInterrupt

    with pytest.raises(KeyboardInterrupt):
        run_to_completion(adapter, Request(Capability.VOICE), "out", stop, sleep=lambda _: None)
    assert adapter.poll("dummy-1").state is JobState.FAILED
