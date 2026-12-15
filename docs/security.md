# Security review — Phase 1

Spec §13. Reviewed at checkpoint 1d (2026-12-16). Each control has an automated test, unless the "Test" column says otherwise.

| Area | Control | Test |
|---|---|---|
| Login | Email + password via Supabase Auth; public sign-up disabled in Supabase **and** blocked by a database trigger once one account exists | pgTAP 01 (new-account lock) |
| Sessions | Every page and route checks the session on the server (`proxy.ts` + dashboard layout); logged-out requests are redirected | Manual check (307 to /login) |
| Login activity | Successful logins are written to the activity log; failed attempts are in Supabase Auth's own log | pgTAP 03 |
| Workspace isolation | Row Level Security on every table; workspace ids are copied from the parent record by triggers, never trusted from the browser | pgTAP 01–03 ("other user sees nothing") |
| Least privilege | Every table REVOKEs all, then GRANTs exact columns. Visitors (anon) have no access. Worker/budget functions can only be called with the secret key | pgTAP 01, 03; cloud check (anon gets 401) |
| Immutability | Versions, approvals, licences, usage records, job logs, backup runs and the audit log are append-only; projects, characters, scenes and other main records are archived, never deleted | pgTAP 02, 03 |
| Budget | `reserve_budget()` checks monthly, provider, project and per-video limits under a row lock. Unknown costs are blocked until manually approved; limits start at $0; limit changes need confirmation and are audited | pgTAP 03, backend tests |
| Secrets | No `NEXT_PUBLIC_` variables; keys stay on the server (`.env`, mode 600, git-ignored). The production build is checked for keys. gitleaks scans the full history in CI; GitHub secret scanning and push protection are on | CI |
| Tokens in the browser | The upload and delete buttons use the user's own short-lived session token (the same one the Supabase session cookie holds). No other credential reaches the browser | Review |
| Backend API | Tokens are verified by Supabase on every request (60 s cache by token hash). CORS allows only http://localhost:3100. Bound to 127.0.0.1 | Backend tests |
| File uploads | Type detected from content (magic bytes + ffprobe), never from the name or the browser's claim. Per-type size limits; server-generated names; paths confined to `ASSETS_ROOT` (traversal and symlink escapes refused); never overwrites; SHA-256 recorded | Backend tests |
| File deletion | Only through the backend, after the owner types the file's title; the record and its history are kept as "deleted" | pgTAP 03, backend tests |
| Headers | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, no `X-Powered-By`; pages are noindex | Manual check |
| Logs | Errors and the audit log never contain tokens, keys or passwords. Scripts never print secrets | Review |
| Dependencies | `pnpm audit` in CI; Dependabot alerts on; PyJWT/cryptography removed (D-014) | CI |
| Network exposure | Everything listens on localhost only; nothing is exposed to the internet (spec §8 Mac limitations) | Review |

## Known limits (accepted for a single-owner local app)

- The free Supabase project pauses after 7 days without use; it resumes from the dashboard.
- Backups are on the same disk as the data until an external drive is available (see backup-and-restore.md).
- The local app works only while the Mac is awake; jobs resume after sleep thanks to leases.
