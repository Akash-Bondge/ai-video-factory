# AI Video Factory
## Product Requirements & Development Roadmap

**Document status:** Requirements draft — pending approval  
**Initial release:** Personal-use application  
**Future direction:** Expandable platform for other content creators  
**Primary objective:** Create original AI-assisted YouTube videos using a controlled, end-to-end production workflow with minimal initial cost.

---

# 1. Product Vision

Build a web-based platform where I can manage the complete process of creating YouTube videos, starting from an idea and ending with a finished video ready for publishing.

The platform should help me:

- Find and develop video ideas.
- Research topics and create original stories.
- Write and review scripts.
- Create consistent characters and visual styles.
- Break stories into individual scenes.
- Generate images, videos and voiceovers.
- Add music, sound effects and subtitles.
- Edit and render the final video.
- Review the content before publishing.
- Connect my YouTube channel and manage uploads.
- Track production costs and video performance.

The initial goal is to use free or low-cost services wherever possible. Paid services should only be introduced when necessary and after I approve the cost.

The platform should be practical for one person to operate. Avoid unnecessary features, complicated workflows and excessive AI agents.

# 2. Product Principles

1. Start with a working foundation before connecting AI generation services.
2. Prefer free and open-source technologies where practical.
3. Never make a paid API call without checking the available budget.
4. Never publish a video without my explicit approval.
5. Never automatically delete previous versions or production files.
6. Keep the system modular so providers can be changed later.
7. Preserve the complete history of scripts, prompts, scenes and generated assets.
8. Keep the application simple and easy to operate.
9. Do not assume that every process needs an AI agent.
10. Design the database to support future workspaces without building a multi-user product in the first release.

# 3. Initial Scope

The first version is a single-user application for my own video production.

It must support:

- One owner account.
- One initial workspace.
- Multiple video projects.
- Reference video uploads.
- Character profiles.
- Scripts and storyboards.
- Individual scene management.
- Approval and rejection workflows.
- Version history.
- Production task tracking.
- Budget management.
- Local file storage.
- Usage and activity logs.

Both YouTube Shorts and long-form videos must be supported by the data model.

Initial video formats:

- Vertical: 9:16.
- Horizontal: 16:9.

Do not lock the application into one video format, language, niche or storytelling style.

The final visual style and production settings will be decided after I provide reference videos for analysis.

# 4. Environment and Hardware Inspection

Before implementation, inspect the existing development environment.

This must be a read-only operation.

Collect the following information:

**Mac hardware**
- Mac model.
- Apple Silicon or Intel processor.
- RAM.
- Available GPU capabilities.
- macOS version.
- Available disk space.

**Development environment**
- Node.js version.
- npm or pnpm version.
- Python version.
- Git version.
- FFmpeg version.
- Docker availability.
- Supabase CLI availability.
- Claude Code version.
- Existing project folder structure.

**Project inspection**
- Check whether a project already exists.
- Identify existing configuration files.
- Identify existing dependencies.
- Check for existing Git repositories.
- Identify any existing application code.

Do not install software, modify configuration, create files, delete files or change existing project settings during this phase.

Present the inspection report and recommended architecture before proceeding.

# 5. Architecture and Technology

The architecture should remain modular and affordable.

The following stack is proposed, subject to the Phase 0 hardware and environment inspection.

| Layer | Proposed technology | Purpose |
|---|---|---|
| Frontend | Next.js | Web application |
| Language | TypeScript | Application development |
| Styling | Tailwind CSS | UI styling |
| Backend | Python + FastAPI | Application logic and integrations |
| Database | PostgreSQL | Production data |
| Authentication | Supabase Auth | Login and access control |
| Database hosting | Supabase | Hosted database |
| Video processing | FFmpeg | Editing and rendering |
| Local processing | Python worker | Background production tasks |
| Version control | Git + GitHub | Code history |
| Development | Local Mac | Initial application hosting |

### Storage strategy

Use a local-first or hybrid architecture initially.

- Store large original video files, generated images, audio and rendered videos on the Mac or an approved external drive.
- Store project information, file metadata, task records and version information in the database.
- Store small previews or thumbnails in cloud storage only when useful.
- Keep a storage adapter so external object storage can be added later.

Do not assume Supabase storage is suitable for large video files.

Before choosing the final architecture, evaluate storage capacity, backup requirements, file access and expected production volume.

### Hosting strategy

The first version can run locally on the Mac.

The application should work through a browser while the local service is running.

Do not require a cloud server for the initial release.

Future hosting can be considered when remote access, continuous processing or multiple users become necessary.

# 6. Reference Video Analysis

I will provide actual reference videos later.

The platform must support uploading reference videos and analysing their production characteristics.

Analyse:

- Storytelling structure.
- Scene composition.
- Character appearance.
- Character consistency.
- Camera angles and movement.
- Animation style.
- Transitions.
- Lighting.
- Colour palette.
- Scene duration.
- Background environments.
- Narration.
- Voice characteristics.
- Background music.
- Sound effects.
- Pacing and editing style.
- Video aspect ratio.

Create a reusable Style Profile from the analysis.

The Style Profile should be editable and reusable across projects.

Important restrictions:

- Do not copy existing copyrighted footage.
- Do not reproduce another creator's complete script.
- Do not recreate distinctive copyrighted characters or protected assets.
- Use references to understand visual direction, not to duplicate someone else's work.

Do not finalise the visual generation provider or model until the reference videos have been reviewed.

# 7. Core Product Modules

## Module 1 — Project Management

Allow me to create and manage individual video projects.

Each project should include:

- Project name.
- Description.
- Content category.
- Target audience.
- Language.
- Video format.
- Target duration.
- Production status.
- Selected style profile.
- Character profiles.
- Budget allocation.
- Creation date.
- Last updated date.

Support both Shorts and long-form content.

## Module 2 — Research and Story Development

Help develop original content ideas.

Expected capabilities:

- Topic research.
- Content idea management.
- Story concepts.
- Audience research.
- Competitor/reference analysis.
- Story outlines.
- Story structure.
- Originality review.
- Research source tracking.

Research information must be distinguishable from original creative content.

Do not automatically publish or reuse third-party material.

## Module 3 — Script Studio

Provide an editor for writing and managing scripts.

Required capabilities:

- Create scripts.
- Edit scripts.
- Save script versions.
- Divide scripts into scenes.
- Add narration.
- Add dialogue.
- Add scene descriptions.
- Estimate narration duration.
- Track script approval.
- Compare previous versions.

A script must be approved before the production workflow proceeds.

## Module 4 — Character Bible

Create and manage consistent characters.

Each character should have:

- Character name.
- Description.
- Reference images.
- Physical appearance.
- Clothing.
- Colour details.
- Personality.
- Voice profile.
- Character-specific instructions.
- Version history.

The same character profile should be reusable across scenes and projects when explicitly selected.

Character consistency must be considered during prompt generation.

## Module 5 — Storyboard and Scene Management

Break every video into individual scenes.

Each scene should include:

- Scene number.
- Scene title.
- Script reference.
- Scene description.
- Character references.
- Background description.
- Visual instructions.
- Camera instructions.
- Lighting.
- Colour palette.
- Duration.
- Aspect ratio.
- Generation prompt.
- Production status.
- Approval status.
- Generated assets.

Allow me to manually create, edit, reorder, duplicate and review scenes.

Do not overwrite previously generated scene versions.

## Module 6 — AI Production

This module will connect external or local AI services.

Potential capabilities:

- Script assistance.
- Image generation.
- Video generation.
- Voice generation.
- Transcription.
- Subtitle generation.
- Image enhancement.
- Audio processing.

Provider selection must remain flexible.

Potential services can include Google Gemini, hosted video-generation providers, local image-generation models, Whisper and local or hosted voice services.

Do not commit to a specific provider until its pricing, commercial-use licence, data handling, output quality and technical requirements have been checked.

No AI provider should be connected during the initial foundation phase.

## Module 7 — Audio Studio

Support:

- Voiceovers.
- Character dialogue.
- Background music.
- Sound effects.
- Audio mixing.
- Volume adjustment.
- Audio timing.
- Subtitle generation.
- Subtitle editing.

For every external audio asset, record its source and licence information.

The application must not assume that an AI-generated voice or music track is automatically cleared for commercial use.

## Module 8 — Video Editor and Rendering

Use FFmpeg as the initial video-processing engine.

Required capabilities:

- Combine scenes.
- Add images and video clips.
- Add voiceovers.
- Add background music.
- Add sound effects.
- Add subtitles.
- Apply transitions.
- Adjust scene duration.
- Set aspect ratio.
- Render preview videos.
- Export final videos.

Support:

- 9:16 vertical videos.
- 16:9 horizontal videos.

Allow me to review the rendered output before marking it final.

Keep the original assets and previous renders.

## Module 9 — Quality and Compliance

This module should provide a structured review checklist.

Check:

- Video resolution.
- Aspect ratio.
- Audio quality.
- Subtitle accuracy.
- Scene continuity.
- Character consistency.
- Missing assets.
- Rendering errors.
- Copyright and licence records.
- AI disclosure requirements.
- YouTube Community Guidelines.
- Advertiser-friendly content considerations.

### Copyright verification

Do not claim that copyright can be fully checked automatically.

The initial process must use:

1. A manual content checklist.
2. An asset and licence register.
3. Source and permission records.
4. YouTube's Content ID results after a private test upload, where available.

A successful Content ID check does not guarantee that all rights issues have been resolved.

Require my approval before final publishing.

## Module 10 — YouTube Publishing and Analytics

### Publishing

Connect my YouTube channel through Google's official OAuth process.

Support:

- Channel connection.
- Video upload.
- Title.
- Description.
- Tags.
- Thumbnail.
- Playlist selection.
- Visibility settings.
- Upload status.
- Publishing history.

Initially, upload videos as private.

Only publish publicly after I explicitly approve the final video and its metadata.

Check current YouTube API restrictions, project verification requirements, OAuth scopes and upload quotas before implementation.

### Analytics

Use the YouTube Analytics API separately from the YouTube Data API.

Potential metrics:

- Views.
- Watch time.
- Average view duration.
- Audience retention.
- Subscribers gained.
- Engagement.
- Traffic sources.

Analytics can be implemented in a later phase.

# 8. Background Job System

Video production tasks can take several minutes or longer.

The application must use a reliable background job system rather than relying on a browser request staying open.

Required capabilities:

- Job queue.
- Job status.
- Progress tracking.
- Retry mechanism.
- Timeouts.
- Error logging.
- Cancellation.
- Pause and resume where supported.
- Recovery after application restart.
- Preservation of completed outputs.
- Prevention of duplicate jobs.

A failed scene should not require restarting the entire video.

Store job information in a durable system so the application can recover its state.

The worker should check the budget before starting any paid operation.

### Mac limitations

The local worker will only run while the Mac is available and awake.

If the Mac sleeps, shuts down or its lid is closed, background jobs may pause or become unavailable.

The dashboard will not be remotely accessible while the local application is offline.

Accept these limitations in the initial release.

Consider a secure remote-access solution or a small server in a later phase. Do not expose the local application directly to the public internet.

# 9. Version Management

Versioning is a core foundation requirement.

Never overwrite an existing generated output.

Maintain versions for:

- Scripts.
- Characters.
- Storyboards.
- Scenes.
- Prompts.
- Templates.
- Images.
- Videos.
- Voiceovers.
- Audio.
- Final renders.

Each generation record should include:

- Version number.
- Prompt text.
- Prompt version.
- Template version.
- Provider.
- Model.
- Generation settings.
- Reference assets.
- Output location.
- Date and time.
- Generation status.
- Actual cost, where available.
- Error details, where applicable.

Support:

- View previous versions.
- Compare versions.
- Restore a previous version.
- Generate a new version from an existing one.
- Review generation history.

### Prompt and template versioning

Prompts and templates must be stored independently from generated outputs.

Every generation must reference the exact prompt and template versions used.

Provider adapters must also record their configuration or implementation version.

This is necessary to make generation history understandable and reproducible.

Exact reproduction cannot be guaranteed when external providers change their models or services.

# 10. Asset Retention Policy

Never automatically delete any original or generated file.

This applies to:

- Rejected scenes.
- Previous image generations.
- Previous video generations.
- Audio files.
- Script versions.
- Final renders.
- Reference files.

Provide asset statuses:

- Active.
- Rejected.
- Archived.
- Selected for final video.

Allow me to manually archive files to an external drive or manually delete selected files.

Before deletion, show the affected assets and request confirmation.

Do not introduce automatic cleanup or automatic deletion based on file age.

The platform should show available disk space and warn me when storage is running low.

# 11. Budget Management and Cost Protection

Budget controls must exist in Phase 1, before any AI integration or paid API operation.

The system must support:

- Overall project budget.
- Monthly spending limit.
- Per-provider spending limit.
- Per-video budget.
- Estimated generation cost.
- Actual generation cost.
- Usage history.
- Remaining budget.
- Cost alerts.

### Enforcement rules

1. Check the available budget before every paid operation.
2. Block a new paid operation when its estimated cost would exceed the configured hard limit.
3. Record actual usage after an operation.
4. Update remaining budget.
5. Show warnings when usage approaches the limit.
6. Never silently increase the budget.
7. Require my approval to change spending limits.
8. Support providers that have free usage limits or no reliable cost estimate without assuming they are unlimited.

If a provider's actual cost is unknown, require manual review before using it.

Do not connect paid services until the budget enforcement mechanism has been tested.

# 12. Approval Workflow

The application must include an approval system in Phase 1.

Support:

- Pending review.
- Approved.
- Rejected.
- Changes requested.

Every approval record should include the stage, reviewer, date, decision and comments.

Required approval stages:

1. Research and story concept.
2. Script.
3. Storyboard.
4. Character and visual style.
5. Individual scenes.
6. Final video render.
7. YouTube metadata.
8. Final publishing.

I must be able to approve or reject each stage.

Do not automatically move a project to a paid production stage without checking the required approval and budget.

Never publish a video without my explicit approval.

# 13. Security Requirements

Security must be part of the foundation, not an afterthought.

### Authentication and access

- Require login even for the personal application.
- Use secure authentication.
- Protect all application routes.
- Enforce database-level access policies.
- Use Supabase Row Level Security where applicable.
- Keep workspace data isolated.

### API keys and secrets

- Keep API keys on the backend.
- Never expose secrets in frontend code.
- Use environment variables or an appropriate secret manager.
- Do not commit secrets to GitHub.
- Provide a safe local development configuration.
- Separate development and production credentials.

### OAuth security

- Use official OAuth integrations.
- Request only the permissions required.
- Store tokens securely.
- Encrypt sensitive tokens before persistence.
- Never expose tokens in logs or frontend responses.

### Encryption key management

Before implementing external OAuth connections, define:

- Where encryption keys are stored.
- How keys are protected.
- How keys are backed up.
- How keys are recovered if the Mac is lost.
- How key rotation works.

Do not store encryption keys beside encrypted tokens.

Document the recovery process and ensure it is practical before connecting YouTube.

### File security

- Validate uploaded file types.
- Set file-size limits.
- Use safe filenames and paths.
- Prevent arbitrary file access.
- Restrict file operations to approved storage locations.
- Validate externally supplied content.

### Audit logs

Record important events:

- Login activity.
- Project changes.
- Budget changes.
- Approval decisions.
- API calls.
- File operations.
- Publishing actions.
- Security-related events.

# 14. Workspace and Database Design

Although the initial release is single-user, design the database to support future workspaces.

Every workspace-owned record must include a workspace_id or an equivalent ownership relationship enforced through the database.

Do not implement multi-user collaboration, team invitations or subscription features in the initial release.

Suggested entities:

- Users.
- Workspaces.
- Workspace memberships.
- Projects.
- YouTube channels.
- Reference videos.
- Style profiles.
- Research records.
- Scripts.
- Script versions.
- Characters.
- Character versions.
- Storyboards.
- Scenes.
- Scene versions.
- Prompts.
- Prompt versions.
- Templates.
- Template versions.
- Assets.
- Asset versions.
- Asset licences.
- Background jobs.
- Job logs.
- Approvals.
- Rendered videos.
- YouTube publishing records.
- Analytics records.
- Providers.
- Provider configurations.
- Usage records.
- Budgets.
- Audit logs.

Use proper foreign keys, indexes, access policies and migration files.

Avoid unnecessary tables or overengineering. Finalise the schema after Phase 0 and the initial architecture review.

# 15. Dashboard Requirements

Keep the initial dashboard focused.

The first release should have only these sections:

1. Overview.
2. Projects.
3. Reference Library.
4. Characters.
5. Storyboards and Scenes.
6. Review and Approvals.
7. Usage and Budget.
8. Settings.

Future modules should remain hidden or appear as clearly marked coming-later features.

### Overview dashboard

Show:

- Active projects.
- Current production stage.
- Pending approvals.
- Running background jobs.
- Failed tasks.
- Monthly usage.
- Remaining budget.
- Available storage.
- Recent activity.

The dashboard should provide a clear picture of what is happening without displaying unnecessary information.

# 16. Testing, Backups and Reliability

### Automated testing

Create automated tests for:

- Authentication.
- Workspace access.
- Database operations.
- Project creation.
- Scene creation and editing.
- Version preservation.
- Approval workflows.
- Budget enforcement.
- Job status and recovery.
- File operations.
- Permission checks.

Test important failure scenarios, especially budget limits, interrupted jobs and failed generations.

### GitHub CI

Set up a basic GitHub Actions workflow.

Run appropriate checks when code is pushed or a pull request is created:

- Linting.
- Type checking.
- Automated tests.
- Build verification.
- Dependency or security checks where practical.

Use a private GitHub repository.

Never commit secrets, private reference videos or large generated assets.

### Backups

Implement:

1. Nightly database exports.
2. Regular local asset backups.
3. Time Machine or an external-drive backup where available.
4. Backup status tracking.
5. A documented database restoration procedure.
6. A documented asset restoration procedure.

Keep backup copies separate from the original working files.

Test restoration periodically. A backup is not reliable until it has been successfully restored.

# 17. Development Roadmap

The phase order below is mandatory.

## Phase 0 — Environment Inspection

Objective: Understand the existing Mac and development environment.

Tasks:

- Inspect hardware.
- Inspect installed tools.
- Check available storage.
- Inspect existing project structure.
- Identify local processing capabilities.
- Compare local and hybrid architecture options.
- Prepare an environment report.

Deliverables:

- Hardware report.
- Software report.
- Storage assessment.
- Recommended architecture.
- List of required installations, if any.

Restrictions:

- Read-only.
- No installation.
- No project modifications.
- No paid services.

## Phase 1 — Application Foundation and Safety

Objective: Build a working application with all essential safety controls.

Tasks:

- Set up the application structure.
- Configure the database.
- Implement authentication.
- Implement workspace ownership.
- Create project management.
- Create reference library.
- Create character profiles.
- Create storyboard and scene management.
- Implement scene and asset versioning.
- Implement prompt and template versioning.
- Implement approval and rejection workflows.
- Implement basic budget limits and enforcement.
- Implement background job tracking.
- Implement usage logs.
- Implement file storage abstraction.
- Implement manual asset retention controls.
- Implement basic backups.
- Set up automated tests and GitHub CI.

Deliverables:

- Working login.
- Working dashboard.
- Project creation and management.
- Reference video upload and management.
- Character profile management.
- Manual scene creation and editing.
- Version history.
- Prompt and template history.
- Approval workflow.
- Budget enforcement.
- Job status tracking.
- Usage history.
- Basic backup and restore documentation.
- Automated test results.

Do not connect AI generation providers in this phase.

Do not make paid API calls.

## Phase 2 — Research and Story Development

Objective: Build the content planning workflow.

Tasks:

- Idea management.
- Research records.
- Story concepts.
- Story outlines.
- Script editor.
- Script version history.
- Scene breakdown.
- Story approval.

Deliverables:

- Working story-development workflow.
- Editable scripts.
- Script version history.
- Approved story and script.

## Phase 3 — Production Planning

Objective: Prepare scenes for production.

Tasks:

- Storyboard management.
- Character selection.
- Style profile management.
- Scene descriptions.
- Camera and lighting instructions.
- Prompt editor.
- Template management.
- Provider adapter design.
- Cost estimation.
- Production readiness checks.

Deliverables:

- Complete storyboard.
- Approved character and style references.
- Scene production instructions.
- Versioned prompts and templates.
- Estimated production cost.

## Phase 4 — AI Production

Objective: Connect AI services for generating content.

Tasks:

- Provider integrations.
- Image generation.
- Video generation.
- Voice generation.
- Transcription.
- Background job execution.
- Retry and recovery.
- Usage tracking.
- Cost enforcement.

Deliverables:

- Generated images.
- Generated video scenes.
- Voiceovers.
- Generation history.
- Cost records.
- Working production queue.

No provider should be connected without reviewing its pricing, data policies and licence terms.

## Phase 5 — Editing and Rendering

Objective: Assemble generated assets into complete videos.

Tasks:

- FFmpeg integration.
- Scene assembly.
- Voiceover alignment.
- Music and sound effects.
- Subtitle generation and editing.
- Transitions.
- Preview rendering.
- Final rendering.
- Export management.

Deliverables:

- Preview video.
- Final rendered video.
- Export history.
- Preserved previous renders.

## Phase 6 — Quality and Compliance

Objective: Review the final video before publishing.

Tasks:

- Technical quality checks.
- Audio checks.
- Subtitle checks.
- Character consistency review.
- Scene continuity review.
- Manual copyright checklist.
- Licence verification.
- AI disclosure review.
- YouTube policy review.
- Final approval.

Deliverables:

- Completed review checklist.
- Licence records.
- Approved final video.
- Publishing readiness status.

## Phase 7 — YouTube Integration

Objective: Connect the platform to my YouTube channel.

Tasks:

- Google OAuth.
- YouTube Data API.
- Channel connection.
- Video upload.
- Metadata management.
- Thumbnail management.
- Private upload.
- Upload history.
- Final publishing approval.

Deliverables:

- Connected YouTube channel.
- Successful private upload.
- Metadata management.
- Publishing approval workflow.

Before implementation, verify current API quota, OAuth permissions, project verification and upload restrictions.

## Phase 8 — Analytics and Expansion

Objective: Track performance and prepare for future growth.

Tasks:

- YouTube Analytics API.
- Performance dashboard.
- Audience retention.
- Watch-time tracking.
- Production insights.
- Workflow improvements.
- Future multi-workspace support.

Deliverables:

- Analytics dashboard.
- Performance reports.
- Improved production workflow.

# 18. Definition of Done — Foundation

Phase 1 is not complete until all the following are working.

1. I can log in securely.
2. I can create and manage projects.
3. I can upload and manage reference videos.
4. I can create and manage character profiles.
5. I can manually create and edit scenes.
6. I can view and manage background task statuses.
7. I can configure a monthly spending limit.
8. The application blocks operations that exceed the configured budget.
9. I can approve or reject a workflow stage.
10. Previous scene and asset versions are preserved.
11. Prompt and template versions are saved.
12. Every workspace-owned record has workspace ownership enforced.
13. I can view usage and activity logs.
14. I can manually archive or delete selected assets after confirmation.
15. The application warns me when storage is running low.
16. Basic database and asset backup procedures are documented.
17. A restoration procedure is documented and tested.
18. Automated tests are running.
19. GitHub CI checks are working.
20. API keys and sensitive information are protected.

All these requirements must be met before beginning Phase 2's AI-assisted integrations or Phase 4's AI production work.

No paid AI integrations are required for Phase 1.

# 19. Free and Low-Cost Strategy

Prioritise:

- Open-source software.
- Local development.
- Free database or development tiers where suitable.
- Local video processing.
- Free tools for basic design and development.
- Hosted APIs only when they provide meaningful value.

Potential tools and services:

| Requirement | Candidate |
|---|---|
| Code hosting | GitHub |
| Application development | Next.js |
| Backend | FastAPI |
| Database and authentication | Supabase |
| Local database development | Supabase CLI with Docker |
| Video processing | FFmpeg |
| AI text assistance | Gemini or another approved provider |
| Transcription | Whisper |
| Local image generation | ComfyUI, subject to hardware |
| Voice generation | Suitable local or hosted provider |
| Video generation | Hosted provider, selected later |
| Design | Figma |

Do not assume free plans are permanent, unlimited or suitable for commercial use.

During implementation, verify:

- Current pricing.
- Free-tier limits.
- Rate limits.
- Data retention.
- Training/data-use terms.
- Commercial-use rights.
- Output ownership and licensing.
- Regional availability.
- API restrictions.

# 20. Important Provider and Platform Checks

These checks are required before using the relevant service.

### Gemini and other AI providers

Check current free-tier limits, rate limits, commercial-use terms and whether submitted data may be used to improve provider services.

Do not upload sensitive reference videos or private material until data-use terms are reviewed.

### Supabase

Check current free-plan project limits, storage limits, inactivity policies and database restrictions.

Evaluate separate development and production environments.

A local Supabase development environment using Docker may be a suitable alternative.

### Local AI on Mac

Test the actual machine before selecting local models.

Whisper, local voice generation and moderate image generation may be practical depending on hardware.

Do not assume local video generation will be fast enough for regular production.

Hosted video generation may be necessary.

### YouTube

Verify the current official rules for:

- YouTube Partner Program eligibility.
- Monetisation and reused or repetitive content.
- Synthetic and altered content disclosures.
- Copyright.
- Community Guidelines.
- Advertiser-friendly content.
- YouTube Data API.
- YouTube Analytics API.
- OAuth.
- API quotas.
- Upload restrictions.

Do not build the business model around a guaranteed monetisation outcome.

Original storytelling, meaningful creative contribution and variation between videos must be prioritised.

# 21. YouTube Monetisation and Content Principles

The platform must help create original content rather than mass-producing repetitive videos.

Every video should have meaningful creative value.

Avoid:

- Repeated videos with only minor changes.
- Reused scripts or copied stories.
- Copyrighted music without appropriate rights.
- Unlicensed images and video footage.
- Impersonation.
- Misleading titles and thumbnails.
- Deceptive synthetic content.
- Automatically publishing unreviewed videos.

Where required, include YouTube's synthetic or altered content disclosure.

Keep records of assets, licences and provider terms.

Monetisation eligibility and approval remain decisions made by YouTube, not by this application.

# 22. Operating Rules for Claude Code

Follow these instructions throughout development.

1. Work phase by phase.
2. Do not skip the approval gates.
3. Inspect the existing project before modifying it.
4. Do not overwrite existing project files without approval.
5. Do not delete files or assets without explicit approval.
6. Do not install new dependencies without explaining why.
7. Do not introduce paid services without approval.
8. Do not make external API calls during the foundation phase.
9. Do not expose API keys or credentials.
10. Keep the application modular.
11. Avoid unnecessary agents and complicated orchestration.
12. Keep documentation updated.
13. Write and run tests for important functionality.
14. Report errors and limitations clearly.
15. Explain architectural decisions before major changes.
16. Preserve all previous versions.
17. Do not automatically publish content.
18. Wait for approval before moving to the next major phase.

For each phase, provide:

- Objective.
- Tasks.
- Technical decisions.
- Files to be created or changed.
- Dependencies.
- Risks.
- Estimated costs.
- Tests.
- Deliverables.
- Approval required to continue.

# 23. Immediate Next Step

Do not start implementation yet.

Start with Phase 0 only.

Inspect the Mac and existing development environment using read-only commands.

Prepare a report containing:

1. Hardware specifications.
2. Available disk space.
3. Installed development tools.
4. Existing project structure.
5. Local AI capabilities.
6. Local storage recommendations.
7. Recommended application architecture.
8. Potential technical constraints.
9. Required installations, if any.
10. Expected initial costs.

Do not install, modify, create or delete anything.

Present the report and wait for my approval before proceeding to Phase 1.

---

**Final product goal:** A reliable, low-cost AI Video Factory that lets me manage original YouTube video production from idea to final publishing, with complete control over quality, versions, approvals, security and spending.
