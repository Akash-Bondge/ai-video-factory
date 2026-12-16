# Phase 3 plan — Production Planning

**Status:** draft, waiting for the owner's approval
**Spec:** requirements-v3 §6 (reference video analysis), §7 Modules 4 and 5, §9, §11, §12, §17 Phase 3
**Rule from D-002 / D-016:** still **no AI service and no paid API**. Phase 3 prepares everything a generator will need; nothing is generated until Phase 4. Cost: **$0**. No new dependencies (FFmpeg is already installed).

## Objective

Turn an approved script into a storyboard that is ready to produce: every scene has complete visual instructions and a versioned prompt, the characters and visual style are approved, and the app shows what production would cost and whether anything is missing.

## What Phases 1 and 2 already give us

| Spec task | Already there | Phase 3 adds |
|---|---|---|
| Storyboard management | Storyboards; add, duplicate, reorder, archive scenes; scene versions; breakdown from script | Storyboard approval tied to the exact scene versions; "changed since approval" warnings |
| Character selection | Character Bible with versions and reference images | A project **cast**: which characters (and which versions) this video uses |
| Style profile management | Database table only | Style profile screens, reference video analysis, project style choice |
| Scene descriptions, camera and lighting | Free-text fields on each scene | Structured shot fields (shot size, angle, movement, transition) and planned outputs per scene |
| Prompt editor, templates | Versioned prompts and templates (text only) | Variables filled from scene, cast and style; preview; saved prompt linked to its template version |
| Provider adapter design | Dummy provider in the worker | A written adapter interface and a manual price list (no real provider connected) |
| Cost estimation | Budgets and reservations | Estimate per scene and per video against the budget limits |
| Production readiness checks | — | One database check that lists everything missing before Phase 4 may start |

## Checkpoints

### 3a — Style profiles and reference video analysis

- Style profile screens: create, edit (new version every save), restore, archive, attach reference images and videos.
- **Reference video analysis** (spec §6), two parts:
  - **Automatic technical facts** with the local FFmpeg (free, nothing leaves the Mac): duration, aspect ratio, resolution, frame rate, cut points and therefore average shot length and scenes per minute, and a small dominant colour palette from sampled frames. It runs as a background job on the existing job queue, using the Dummy-style local runner at $0.
  - **Manual analysis form** for what needs human judgement: storytelling structure, composition, character look and consistency, camera, animation style, transitions, lighting, environments, narration and voice, music, sound effects, pacing.
  - "Create style profile from this analysis" copies the findings into a new style profile version. The copyright rules from §6 are shown on the analysis screen. References describe a direction; footage, scripts and characters are never copied.
- **Project production setup:** choose the style profile and the cast for a project.
- **Approval stage 4 "Character and visual style"** records the exact style and character versions approved. If any of them gets a newer version later, the project shows "changed since approval".

### 3b — Scene production instructions and prompt editor

- Scene editor gains structured fields next to the free text: shot size, camera angle, camera movement, transition in and out, and a lighting preset. Each is a short list you can extend.
- **Planned outputs per scene:** approach (still images + motion, or generated video clip), number of images, video seconds, and whether there is a voice-over (character count is taken from the scene's script text). These feed the cost estimate.
- **Prompt editor:**
  - Templates can use variables such as `{{scene.description}}`, `{{scene.camera}}`, `{{style.visual_style}}`, `{{cast.<name>.appearance}}`.
  - "Compose prompt" fills a chosen template version from the scene, the cast and the style and shows a preview. You edit it and save it into the scene as a new scene version that records the template version and the character and style versions it used.
  - A negative prompt field ("avoid …").
  - Character consistency (spec Module 4): every character in the scene must be in the project cast, and their appearance text and reference images are pulled in automatically.
- **Approval stage 3 "Storyboard"** records the exact scene versions approved. Editing a scene afterwards marks the storyboard "changed since approval".

### 3c — Provider adapter design and cost estimate

- **Adapter interface** (Python, in the backend): one shape for every future provider, with capabilities (image, video, voice, transcription), `estimate()`, `submit()`, `poll()` and `fetch_result()`. Only the Dummy provider implements it. It is documented so Phase 4 can add real providers one at a time after reviewing their pricing, data policy and licence (spec §20).
- **Price list** (settings screen and table): price per unit for each provider and capability (per image, per video second, per 1,000 voice characters, per audio minute), with a source link and the date checked. Real providers stay empty until Phase 4 reviews them; an empty price shows as "unknown", never as $0.
- **Cost estimate:** per scene and per video, from the planned outputs × the price list, compared with the monthly, provider, project and per-video limits. It is saved with each storyboard approval so you can see what was approved.

### 3d — Production readiness, tests and sign-off

- **Readiness check** (database function, shown on a new project **Production** tab). It lists every item still missing:
  - Stages 1 (concept), 2 (script), 3 (storyboard) and 4 (character and style) approved, and still current.
  - Every active scene has a description, background, camera and lighting, a duration, the project's aspect ratio, planned outputs and a saved prompt.
  - Every character in a scene is in the cast and has at least one reference image.
  - The cost estimate has no unknown prices and fits within every budget limit.
- "Ready for production" only reports the result. Nothing starts and no money can be spent, because no paid provider exists until Phase 4.
- pgTAP tests for every new rule, unit tests for prompt variables and estimates, backend tests for FFmpeg analysis, CI green, docs (decisions, setup, Phase 3 sign-off).

## Technical decisions

| Topic | Choice | Why |
|---|---|---|
| Where rules live | Postgres, as in Phases 1–2 (approvals tied to versions, readiness check, cast membership) | One place to enforce rules; safe even if the UI has a bug |
| Reference analysis | Local FFmpeg via the existing job queue; no AI vision until Phase 4 | Free, private, works on this Intel Mac |
| Prompt variables | Small in-house `{{…}}` filler with a fixed list of variables; unknown variables are flagged, not guessed | No template library needed; predictable output |
| Approvals | Store the reviewed versions with each decision and compare with the current ones | "Changed since approval" without silently undoing your decisions |
| Prices | Manual entries with a source and date; unknown ≠ free | Spec §11: never assume a cost |

## Database changes (three migrations, each applied only with your OK)

1. **3a:** `reference_analyses` (technical facts in JSON + manual fields, linked to an asset and optionally a style profile); `projects.style_profile_id`; `project_cast` (project, character); approval columns for the reviewed character and style versions.
2. **3b:** new scene version fields (shot size, angle, movement, transitions, lighting preset, negative prompt, planned outputs, the template, character and style versions used); the storyboard approval records the scene versions.
3. **3c/3d:** `provider_prices`; `estimate_project_cost()`; `production_readiness()`.

## Risks and open points

- **Your reference videos aren't uploaded yet.** Style profiles can be built without them, but spec §6 says not to choose the visual generation provider until they are reviewed. Uploading two or three during 3a would help most.
- **The estimate is only as good as the price list.** Until Phase 4 checks real prices, estimates will show "unknown", and readiness will report that, as intended.
- **Budgets are still $0.** The readiness check will say "over budget" until you set limits. That is deliberate, not a bug.
- **Walkthroughs:** Phases 1 and 2 are built but your demo sign-offs are still open. Phase 3 doesn't depend on them.

## Approval points

1. **This plan.**
2. **Applying each Phase 3 migration** to Supabase after CI passes.
3. End-of-phase review before Phase 4 planning. Phase 4 is the first phase that can connect an AI service and spend money, so it gets its own provider-by-provider review.
