# Phase 2 sign-off — Research and Story Development

**Plan:** [phase-2-plan.md](phase-2-plan.md) · **Decisions:** D-018 in [decisions.md](decisions.md)

## Built and tested

| # | Deliverable | How it is checked | Status |
|---|---|---|---|
| 1 | Ideas board (new / shortlisted / rejected / promoted), archive, tags | Ideas screens; pgTAP 04 | Built |
| 2 | Research sources and notes, labelled "Research — not original", filters by project / idea / tag | Research screens; pgTAP 04 | Built |
| 3 | Promote an idea to a project (research follows; promoting twice is safe) | pgTAP 04 | Built |
| 4 | Story concept with versions, restore, characters and research used for facts | Project → Story; pgTAP 05 | Built |
| 5 | Outline with structure templates (Shorts hook → build → payoff, three acts, custom), ordered beats, versions | Project → Story; pgTAP 05 | Built |
| 6 | Originality review (append-only); stage 1 approval refused without a passed review of the current concept version | pgTAP 05 | Built |
| 7 | Script Studio: scene headings, narration, dialogue (with speaker), descriptions; duration estimate per scene and in total vs. target | Project → Script; unit tests | Built |
| 8 | Script versions: compare any two, restore, change notes | Project → Script; unit tests (diff) | Built |
| 9 | Script approval records the version reviewed; a new version resets approval | pgTAP 06 | Built |
| 10 | Scene breakdown only from an approved script; creates a new storyboard each time, linked to the script version | pgTAP 06 | Built |
| 11 | Every change audited; nothing deleted; other users see nothing | pgTAP 04–06 | Built |
| 12 | CI green: secret scan, web (lint, types, unit tests, build), backend, database (6 pgTAP files) | GitHub Actions | Passed |

## Still to do

- [x] Apply the three Phase 2 migrations to Supabase (approved by the owner and applied 2026-12-16; visitors get 401 on all 10 new tables)
- [ ] Owner walkthrough: idea → research → promote → concept → outline → originality review → approve stage 1 → script → approve → scene breakdown
- [ ] Owner sign-off, then Phase 3 planning
