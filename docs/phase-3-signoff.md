# Phase 3 sign-off — Production Planning

**Plan:** [phase-3-plan.md](phase-3-plan.md) · **Decisions:** D-019 in [decisions.md](decisions.md) · **Adapters:** [provider-adapters.md](provider-adapters.md)

## Built and tested

| # | Deliverable | Where | Checked by | Status |
|---|---|---|---|---|
| 1 | Style profiles: versions, restore, archive, reference files | Style Profiles | pgTAP 02, 07 | Built |
| 2 | Reference video analysis: measured shape, cuts, shot length, colours (local FFmpeg) and a manual analysis form | Reference Library → a reference video | backend tests; pgTAP 07 | Built |
| 3 | Create a style profile from an analysis | Reference video page | manual | Built |
| 4 | Project style and cast; stage 4 approval records the exact versions; "changed since approval" | Project → Style & cast | pgTAP 07 | Built |
| 5 | Scene instructions: shot size, angle, movement, lighting preset, transitions, planned outputs, negative prompt | Scene page | pgTAP 08 | Built |
| 6 | Prompt composer: template + scene + cast + style, preview, warnings, provenance saved | Scene page | unit tests; manual | Built |
| 7 | Stage 3 storyboard approval records every scene version; changed scenes flagged | Storyboard page | pgTAP 08 | Built |
| 8 | Price list (source and date required; unknown ≠ free) | Settings → Prices | pgTAP 09 | Built |
| 9 | Cost estimate per scene and per storyboard against all budget limits | Project → Production | pgTAP 09 | Built |
| 10 | Production readiness: 9 checks, report only | Project → Production | pgTAP 09 | Built |
| 11 | Provider adapter interface + Dummy adapter | backend | backend tests | Built |
| 12 | CI green: secret scan, web (lint, types, 9 unit tests, build), backend (41 tests), database (9 pgTAP files) | GitHub Actions | | Passed |

## Still to do

- [x] Apply the three Phase 3 migrations to Supabase (approved by the owner and applied 2026-12-16; visitors get 401 on the new tables and functions)
- [ ] Upload 2–3 reference videos and try the analysis (spec §6: review them before choosing a visual provider in Phase 4)
- [ ] Owner walkthrough: style profile → project style and cast → approve stage 4 → scene instructions → compose prompts → approve storyboard → prices → Production tab
- [ ] Owner sign-off, then Phase 4 planning (the first phase that can connect a paid service)
