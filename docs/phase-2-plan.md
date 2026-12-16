# Phase 2 plan — Research and Story Development

**Status:** approved by the owner 2026-12-16
**Spec:** requirements-v3 §7 Modules 2 and 3, §9, §17 Phase 2, §21
**Rule from D-002 / D-016:** Phase 2 is **manual only**. No AI text, image, video or voice service is connected. Cost: **$0** (no new services or paid APIs).

## Objective

Go from a rough idea to an **approved, versioned script**, broken down into storyboard scenes, entirely by hand. Keep research (other people's material) clearly separate from original creative work.

## What you will be able to do

1. Keep an **idea board**: capture ideas, tag them, shortlist or reject them, and promote a good one into a project.
2. Keep **research records**: sources (articles, videos, books, interviews) with your own summary, key facts and usage notes, plus topic, audience and competitor/reference notes. Research is always shown with a blue "Research — not original" label and never mixed into creative text.
3. Write a **story concept** (premise, hook, theme, tone, characters, why it's original), then an **outline** using a structure (three-act, Shorts hook → build → payoff, or custom beats). Both are versioned.
4. Record an **originality review** before the concept is approved: similar works checked, how this one differs, a confirmation that no text was copied and sources are used only for facts.
5. Write the **script** in the Script Studio: scene headings, narration, dialogue (linked to characters) and scene descriptions. It shows an **estimated narration duration** per scene and in total, compared with the project's target duration.
6. **Compare** any two script versions line by line, and **restore** an old one (a restore creates a new version).
7. **Approve** the script. Only an approved script can be turned into scenes: **Create scene breakdown** builds a storyboard with one scene per scene heading (title, script reference, description, duration estimate). The database enforces this rule.

## Checkpoints

### 2a — Ideas and research
- Tables: `ideas` (title, logline, category, audience, tags, status: new / shortlisted / rejected / promoted, notes, project link), `research_sources` (type, title, URL, author/publisher, accessed date, my summary, key facts, usage and licence notes, reliability 1–5), `research_notes` (type: topic / audience / competitor-reference / other, body, linked sources). Everything can be linked to an idea or a project; records are archived, never deleted.
- Screens: Ideas board (columns by status), idea detail with linked research, Research library with search by tag, type and project, and "Promote to project".
- **Demo:** capture 3 ideas, attach 2 sources and an audience note to one, then promote it to a project.

### 2b — Story concept, outline and originality review
- Tables: `story_concepts` + `story_concept_versions`, `outlines` + `outline_versions` (ordered beats stored as structured data), `originality_reviews` (append-only checklist and decision).
- Approval stage 1 ("Research and story concept") requires the latest originality review to be passed. The database checks this.
- **Demo:** write a concept, edit it twice, compare v1 with v3, outline it with the Shorts template, record an originality review, then approve stage 1.

### 2c — Script Studio and scene breakdown
- Tables: `scripts` + `script_versions` (append-only; the body is an ordered list of blocks: scene heading, narration, dialogue with a character, description). Approvals gain a "script" subject so each decision is tied to the exact version reviewed. Saving a new version resets approval, as scenes already do.
- Duration estimate: words ÷ speaking rate (default 150 words per minute, changeable per project), with pauses between scenes.
- Line-by-line compare written in-house (no new library).
- `create_scene_breakdown()` database function: refuses unless the script's current version is approved; creates the storyboard and its scenes, each linked to the script version it came from. Running it again makes a new storyboard rather than overwriting.
- **Demo:** write a 4-scene script, see the duration estimate, save 3 versions, compare and restore, approve it, run the breakdown, and open the generated scenes.

### 2d — Tests, CI and sign-off
- pgTAP: isolation, append-only rules, the originality gate, the script-approval gate, breakdown linkage. Unit tests for the duration estimate and the diff.
- Update setup, decisions and the sign-off checklist. Walk through the Phase 2 deliverables together.

## Technical decisions

| Topic | Decision | Why |
|---|---|---|
| Where the logic lives | Same as Phase 1: Next.js server actions acting as the user, so Row Level Security applies; the rules ("approved before breakdown", "originality before concept approval") are enforced in Postgres | One place to enforce rules; safe even if the UI has a bug |
| Script format | Structured blocks (JSON) in each version, not free text | Enables scene splitting, per-scene duration, dialogue linked to characters, and clean comparisons |
| Versioning | Reuse the Phase 1 pattern (shell + append-only versions, restore = new version) | Proven and tested |
| Research vs creative | Separate tables, a separate visual label, and no copy-into-script button | Spec Module 2: research must stay distinguishable from original content |
| Dependencies | **None new** | Diff and duration estimates are small enough to write and test ourselves |

## Database changes

Three migrations (one per build checkpoint), each written and tested in CI before it is applied to Supabase: REVOKE then explicit GRANTs, RLS by workspace, workspace copied from the parent record, audit entries, no deletes.

## Risks

- **Script editor effort:** a block editor is the largest piece of UI. Mitigation: start simple (add, edit, move and delete blocks, with keyboard shortcuts later), and save whole versions rather than live-syncing.
- **Database size (500 MB free tier):** text is small. A full script version is a few KB, so thousands of versions fit easily.
- **Phase 1 walkthrough not done yet:** Phase 1 is built and tested, but your demo sign-off is still open. The demos can be done at any time; nothing in Phase 2 depends on them.

## Approval points

1. **This plan** (scope, checkpoints, no AI, no new dependencies).
2. **Applying each Phase 2 migration** to Supabase after CI passes. You'll be asked to approve each one.
3. End-of-phase review of the deliverables before Phase 3 planning.
