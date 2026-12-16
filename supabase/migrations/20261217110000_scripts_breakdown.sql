-- =====================================================================
-- AI Video Factory: Phase 2c — Script Studio and scene breakdown (spec §7 Module 3)
-- "A script must be approved before the production workflow proceeds."
-- =====================================================================

-- Script body: ordered blocks {type, text, character_id?}
create or replace function private.valid_script_blocks(b jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(b) = 'array'
     and jsonb_array_length(b) <= 2000
     and not exists (
       select 1 from jsonb_array_elements(b) e
       where jsonb_typeof(e) <> 'object'
          or (e ->> 'type') is null
          or (e ->> 'type') not in ('scene', 'narration', 'dialogue', 'description')
          or jsonb_typeof(e -> 'text') is distinct from 'string'
          or char_length(e ->> 'text') > 10000
          or (e ? 'character_id' and e ->> 'character_id' is not null
              and (e ->> 'character_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     )
$$;

create table public.scripts (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete restrict,
  project_id         uuid not null references public.projects (id) on delete restrict,
  current_version_id uuid,
  words_per_minute   integer not null default 150 check (words_per_minute between 60 and 300),
  approval_status    public.approval_status not null default 'pending_review',
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index scripts_project_idx on public.scripts (project_id);

create table public.script_versions (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete restrict,
  script_id      uuid not null references public.scripts (id) on delete restrict,
  version_number integer not null,
  title          text not null check (char_length(title) between 1 and 200),
  blocks         jsonb not null default '[]'::jsonb check (private.valid_script_blocks(blocks)),
  change_note    text not null default '' check (char_length(change_note) <= 500),
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (script_id, version_number)
);
alter table public.scripts
  add constraint scripts_current_fk foreign key (current_version_id) references public.script_versions (id);

create index script_versions_parent_idx on public.script_versions (script_id, version_number desc);
create trigger prepare_version before insert on public.script_versions
  for each row execute function private.prepare_version('scripts', 'script_id');
create trigger point_to_current after insert on public.script_versions
  for each row execute function private.point_to_current_version('scripts', 'script_id');
create trigger append_only before update or delete on public.script_versions
  for each row execute function private.forbid_change();
create trigger audit_version after insert on public.script_versions
  for each row execute function private.audit_row('script_version');
create trigger inherit_workspace before insert or update on public.scripts
  for each row execute function private.inherit_workspace('projects', 'project_id');
create trigger set_updated_at before update on public.scripts
  for each row execute function private.set_updated_at();
create trigger no_delete before delete on public.scripts
  for each row execute function private.forbid_change();
create trigger audit_shell after insert or update on public.scripts
  for each row execute function private.audit_row('script');
create trigger wpm_audit after update on public.scripts
  for each row when (new.words_per_minute is distinct from old.words_per_minute)
  execute function private.audit_changes('script');

-- A new script version needs a fresh approval.
create or replace function private.script_version_resets_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.version_number > 1 then
    update public.scripts set approval_status = 'pending_review'
    where id = new.script_id and approval_status <> 'pending_review';
  end if;
  return new;
end;
$$;
create trigger script_version_resets_approval after insert on public.script_versions
  for each row execute function private.script_version_resets_approval();

-- ---------------------------------------------------------------------
-- Approvals: scripts become a subject, and every subject decision records the exact version reviewed.
-- ---------------------------------------------------------------------
alter table public.approvals drop constraint approvals_subject_type_check;
alter table public.approvals add constraint approvals_subject_type_check
  check (subject_type in ('scene', 'character', 'storyboard', 'script'));
alter table public.approvals add column subject_version_id uuid;

create or replace function private.approvals_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  select workspace_id into ws from public.projects where id = new.project_id;
  if ws is null then
    raise exception 'project not found' using errcode = 'foreign_key_violation';
  end if;
  new.workspace_id := ws;
  new.reviewer_id := (select auth.uid());
  new.created_at := now();
  new.subject_version_id := null;
  if new.subject_type = 'scene' then
    select s.current_version_id into new.subject_version_id
    from public.scenes s join public.storyboards b on b.id = s.storyboard_id
    where s.id = new.subject_id and b.project_id = new.project_id;
    if not found then
      raise exception 'scene does not belong to this project' using errcode = 'foreign_key_violation';
    end if;
  elsif new.subject_type = 'script' then
    select current_version_id into new.subject_version_id
    from public.scripts where id = new.subject_id and project_id = new.project_id;
    if not found then
      raise exception 'script does not belong to this project' using errcode = 'foreign_key_violation';
    end if;
    if new.stage <> 'script' then
      raise exception 'script decisions belong to the script stage' using errcode = 'check_violation';
    end if;
  elsif new.subject_type = 'storyboard' and not exists (
    select 1 from public.storyboards where id = new.subject_id and project_id = new.project_id
  ) then
    raise exception 'storyboard does not belong to this project' using errcode = 'foreign_key_violation';
  elsif new.subject_type = 'character' then
    select current_version_id into new.subject_version_id from public.characters where id = new.subject_id and workspace_id = ws;
    if not found then
      raise exception 'character not found' using errcode = 'foreign_key_violation';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.approvals_apply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.subject_type = 'scene' then
    update public.scenes set approval_status = new.decision, updated_at = now() where id = new.subject_id;
  elsif new.subject_type = 'script' then
    update public.scripts set approval_status = new.decision, updated_at = now() where id = new.subject_id;
  end if;
  perform private.write_audit(new.workspace_id, 'approval.' || new.decision::text, 'approval', new.id,
    jsonb_build_object('stage', new.stage, 'project_id', new.project_id, 'subject_type', new.subject_type,
                       'subject_id', new.subject_id, 'subject_version_id', new.subject_version_id));
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Scene breakdown: approved script -> new storyboard with one scene per scene heading.
-- Checks the caller can edit the workspace; the usual triggers still validate every row.
-- Never overwrites: each run makes a new storyboard.
-- ---------------------------------------------------------------------
alter table public.storyboards add column source_script_version_id uuid references public.script_versions (id);
alter table public.scene_versions add column source_script_version_id uuid references public.script_versions (id);
grant insert (source_script_version_id) on public.storyboards, public.scene_versions to authenticated;

create or replace function private.word_count(t text)
returns integer
language sql
immutable
set search_path = ''
as $$ select coalesce(array_length(regexp_split_to_array(nullif(trim(t), ''), '\s+'), 1), 0) $$;

create or replace function public.create_scene_breakdown(p_script uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.scripts;
  v public.script_versions;
  board uuid;
  scene uuid;
  block jsonb;
  pos integer := 0;
  heading text;
  spoken text;
  descr text;
  chars uuid[];
  aspect text;
begin
  select * into s from public.scripts where id = p_script;
  if s.id is null or not private.can_edit_workspace(s.workspace_id) then
    raise exception 'script not found' using errcode = 'P0002';
  end if;
  if s.approval_status <> 'approved' then
    raise exception 'script_not_approved: approve the current script version before creating scenes' using errcode = 'P0001';
  end if;
  select * into v from public.script_versions where id = s.current_version_id;
  if not exists (select 1 from jsonb_array_elements(v.blocks) e where e ->> 'type' = 'scene') then
    raise exception 'script_has_no_scenes: add at least one scene heading' using errcode = 'P0001';
  end if;
  select case when video_format = 'long_horizontal_16_9' then '16:9' else '9:16' end into aspect
  from public.projects where id = s.project_id;

  insert into public.storyboards (project_id, title, notes, source_script_version_id)
  values (s.project_id, left(v.title || ' — from script v' || v.version_number, 200),
          'Created from the approved script, version ' || v.version_number || '.', v.id)
  returning id into board;

  heading := null;
  for block in select value from jsonb_array_elements(v.blocks || '[{"type":"scene","text":"__end__"}]'::jsonb) loop
    if block ->> 'type' = 'scene' then
      if heading is not null then
        pos := pos + 1;
        insert into public.scenes (storyboard_id, position) values (board, pos) returning id into scene;
        insert into public.scene_versions (scene_id, title, script_reference, description, character_ids,
                                           duration_seconds, aspect_ratio, change_note, source_script_version_id)
        values (scene, left(coalesce(nullif(trim(heading), ''), 'Scene ' || pos), 200),
                left(coalesce(spoken, ''), 5000), left(coalesce(descr, ''), 10000), coalesce(chars, '{}'),
                least(3600, greatest(1, round(private.word_count(spoken) * 60.0 / s.words_per_minute, 1))), aspect,
                'Created from script v' || v.version_number, v.id);
      end if;
      heading := block ->> 'text';
      spoken := null; descr := null; chars := '{}';
    elsif heading is null then
      continue;  -- text before the first scene heading is not part of any scene
    elsif block ->> 'type' in ('narration', 'dialogue') then
      spoken := concat_ws(E'\n', spoken, block ->> 'text');
      if block ->> 'type' = 'dialogue' and block ->> 'character_id' is not null
         and not (block ->> 'character_id')::uuid = any (chars) then
        chars := chars || (block ->> 'character_id')::uuid;
      end if;
    elsif block ->> 'type' = 'description' then
      descr := concat_ws(E'\n', descr, block ->> 'text');
    end if;
  end loop;

  perform private.write_audit(s.workspace_id, 'script.breakdown', 'storyboard', board,
    jsonb_build_object('script_id', s.id, 'script_version_id', v.id, 'scenes', pos));
  return board;
end;
$$;

-- ---------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['scripts', 'script_versions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('create policy "members read" on public.%I for select to authenticated using ((select private.is_workspace_member(workspace_id)))', t);
    execute format('create policy "editors insert" on public.%I for insert to authenticated with check ((select private.can_edit_workspace(workspace_id)))', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert on public.%I to service_role', t);
  end loop;
end;
$$;
create policy "editors update" on public.scripts for update to authenticated
  using ((select private.can_edit_workspace(workspace_id))) with check ((select private.can_edit_workspace(workspace_id)));
grant insert (id, project_id, words_per_minute, workspace_id) on public.scripts to authenticated;
grant update (words_per_minute, archived_at) on public.scripts to authenticated;
grant update on public.scripts to service_role;
grant insert (script_id, title, blocks, change_note, workspace_id) on public.script_versions to authenticated;

revoke all on function public.create_scene_breakdown(uuid) from public, anon, authenticated;
grant execute on function public.create_scene_breakdown(uuid) to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.can_edit_workspace(uuid) to authenticated;
grant execute on function private.month_start() to authenticated;
grant execute on function private.valid_beats(jsonb) to authenticated, service_role;
grant execute on function private.valid_script_blocks(jsonb) to authenticated, service_role;
grant execute on function private.word_count(text) to authenticated;
