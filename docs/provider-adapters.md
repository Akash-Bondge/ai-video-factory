# Provider adapters

**Status:** design (Phase 3c). Only the built-in Dummy adapter exists. Real providers are added in Phase 4, one at a time, each after its own review.

Code: `backend/src/aivf_backend/providers.py` · Tests: `backend/tests/test_providers.py`

## Why

Images, video, voice and transcription may come from different services, and prices and terms change. Each service sits behind the same small interface, so the worker, the budget checks and the cost estimates never depend on a particular vendor. Swapping a provider means writing one adapter, not changing the app.

## The interface

| Method | What it does | Rules |
|---|---|---|
| `capabilities` | Which of image / video / voice / transcription it supports | Fixed per adapter |
| `estimate(request)` | Cost before anything runs | Unknown price → `None`, which blocks; never 0 |
| `submit(request)` | Starts the work and returns the provider's reference | Must be safe to retry (use the job's idempotency key) |
| `poll(reference)` | State and progress | Never blocks for long |
| `fetch_result(reference, output_dir)` | Saves output files inside `ASSETS_ROOT` and reports the actual cost | Files are checked like uploads (type, size, SHA-256) |
| `cancel(reference)` | Stops the provider's job | Called automatically when a job is cancelled or times out |

`run_to_completion()` drives an adapter from the existing worker: it submits, polls, reports progress (the worker turns this into heartbeats) and cancels the provider job if the worker stops it.

## Checklist before connecting a real provider (Phase 4)

1. Review pricing, data use and retention, content licence and commercial use (spec §20). Record the result in `docs/decisions.md`.
2. Add its prices on **Settings → Prices** with the source link and the date checked.
3. Store its API key only in `.env` (never in the database, the browser or git).
4. Write the adapter and its tests with recorded responses. CI never calls the real service.
5. Add a provider row with a monthly limit. Every job still goes through `reserve_budget()` before `submit()`.
6. Owner approval to enable it.
