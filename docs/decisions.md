# Decision Log

Decisions that change or clarify the [v3 requirements](requirements-v3.md). Newest last. Each entry records what was decided, why, and who approved it.

---

## D-001 — Phase 0 environment findings (2026-12-14)

- **Machine:** MacBook Pro 16" 2019 (MacBookPro16,1), Intel Core i7-9750H (6 cores), 16 GB RAM, AMD Radeon Pro 5300M 4 GB + Intel UHD 630, macOS 26.7.1.
- **Disk:** ~392 GB free on the internal 500 GB SSD. No external drive. Time Machine not configured.
- **Installed:** Node 24, npm 11, pnpm 10, Git 2.50, GitHub CLI, Claude Code, Ollama (llama3.2), Xcode Command Line Tools, system Python 3.9.6.
- **Missing:** Homebrew, FFmpeg, Docker runtime, Supabase CLI, modern Python.
- **Consequence:** Intel Mac with no CUDA and no Apple Silicon. Local video and image generation are not practical, so hosted providers will be needed from Phase 4. Whisper, local TTS and FFmpeg run on CPU.

## D-002 — Edits to the v3 roadmap (approved 2026-12-14)

1. **New step: "Reference Analysis & Provider Selection"**, between Phase 3 and Phase 4. Analyse the reference videos, draft the Style Profile, test 2–3 candidate providers on one sample scene, then choose on quality, cost and licence terms.
2. **Phase 2 is manual only.** Ideas, research records, scripts and scene breakdown are typed and edited by hand. No AI text model is connected in Phase 2. (The "Phase 2's AI-assisted integrations" wording in v3 §18 refers to a later, separately approved step.)
3. *(Superseded by D-009: Supabase Cloud, not local Docker.)* **Rule 8 is clarified** as: no AI or paid API calls, and no external calls made by the application during the foundation phase. Phase 1 runs against **local Supabase in Docker**, so login works offline and nothing leaves the Mac.
4. **Phase 1 is split into checkpoints** 1a–1d (see [phase-1-plan.md](phase-1-plan.md)). Each checkpoint ends with a short demo and a status report.
5. **Storyboards and style profiles in Phase 1 are manual basics.** Phase 3 adds production detail.
6. **Storage warnings:** warning below 50 GB free, critical below 20 GB free (configurable).

## D-003 — Container runtime: ~~Colima~~ ~~Docker Desktop~~ none (superseded by D-009)

*Originally:* Colima with the Docker CLI, installed through Homebrew. *Superseded by D-008:* Homebrew no longer installs on Intel Macs, and Colima/Lima without a package manager means extra moving parts.

Use **Docker Desktop for Mac (Intel chip)**, which bundles the Docker CLI, to run local Supabase. Free for personal use. Memory capped at 4 GB in its settings to protect the 16 GB of RAM. Project code doesn't depend on which Docker runtime is used.

## D-004 — Python toolchain: uv + Python 3.12 (approved with Phase 1)

The system Python (3.9.6) stays untouched. `uv` manages a project-local Python 3.12 and the virtual environment.

## D-005 — Public GitHub repository (approved 2026-12-14)

**Overrides v3 §16 ("Use a private GitHub repository").** The repository `Akash-Bondge/ai-video-factory` will be public.

Mitigations, all mandatory:
- A strict `.gitignore` covering secrets, media, generated assets, backups and dumps.
- GitHub secret scanning and push protection enabled on the repository.
- Only `.env.example` with placeholder values is committed.
- Creative content (scripts, prompts, style profiles, characters) lives in the database and the asset folder, never in the repo.
- Staged files are checked before every push.

The repository can be made private at any time in GitHub settings.

## D-006 — Accounts and identity (2026-12-14)

All services (GitHub, Supabase, Google AI Studio, Google Cloud, Figma, YouTube) use the owner's personal accounts, kept apart from the work identity on this Mac. Git commits in this repo use the personal GitHub noreply address, set per repository rather than globally.

## D-007 — Background jobs in Postgres (proposed with Phase 1 plan)

Jobs are stored in a Postgres `jobs` table and claimed by a single Python worker using `SELECT … FOR UPDATE SKIP LOCKED`, with a lease/heartbeat for crash recovery and an idempotency key to prevent duplicates. No Redis, Celery or other broker. This keeps the system to one durable store that is already backed up.

## D-008 — No package manager; official installers (approved 2026-12-14)

Homebrew 7.0 (September 2026) moved Intel Macs to its lowest support tier, and its installer refuses to run on this Mac. Homebrew plans to drop Intel completely in September 2027. MacPorts still works but often compiles from source on Intel with macOS 26.

The roadmap is unchanged; only the installation method changes:

| Tool | Source | Location |
|---|---|---|
| Docker Desktop (Intel) | docker.com installer, run by the owner | /Applications |
| uv | Astral's official standalone installer | `~/.local/bin` (no admin rights) |
| Python 3.12 | `uv python install` | uv-managed, system Python untouched |
| Supabase CLI | npm package `supabase` as a project dev dependency | `node_modules/` (project only) |
| FFmpeg | To be decided at checkpoint 1b (an official ffmpeg.org-linked Intel build) | `~/.local/bin` |

macOS 26 is the last macOS for Intel Macs. The application doesn't depend on the hardware: moving to a newer Mac later means reinstalling the tools, not changing the code.

## D-009 — No Docker; Supabase Cloud for database and login (approved 2026-12-14)

Docker Desktop could not be installed on this Mac (reported as not supported; the laptop is company-managed). **Docker and all container-based services are removed from local development.** This supersedes D-002 item 3 and D-003.

- **Database and authentication:** a free **Supabase Cloud** project (development), on the owner's personal account. Region nearest to India (Mumbai) for lower latency.
- **Runs on the Mac:** Next.js app, FastAPI backend, Python worker, FFmpeg, local file storage under `ASSETS_ROOT`.
- **Rule 8 now reads:** no AI calls and no paid API calls in the foundation phase. Supabase Cloud is the only external service the application talks to.
- **Supabase CLI** (project dev dependency) is used only for `link`, `migration` and `db push`, none of which need Docker.
- **Automated database tests** (RLS, immutability, budget functions) run in **GitHub Actions**, where GitHub's Linux servers can start a throwaway Supabase. Nothing runs in Docker on the Mac, and tests never touch the real project.

Consequences and mitigations:

| Consequence | Mitigation |
|---|---|
| The app needs internet to reach its database and log in | Accepted. Local files stay readable on disk |
| Free projects **pause after 7 days of inactivity** | Unpause manually in the Supabase dashboard; data is kept |
| 500 MB database limit; 2 active free projects | Only metadata goes in the database; large files stay local |
| Free plan has no downloadable automatic backups | Our own nightly `pg_dump` backup script (1d) is the primary backup; needs a native Intel `pg_dump`, chosen at 1d |
| Keys exist outside the Mac | `anon` key may be in the browser (RLS protects data); `service_role` key and DB password are backend-only, in `.env`, never committed or pasted in chat |

Limits checked 2026-12-14 against supabase.com/pricing and third-party summaries; re-check before relying on them.

## D-010 — FFmpeg source for Intel Mac (approved and installed 2026-12-14)

ffmpeg.org's download page links to **evermeet.cx** for macOS static builds, which are Intel (x86_64) binaries. Current release: FFmpeg 9.1 (`ffmpeg` and `ffprobe`, about 26 MB each zipped, with GPG signatures). Install to `~/.local/bin` with no admin rights after the owner approves the download.

Installed: FFmpeg 9.1 and ffprobe 9.1 (Intel x86_64 static, unsigned, linked only against macOS system frameworks) in `~/.local/bin`. Download sizes matched the publisher's metadata. The GPG signature was not checked because `gpg` isn't installed. SHA-256: ffmpeg `1e3026f1…46f8c2`, ffprobe `27275907…bf89e75`. Encoders available: libx264 and h264_videotoolbox (hardware). A 1080×1920 test render with AAC audio succeeded.

## D-011 — Simple data screens go through Next.js server code with Row Level Security (1a)

Projects (and later other plain create/edit screens) are read and written by **Next.js server code acting as the logged-in user** with the Supabase publishable key, so Row Level Security decides what each request may see or change. No Supabase key is sent to the browser (no `NEXT_PUBLIC_` variables). **FastAPI** is used where Python is needed: files and FFmpeg, background jobs, budget enforcement and later provider integrations. It verifies the same Supabase login token (ES256, published keys) on every request.

## D-012 — ~~`cryptography` pinned below 49 for Intel Macs~~ (superseded by D-014)

`cryptography` 49 and later publish no Intel macOS wheels, and building from source needs a Rust toolchain. The backend pins `cryptography>=48.0.1,<49` (the latest Intel build), used only for verifying login tokens. Revisit when moving to a newer Mac or when 48.x stops receiving security fixes.

## D-013 — Single-owner lock in the database (1a)

Besides the dashboard's "Allow new users to sign up" switch being off, a database trigger refuses any new auth account once an owner exists (`private.app_config.allow_new_auth_users = 'false'`). Projects are archived, never deleted (database trigger). The audit log is append-only (database trigger).

## D-014 — Supabase verifies login tokens; no `cryptography` dependency (2026-12-15)

The backend no longer checks token signatures itself. It sends each token to Supabase Auth (`GET /auth/v1/user`) and accepts it only if Supabase returns a logged-in user; results are cached for 60 seconds by token hash. This removes PyJWT and `cryptography` (whose last Intel macOS build, 48.x, has published vulnerabilities flagged by Dependabot). Trade-off: one network call per new token, acceptable because the app already depends on Supabase Cloud (D-009). Supersedes D-012.

## D-015 — Checkpoint 1b design (2026-12-15)

- **Versioning:** each versioned thing (character, scene, style profile, prompt, template) is a small mutable "shell" (order, status, archive flag, pointer to the current version) plus an append-only `*_versions` table. Every save inserts a new version; restore copies an old version into a new one, so nothing is ever overwritten or lost. Database triggers number versions, move the pointer, copy the workspace from the parent (never trusted from the browser) and block edits/deletes of versions.
- **Files:** uploads go from the browser straight to the FastAPI backend (port 8000) with the user's login token, so large videos are streamed to disk rather than passing through Next.js. The backend checks the real file type with magic bytes + ffprobe (the browser's declared type is ignored), enforces size limits, names files itself, keeps them inside `ASSETS_ROOT`, records SHA-256, skips duplicates, makes a thumbnail with FFmpeg, and only then writes the database row with the secret key. Users cannot create file rows themselves.
- **Viewing files:** pages load files through a Next.js route (`/media/<id>/<file|thumbnail>`) that checks the session and forwards to the backend; the database decides (via RLS) whether the user may see the file. Range requests work, so videos can be scrubbed.
- The login token handed to the upload button is the same short-lived session token the Supabase cookie already holds; no other secret reaches the browser.
- Added `python-multipart` (required by FastAPI for file uploads).

## D-016 — AI generation stays in Phase 4 (2026-12-15)

The owner asked about AI creation (characters, storyboards) after seeing checkpoint 1b, and chose to keep the roadmap order. No AI text, image, video or voice service is connected before Phase 4, and Phase 2 stays manual. Early AI writing help in Phase 2 (Gemini free tier or local Ollama) was offered and declined for now.

## D-017 — PostgreSQL tools for backups (2026-12-16)

Backups use the official PostgreSQL 17.9 macOS binaries from EDB (universal build, native on Intel), unpacked into `~/.local/pgsql`, with nothing installed system-wide. This resolves the open point from D-009. The binary is signed by Developer ID "EnterpriseDB Corporation". The restore test replays the repository's migrations into a throwaway local server and loads the backed-up data with triggers paused (`session_replication_role = replica`), so history is restored exactly.

## D-018 — Phase 2 design (2026-12-16)

- **Manual only (D-016):** no AI or paid service; nothing new installed. Unit tests use Node's built-in test runner (`node --test`) so no test framework is added.
- **Research stays separate:** sources and notes are labelled "Research — not original" and are linked to a story concept only as facts used, never copied into the story.
- **Promote idea → project** is one database function (`promote_idea`), run as the user, idempotent, and it moves the idea's research onto the new project.
- **Story concept, outline and script** reuse the Phase 1 versioning pattern (shell + append-only versions; restore = new version). Outline beats and script blocks are stored as structured JSON and checked by the database.
- **Originality gate (spec §21):** approving stage 1 ("Research and story concept") is refused by the database unless the current version of an active concept has a passed originality review as its latest review. Passing requires all three confirmations plus written notes on similar works and differences. A new concept version needs a new review. Reviews are append-only.
- **Script approval:** approvals now record the exact version reviewed (`subject_version_id`), and saving a new script version resets the script to pending.
- **Scene breakdown:** `create_scene_breakdown()` refuses unless the script's current version is approved. It checks edit rights, then makes a **new** storyboard (never overwrites) with one scene per scene heading. Narration and dialogue become the scene's script text, descriptions its description, dialogue speakers its characters, and duration = spoken words × 60 ÷ words per minute (default 150, adjustable per script). The storyboard and scene versions link to the script version they came from.
- **Version compare:** an in-house line diff (longest common subsequence) on a plain-text rendering of the script, so no diff library is added.

## D-019 — Phase 3 design (2026-12-16)

- **Still no AI and no paid service (D-016).** Phase 3 prepares production; nothing is generated and nothing can be spent.
- **Reference analysis runs in the backend request, not on the job queue.** Jobs belong to a project, and reference videos usually don't. FFmpeg measures a small copy of each frame, so a few minutes of video takes seconds on this Mac. Videos over 30 minutes are refused. Measured: shape, frame rate, cuts and shot lengths (scene score > 0.3), dominant colours from 24 sampled frames. Judgement calls (story, camera, mood) stay manual.
- **Approvals are tied to exact versions.** Stage 3 (storyboard) and stage 4 (character and style) store the versions reviewed, and the app shows "changed since approval" instead of silently undoing a decision. Approval times use the real clock so decisions keep their order.
- **Project cast:** only cast characters should appear in a project's scenes. This is reported (scene page, readiness check) rather than blocked, so a script breakdown still works before the cast is set.
- **Prompt templates** reuse the Phase 1 prompt library and its `{placeholder}` syntax with a fixed list of variables (scene, cast, style). Unknown or empty variables are left in place and flagged, never guessed. A composed prompt records the template version and the style and character versions it was built from, and a later hand edit is noted.
- **Prices:** entered by hand with the source page and the date checked. An empty price means unknown and blocks readiness; it is never treated as $0. Services can be priced before they are connected. One price per capability is used for estimates.
- **Provider adapters:** one interface (estimate, submit, poll, fetch_result, cancel) for every future service; only the Dummy adapter exists. See [provider-adapters.md](provider-adapters.md).
- **Readiness** is a database function with 9 checks (stages 1–4 approved and still current, complete scene instructions, cast membership, reference images, estimate complete, within budget). It only reports.
