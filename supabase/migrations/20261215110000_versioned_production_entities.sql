-- =====================================================================
-- AI Video Factory: Phase 1b
-- Assets (files) and licences, style profiles, characters, storyboards,
-- scenes, prompts and templates, all with append-only version history.
-- Spec: docs/requirements-v3.md sections 6, 7 (Modules 4, 5), 9, 10.
--
-- Pattern for every versioned entity:
--   <entity>            mutable shell: ordering, status, archive flag, pointer to current version
--   <entity>_versions   immutable content; a new row for every save; restore = copy into a new row
-- =====================================================================

-- ---------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------

-- Before insert on a *_versions table: take workspace from the parent, number the version.
-- TG_ARGV[0] = parent table, TG_ARGV[1] = foreign key column in the versions table.
create or replace function private.prepare_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_ws uuid;
  parent_id uuid;
  next_no integer;
begin
  parent_id := (to_jsonb(new) ->> tg_argv[1])::uuid;
  -- Lock the parent so concurrent saves get distinct version numbers.
  execute format('select workspace_id from public.%I where id = $1 for update', tg_argv[0])
    into parent_ws using parent_id;
  if parent_ws is null then
    raise exception '% % not found', tg_argv[0], parent_id using errcode = 'foreign_key_violation';
  end if;
  execute format('select coalesce(max(version_number), 0) + 1 from public.%I where %I = $1',
                 tg_table_name, tg_argv[1])
    into next_no using parent_id;
  new.workspace_id := parent_ws;
  new.version_number := next_no;
  new.created_at := now();
  new.created_by := (select auth.uid());
  return new;
end;
$$;

-- After insert on a *_versions table: point the parent at the new version.
create or replace function private.point_to_current_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  execute format('update public.%I set current_version_id = $1, updated_at = now() where id = $2', tg_argv[0])
    using new.id, (to_jsonb(new) ->> tg_argv[1])::uuid;
  return new;
end;
$$;

-- Generic audit entry for inserts (and archive changes on shells).
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  entity text := tg_argv[0];
  action text;
begin
  if tg_op = 'INSERT' then
    action := entity || '.created';
  elsif new.archived_at is distinct from old.archived_at then
    action := entity || case when new.archived_at is null then '.restored' else '.archived' end;
  else
    return new;
  end if;
  perform private.write_audit(new.workspace_id, action, entity, new.id,
    case when tg_table_name like '%\_versions' escape '\'
         then jsonb_build_object('version_number', to_jsonb(new) -> 'version_number')
         else '{}'::jsonb end);
  return new;
end;
$$;

-- Child rows inherit workspace_id from their parent (never trusted from the client).
-- TG_ARGV[0] = parent table, TG_ARGV[1] = foreign key column.
create or replace function private.inherit_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  execute format('select workspace_id from public.%I where id = $1', tg_argv[0])
    into ws using (to_jsonb(new) ->> tg_argv[1])::uuid;
  if ws is null then
    raise exception '% not found', tg_argv[0] using errcode = 'foreign_key_violation';
  end if;
  if tg_op = 'UPDATE' and ws <> old.workspace_id then
    raise exception 'records cannot move between workspaces' using errcode = 'insufficient_privilege';
  end if;
  new.workspace_id := ws;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Assets: every stored file (reference videos, images, audio, renders)
-- ---------------------------------------------------------------------
create type public.asset_kind as enum (
  'reference_video', 'reference_image', 'character_image', 'image', 'video', 'audio', 'render', 'other'
);
create type public.asset_status as enum ('active', 'rejected', 'archived', 'selected');

create table public.assets (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces (id) on delete restrict,
  project_id        uuid references public.projects (id) on delete restrict,
  kind              public.asset_kind not null,
  status            public.asset_status not null default 'active',
  title             text not null default '' check (char_length(title) <= 200),
  tags              text[] not null default '{}' check (cardinality(tags) <= 30),
  notes             text not null default '' check (char_length(notes) <= 5000),
  source_url        text check (source_url is null or source_url ~* '^https?://'),
  -- File facts, written once by the backend and never changed:
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  storage_key       text not null unique check (storage_key !~ '(^/|\.\.)'),
  mime_type         text not null,
  size_bytes        bigint not null check (size_bytes > 0),
  sha256            text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  duration_seconds  numeric(10, 3),
  width             integer,
  height            integer,
  thumbnail_key     text check (thumbnail_key is null or thumbnail_key !~ '(^/|\.\.)'),
  metadata          jsonb not null default '{}'::jsonb,
  created_by        uuid references auth.users (id) on delete set null default auth.uid(),
  archived_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index assets_workspace_kind_idx on public.assets (workspace_id, kind, created_at desc);
create index assets_project_idx on public.assets (project_id);
create index assets_sha256_idx on public.assets (workspace_id, sha256);

create or replace function private.assets_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.workspace_id <> old.workspace_id
     or new.storage_key <> old.storage_key or new.sha256 <> old.sha256
     or new.size_bytes <> old.size_bytes or new.mime_type <> old.mime_type
     or new.original_filename <> old.original_filename or new.kind <> old.kind then
    raise exception 'stored file facts cannot be changed' using errcode = 'insufficient_privilege';
  end if;
  new.archived_at := case when new.status = 'archived' then coalesce(old.archived_at, now()) end;
  new.updated_at := now();
  return new;
end;
$$;

create trigger assets_guard before update on public.assets
  for each row execute function private.assets_guard();
create trigger assets_no_delete before delete on public.assets
  for each row execute function private.forbid_change();
create trigger assets_audit after insert or update on public.assets
  for each row execute function private.audit_row('asset');

-- Licence and source register (spec section 9)
create table public.asset_licences (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces (id) on delete restrict,
  asset_id          uuid not null references public.assets (id) on delete restrict,
  source            text not null default '' check (char_length(source) <= 500),
  provider          text not null default '' check (char_length(provider) <= 200),
  licence_type      text not null default '' check (char_length(licence_type) <= 200),
  commercial_use    boolean,          -- null = unknown, must be reviewed
  attribution       text not null default '' check (char_length(attribution) <= 1000),
  notes             text not null default '' check (char_length(notes) <= 5000),
  created_by        uuid references auth.users (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now()
);
create index asset_licences_asset_idx on public.asset_licences (asset_id);
create trigger asset_licences_workspace before insert on public.asset_licences
  for each row execute function private.inherit_workspace('assets', 'asset_id');
create trigger asset_licences_append_only before update or delete on public.asset_licences
  for each row execute function private.forbid_change();
create trigger asset_licences_audit after insert on public.asset_licences
  for each row execute function private.audit_row('asset_licence');

-- ---------------------------------------------------------------------
-- Style profiles (manual basics in Phase 1)
-- ---------------------------------------------------------------------
create table public.style_profiles (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete restrict,
  current_version_id uuid,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.style_profile_versions (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete restrict,
  style_profile_id    uuid not null references public.style_profiles (id) on delete restrict,
  version_number      integer not null,
  name                text not null check (char_length(name) between 1 and 200),
  summary             text not null default '' check (char_length(summary) <= 5000),
  visual_style        text not null default '' check (char_length(visual_style) <= 5000),
  camera_and_motion   text not null default '' check (char_length(camera_and_motion) <= 5000),
  lighting_and_colour text not null default '' check (char_length(lighting_and_colour) <= 5000),
  pacing_and_editing  text not null default '' check (char_length(pacing_and_editing) <= 5000),
  audio_and_narration text not null default '' check (char_length(audio_and_narration) <= 5000),
  reference_asset_ids uuid[] not null default '{}',
  change_note         text not null default '' check (char_length(change_note) <= 500),
  created_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  unique (style_profile_id, version_number)
);
alter table public.style_profiles
  add constraint style_profiles_current_fk foreign key (current_version_id) references public.style_profile_versions (id);
alter table public.projects
  add constraint projects_style_profile_fk foreign key (style_profile_id) references public.style_profiles (id);

-- ---------------------------------------------------------------------
-- Characters (Module 4)
-- ---------------------------------------------------------------------
create table public.characters (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete restrict,
  current_version_id uuid,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.character_versions (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete restrict,
  character_id        uuid not null references public.characters (id) on delete restrict,
  version_number      integer not null,
  name                text not null check (char_length(name) between 1 and 200),
  description         text not null default '' check (char_length(description) <= 5000),
  physical_appearance text not null default '' check (char_length(physical_appearance) <= 5000),
  clothing            text not null default '' check (char_length(clothing) <= 5000),
  colour_details      text not null default '' check (char_length(colour_details) <= 2000),
  personality         text not null default '' check (char_length(personality) <= 5000),
  voice_profile       text not null default '' check (char_length(voice_profile) <= 2000),
  instructions        text not null default '' check (char_length(instructions) <= 5000),
  reference_asset_ids uuid[] not null default '{}',
  change_note         text not null default '' check (char_length(change_note) <= 500),
  created_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  unique (character_id, version_number)
);
alter table public.characters
  add constraint characters_current_fk foreign key (current_version_id) references public.character_versions (id);

-- ---------------------------------------------------------------------
-- Storyboards and scenes (Module 5)
-- ---------------------------------------------------------------------
create type public.scene_status as enum (
  'draft', 'ready_for_generation', 'generating', 'generated', 'needs_changes', 'final'
);
create type public.approval_status as enum ('pending_review', 'approved', 'rejected', 'changes_requested');

create table public.storyboards (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  project_id   uuid not null references public.projects (id) on delete restrict,
  title        text not null check (char_length(title) between 1 and 200),
  notes        text not null default '' check (char_length(notes) <= 5000),
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index storyboards_project_idx on public.storyboards (project_id);

create table public.scenes (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete restrict,
  storyboard_id      uuid not null references public.storyboards (id) on delete restrict,
  position           integer not null check (position >= 1),
  status             public.scene_status not null default 'draft',
  approval_status    public.approval_status not null default 'pending_review',
  current_version_id uuid,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index scenes_storyboard_position_idx on public.scenes (storyboard_id, position);

create table public.scene_versions (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null references public.workspaces (id) on delete restrict,
  scene_id             uuid not null references public.scenes (id) on delete restrict,
  version_number       integer not null,
  title                text not null check (char_length(title) between 1 and 200),
  script_reference     text not null default '' check (char_length(script_reference) <= 5000),
  description          text not null default '' check (char_length(description) <= 10000),
  character_ids        uuid[] not null default '{}',
  background           text not null default '' check (char_length(background) <= 5000),
  visual_instructions  text not null default '' check (char_length(visual_instructions) <= 5000),
  camera_instructions  text not null default '' check (char_length(camera_instructions) <= 5000),
  lighting             text not null default '' check (char_length(lighting) <= 2000),
  colour_palette       text not null default '' check (char_length(colour_palette) <= 2000),
  duration_seconds     numeric(8, 2) check (duration_seconds > 0 and duration_seconds <= 3600),
  aspect_ratio         text not null default '9:16' check (aspect_ratio in ('9:16', '16:9')),
  generation_prompt    text not null default '' check (char_length(generation_prompt) <= 10000),
  prompt_version_id    uuid,
  change_note          text not null default '' check (char_length(change_note) <= 500),
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  unique (scene_id, version_number)
);
alter table public.scenes
  add constraint scenes_current_fk foreign key (current_version_id) references public.scene_versions (id);

-- ---------------------------------------------------------------------
-- Prompts and templates (spec section 9: stored separately from outputs)
-- ---------------------------------------------------------------------
create table public.prompts (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete restrict,
  current_version_id uuid,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.prompt_versions (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete restrict,
  prompt_id      uuid not null references public.prompts (id) on delete restrict,
  version_number integer not null,
  name           text not null check (char_length(name) between 1 and 200),
  purpose        text not null default '' check (char_length(purpose) <= 1000),
  body           text not null check (char_length(body) between 1 and 20000),
  variables      text[] not null default '{}',
  change_note    text not null default '' check (char_length(change_note) <= 500),
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (prompt_id, version_number)
);
alter table public.prompts
  add constraint prompts_current_fk foreign key (current_version_id) references public.prompt_versions (id);
alter table public.scene_versions
  add constraint scene_versions_prompt_fk foreign key (prompt_version_id) references public.prompt_versions (id);

create table public.templates (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete restrict,
  current_version_id uuid,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.template_versions (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete restrict,
  template_id    uuid not null references public.templates (id) on delete restrict,
  version_number integer not null,
  name           text not null check (char_length(name) between 1 and 200),
  description    text not null default '' check (char_length(description) <= 2000),
  body           text not null check (char_length(body) between 1 and 50000),
  change_note    text not null default '' check (char_length(change_note) <= 500),
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (template_id, version_number)
);
alter table public.templates
  add constraint templates_current_fk foreign key (current_version_id) references public.template_versions (id);

-- ---------------------------------------------------------------------
-- Triggers for every versioned entity
-- ---------------------------------------------------------------------
do $$
declare
  rec record;
begin
  for rec in
    select * from (values
      ('style_profiles', 'style_profile_versions', 'style_profile_id', 'style_profile'),
      ('characters',     'character_versions',     'character_id',     'character'),
      ('scenes',         'scene_versions',         'scene_id',         'scene'),
      ('prompts',        'prompt_versions',        'prompt_id',        'prompt'),
      ('templates',      'template_versions',      'template_id',      'template')
    ) as t(shell, versions, fk, entity)
  loop
    execute format('create index %I on public.%I (%I, version_number desc)', rec.versions || '_parent_idx', rec.versions, rec.fk);
    execute format('create trigger prepare_version before insert on public.%I for each row execute function private.prepare_version(%L, %L)', rec.versions, rec.shell, rec.fk);
    execute format('create trigger point_to_current after insert on public.%I for each row execute function private.point_to_current_version(%L, %L)', rec.versions, rec.shell, rec.fk);
    execute format('create trigger append_only before update or delete on public.%I for each row execute function private.forbid_change()', rec.versions);
    execute format('create trigger audit_version after insert on public.%I for each row execute function private.audit_row(%L)', rec.versions, rec.entity || '_version');
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', rec.shell);
    execute format('create trigger no_delete before delete on public.%I for each row execute function private.forbid_change()', rec.shell);
    execute format('create trigger audit_shell after insert or update on public.%I for each row execute function private.audit_row(%L)', rec.shell, rec.entity);
  end loop;
end;
$$;

-- Storyboards: workspace from project; scenes: workspace from storyboard.
create trigger storyboards_workspace before insert or update on public.storyboards
  for each row execute function private.inherit_workspace('projects', 'project_id');
create trigger storyboards_updated_at before update on public.storyboards
  for each row execute function private.set_updated_at();
create trigger storyboards_no_delete before delete on public.storyboards
  for each row execute function private.forbid_change();
create trigger storyboards_audit after insert or update on public.storyboards
  for each row execute function private.audit_row('storyboard');

create trigger scenes_workspace before insert or update on public.scenes
  for each row execute function private.inherit_workspace('storyboards', 'storyboard_id');

-- ---------------------------------------------------------------------
-- Row Level Security and explicit privileges
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'assets', 'asset_licences', 'style_profiles', 'style_profile_versions', 'characters',
    'character_versions', 'storyboards', 'scenes', 'scene_versions', 'prompts', 'prompt_versions',
    'templates', 'template_versions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('create policy "members read" on public.%I for select to authenticated using ((select private.is_workspace_member(workspace_id)))', t);
    execute format('create policy "editors insert" on public.%I for insert to authenticated with check ((select private.can_edit_workspace(workspace_id)))', t);
    execute format('create policy "editors update" on public.%I for update to authenticated using ((select private.can_edit_workspace(workspace_id))) with check ((select private.can_edit_workspace(workspace_id)))', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);
  end loop;
end;
$$;

-- What a logged-in user may write directly (everything else is set by triggers or the backend).
-- Assets are inserted only by the backend (it writes the file first); users may edit descriptive fields.
grant update (title, tags, notes, source_url, status, project_id) on public.assets to authenticated;
grant insert (asset_id, source, provider, licence_type, commercial_use, attribution, notes)
  on public.asset_licences to authenticated;

grant insert (id, workspace_id) on public.style_profiles, public.characters, public.prompts, public.templates
  to authenticated;
grant update (archived_at) on public.style_profiles, public.characters, public.prompts, public.templates
  to authenticated;

grant insert (id, project_id, title, notes, workspace_id) on public.storyboards to authenticated;
grant update (title, notes, archived_at) on public.storyboards to authenticated;
grant insert (id, storyboard_id, position, workspace_id) on public.scenes to authenticated;
grant update (position, status, archived_at) on public.scenes to authenticated;

grant insert (style_profile_id, name, summary, visual_style, camera_and_motion, lighting_and_colour,
              pacing_and_editing, audio_and_narration, reference_asset_ids, change_note, workspace_id)
  on public.style_profile_versions to authenticated;
grant insert (character_id, name, description, physical_appearance, clothing, colour_details, personality,
              voice_profile, instructions, reference_asset_ids, change_note, workspace_id)
  on public.character_versions to authenticated;
grant insert (scene_id, title, script_reference, description, character_ids, background, visual_instructions,
              camera_instructions, lighting, colour_palette, duration_seconds, aspect_ratio, generation_prompt,
              prompt_version_id, change_note, workspace_id)
  on public.scene_versions to authenticated;
grant insert (prompt_id, name, purpose, body, variables, change_note, workspace_id)
  on public.prompt_versions to authenticated;
grant insert (template_id, name, description, body, change_note, workspace_id)
  on public.template_versions to authenticated;

-- Helper functions are never callable by API roles.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.can_edit_workspace(uuid) to authenticated;
