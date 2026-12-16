-- =====================================================================
-- AI Video Factory: Phase 3b — scene production instructions, prompt provenance,
-- and approval stage 3 ("Storyboard") tied to exact scene versions.
-- Spec §7 Module 5, §9, §12.
-- =====================================================================

alter table public.scene_versions
  add column shot_size             text not null default '' check (char_length(shot_size) <= 100),
  add column camera_angle          text not null default '' check (char_length(camera_angle) <= 100),
  add column camera_movement       text not null default '' check (char_length(camera_movement) <= 100),
  add column transition_in         text not null default '' check (char_length(transition_in) <= 100),
  add column transition_out        text not null default '' check (char_length(transition_out) <= 100),
  add column lighting_preset       text not null default '' check (char_length(lighting_preset) <= 100),
  add column negative_prompt       text not null default '' check (char_length(negative_prompt) <= 5000),
  -- Planned outputs (used by the cost estimate). Null approach = not planned yet.
  add column production_approach   text check (production_approach in ('stills_and_motion', 'video_clip', 'no_visuals')),
  add column planned_images        integer not null default 0 check (planned_images between 0 and 50),
  add column planned_video_seconds numeric(8, 2) not null default 0 check (planned_video_seconds between 0 and 600),
  add column voice_over            boolean not null default false,
  -- Which style and character versions a composed prompt was built from.
  add column prompt_context        jsonb check (prompt_context is null or (jsonb_typeof(prompt_context) = 'object'
                                                                           and pg_column_size(prompt_context) <= 8192));

grant insert (shot_size, camera_angle, camera_movement, transition_in, transition_out, lighting_preset, negative_prompt,
              production_approach, planned_images, planned_video_seconds, voice_over, prompt_context)
  on public.scene_versions to authenticated;

-- ---------------------------------------------------------------------
-- Stage 3: a storyboard decision records the exact version of every active scene.
-- ---------------------------------------------------------------------
create or replace function private.storyboard_snapshot(p_storyboard uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(s.id, s.current_version_id order by s.id), '{}'::jsonb)
  from public.scenes s
  where s.storyboard_id = p_storyboard and s.archived_at is null
$$;

create or replace function private.approvals_storyboard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.subject_type = 'storyboard' then
    if new.stage <> 'storyboard' then
      raise exception 'storyboard decisions belong to the storyboard stage' using errcode = 'check_violation';
    end if;
    new.reviewed_versions := private.storyboard_snapshot(new.subject_id);
    if new.decision = 'approved' and new.reviewed_versions = '{}'::jsonb then
      raise exception 'storyboard_empty: add at least one scene first' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
-- Runs after approvals_zz_stage4, which clears reviewed_versions for other stages.
create trigger approvals_zz_storyboard before insert on public.approvals
  for each row execute function private.approvals_storyboard();

-- Decisions are ordered by time; use the real clock so two decisions in one transaction never tie.
create or replace function private.approvals_timestamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := clock_timestamp();
  return new;
end;
$$;
create trigger approvals_zzz_timestamp before insert on public.approvals
  for each row execute function private.approvals_timestamp();

create or replace function public.storyboard_status(p_storyboard uuid)
returns table (decision public.approval_status, decided_at timestamptz, current boolean, changed_scenes uuid[])
language sql
stable
security invoker
set search_path = ''
as $$
  with latest as (
    select a.decision, a.created_at, a.reviewed_versions
    from public.approvals a
    where a.subject_type = 'storyboard' and a.subject_id = p_storyboard
    order by a.created_at desc, a.id desc
    limit 1
  ), now_using as (select private.storyboard_snapshot(p_storyboard) as snap)
  select l.decision, l.created_at, l.reviewed_versions = n.snap,
         array(
           select k::uuid from jsonb_each_text(n.snap) e(k, v)
           where (l.reviewed_versions ->> k) is distinct from v
           union
           select k::uuid from jsonb_each_text(l.reviewed_versions) e(k, v)
           where not (n.snap ? k)
         )
  from latest l cross join now_using n
$$;

revoke all on function public.storyboard_status(uuid) from public, anon;
grant execute on function public.storyboard_status(uuid) to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.can_edit_workspace(uuid) to authenticated;
grant execute on function private.month_start() to authenticated;
grant execute on function private.valid_beats(jsonb) to authenticated, service_role;
grant execute on function private.valid_script_blocks(jsonb) to authenticated, service_role;
grant execute on function private.word_count(text) to authenticated;
grant execute on function private.stage4_snapshot(uuid) to authenticated;
grant execute on function private.storyboard_snapshot(uuid) to authenticated;
