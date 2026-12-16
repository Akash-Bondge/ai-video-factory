-- =====================================================================
-- AI Video Factory: Phase 3a — reference video analysis, project style and cast,
-- and approval stage 4 ("Character and visual style") tied to exact versions.
-- Spec §6, §7 Module 4, §12.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Reference analyses: one per reference video. Technical facts are written by the
-- backend (FFmpeg); the human analysis fields are edited by the owner and audited.
-- ---------------------------------------------------------------------
create table public.reference_analyses (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete restrict,
  asset_id         uuid not null unique references public.assets (id) on delete restrict,
  technical        jsonb check (technical is null or (jsonb_typeof(technical) = 'object' and pg_column_size(technical) <= 65536)),
  technical_at     timestamptz,
  storytelling     text not null default '' check (char_length(storytelling) <= 5000),
  composition      text not null default '' check (char_length(composition) <= 5000),
  characters       text not null default '' check (char_length(characters) <= 5000),
  camera           text not null default '' check (char_length(camera) <= 5000),
  animation_style  text not null default '' check (char_length(animation_style) <= 5000),
  transitions      text not null default '' check (char_length(transitions) <= 5000),
  lighting         text not null default '' check (char_length(lighting) <= 5000),
  colour           text not null default '' check (char_length(colour) <= 5000),
  environments     text not null default '' check (char_length(environments) <= 5000),
  narration_voice  text not null default '' check (char_length(narration_voice) <= 5000),
  music_sfx        text not null default '' check (char_length(music_sfx) <= 5000),
  pacing           text not null default '' check (char_length(pacing) <= 5000),
  notes            text not null default '' check (char_length(notes) <= 5000),
  style_profile_id uuid references public.style_profiles (id) on delete restrict,
  created_by       uuid references auth.users (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create or replace function private.reference_analyses_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assets;
begin
  if tg_op = 'UPDATE' and new.asset_id is distinct from old.asset_id then
    raise exception 'an analysis cannot move to another video' using errcode = 'check_violation';
  end if;
  select * into a from public.assets where id = new.asset_id;
  if a.id is null or a.kind <> 'reference_video' then
    raise exception 'analyses are only for reference videos' using errcode = 'check_violation';
  end if;
  new.workspace_id := a.workspace_id;
  if new.style_profile_id is not null and not exists (
    select 1 from public.style_profiles where id = new.style_profile_id and workspace_id = a.workspace_id
  ) then
    raise exception 'style profile not found' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;

create trigger guard before insert or update on public.reference_analyses
  for each row execute function private.reference_analyses_guard();
create trigger set_updated_at before update on public.reference_analyses
  for each row execute function private.set_updated_at();
create trigger no_delete before delete on public.reference_analyses
  for each row execute function private.forbid_change();
create trigger audit_insert after insert on public.reference_analyses
  for each row execute function private.audit_row('reference_analysis');
create trigger audit_update after update on public.reference_analyses
  for each row execute function private.audit_changes('reference_analysis');

-- ---------------------------------------------------------------------
-- Project style: the chosen style profile must be in the project's workspace.
-- ---------------------------------------------------------------------
create or replace function private.projects_style_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.style_profile_id is not null and not exists (
    select 1 from public.style_profiles where id = new.style_profile_id and workspace_id = new.workspace_id
  ) then
    raise exception 'style profile not found' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger projects_style_guard before insert or update of style_profile_id on public.projects
  for each row execute function private.projects_style_guard();

-- ---------------------------------------------------------------------
-- Project cast: which characters a project uses. Removing sets removed_at (history kept).
-- ---------------------------------------------------------------------
create table public.project_cast (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  project_id   uuid not null references public.projects (id) on delete restrict,
  character_id uuid not null references public.characters (id) on delete restrict,
  role         text not null default '' check (char_length(role) <= 200),
  removed_at   timestamptz,
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index project_cast_active_idx on public.project_cast (project_id, character_id) where removed_at is null;

create or replace function private.project_cast_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  if tg_op = 'UPDATE' and (new.project_id is distinct from old.project_id or new.character_id is distinct from old.character_id) then
    raise exception 'cast entries cannot be moved' using errcode = 'check_violation';
  end if;
  select workspace_id into ws from public.projects where id = new.project_id;
  if ws is null or not exists (select 1 from public.characters where id = new.character_id and workspace_id = ws) then
    raise exception 'character or project not found' using errcode = 'foreign_key_violation';
  end if;
  new.workspace_id := ws;
  return new;
end;
$$;

create trigger guard before insert or update on public.project_cast
  for each row execute function private.project_cast_guard();
create trigger set_updated_at before update on public.project_cast
  for each row execute function private.set_updated_at();
create trigger no_delete before delete on public.project_cast
  for each row execute function private.forbid_change();
create trigger audit_insert after insert on public.project_cast
  for each row execute function private.audit_row('project_cast');
create trigger audit_update after update on public.project_cast
  for each row execute function private.audit_changes('project_cast');

-- ---------------------------------------------------------------------
-- Approvals remember exactly which versions were reviewed (stage 4 now, storyboard in 3b).
-- ---------------------------------------------------------------------
alter table public.approvals add column reviewed_versions jsonb;

create or replace function private.stage4_snapshot(p_project uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'style_profile_id', p.style_profile_id,
    'style_version_id', sp.current_version_id,
    'characters', coalesce((
      select jsonb_object_agg(c.id, c.current_version_id order by c.id)
      from public.project_cast pc join public.characters c on c.id = pc.character_id
      where pc.project_id = p_project and pc.removed_at is null
    ), '{}'::jsonb)
  )
  from public.projects p left join public.style_profiles sp on sp.id = p.style_profile_id
  where p.id = p_project
$$;

create or replace function private.approvals_stage4()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  snap jsonb;
begin
  new.reviewed_versions := null;
  if new.stage = 'character_style' and new.subject_type is null then
    snap := private.stage4_snapshot(new.project_id);
    if new.decision = 'approved' then
      if snap ->> 'style_version_id' is null then
        raise exception 'style_required: choose a style profile for this project first' using errcode = 'P0001';
      end if;
      if snap -> 'characters' = '{}'::jsonb then
        raise exception 'cast_required: add at least one character to the cast first' using errcode = 'P0001';
      end if;
      if exists (
        select 1 from public.project_cast pc join public.characters c on c.id = pc.character_id
        where pc.project_id = new.project_id and pc.removed_at is null and c.archived_at is not null
      ) then
        raise exception 'cast_archived: the cast includes an archived character' using errcode = 'P0001';
      end if;
    end if;
    new.reviewed_versions := snap;
  end if;
  return new;
end;
$$;
-- Fires after approvals_prepare (triggers run in name order).
create trigger approvals_zz_stage4 before insert on public.approvals
  for each row execute function private.approvals_stage4();

-- Is the latest stage-4 decision an approval of exactly what the project uses now?
create or replace function public.stage4_status(p_project uuid)
returns table (decision public.approval_status, decided_at timestamptz, current boolean, reviewed jsonb, now_using jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.decision, a.created_at, a.reviewed_versions = private.stage4_snapshot(p_project),
         a.reviewed_versions, private.stage4_snapshot(p_project)
  from public.approvals a
  where a.project_id = p_project and a.stage = 'character_style' and a.subject_type is null
  order by a.created_at desc, a.id desc
  limit 1
$$;

-- ---------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['reference_analyses', 'project_cast'] loop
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

grant insert (asset_id, storytelling, composition, characters, camera, animation_style, transitions, lighting, colour,
              environments, narration_voice, music_sfx, pacing, notes, style_profile_id, workspace_id)
  on public.reference_analyses to authenticated;
grant update (storytelling, composition, characters, camera, animation_style, transitions, lighting, colour,
              environments, narration_voice, music_sfx, pacing, notes, style_profile_id)
  on public.reference_analyses to authenticated;
grant insert (project_id, character_id, role, workspace_id) on public.project_cast to authenticated;
grant update (role, removed_at) on public.project_cast to authenticated;

revoke all on function public.stage4_status(uuid) from public, anon;
grant execute on function public.stage4_status(uuid) to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.can_edit_workspace(uuid) to authenticated;
grant execute on function private.month_start() to authenticated;
grant execute on function private.valid_beats(jsonb) to authenticated, service_role;
grant execute on function private.valid_script_blocks(jsonb) to authenticated, service_role;
grant execute on function private.word_count(text) to authenticated;
grant execute on function private.stage4_snapshot(uuid) to authenticated;
