-- =====================================================================
-- AI Video Factory: Phase 3c/3d — price list, cost estimate and production readiness.
-- Spec §11 (never assume a cost), §12, §17 Phase 3. Nothing here spends money or calls a provider.
-- =====================================================================

create table public.provider_prices (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete restrict,
  -- A candidate service; it can be priced before it is connected (Phase 4 links it to a provider).
  provider_label text not null check (char_length(provider_label) between 1 and 100),
  provider_id    uuid references public.providers (id) on delete restrict,
  capability     text not null check (capability in ('image', 'video_second', 'voice_1k_chars', 'transcription_minute')),
  unit_cost_usd  numeric(12, 4) check (unit_cost_usd >= 0),  -- null = unknown, never treated as free
  source_url     text check (source_url is null or source_url ~* '^https?://'),
  checked_on     date,
  notes          text not null default '' check (char_length(notes) <= 2000),
  is_default     boolean not null default false,
  archived_at    timestamptz,
  created_by     uuid references auth.users (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (unit_cost_usd is null or (source_url is not null and checked_on is not null)),
  check (not is_default or archived_at is null)
);
create unique index provider_prices_label_idx on public.provider_prices (workspace_id, lower(provider_label), capability)
  where archived_at is null;
create unique index provider_prices_default_idx on public.provider_prices (workspace_id, capability)
  where is_default;

create or replace function private.provider_prices_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := (select auth.uid());
  elsif new.workspace_id is distinct from old.workspace_id then
    raise exception 'prices cannot move between workspaces' using errcode = 'check_violation';
  end if;
  if new.provider_id is not null and not exists (
    select 1 from public.providers where id = new.provider_id and workspace_id = new.workspace_id
  ) then
    raise exception 'provider not found' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger guard before insert or update on public.provider_prices
  for each row execute function private.provider_prices_guard();
create trigger set_updated_at before update on public.provider_prices
  for each row execute function private.set_updated_at();
create trigger no_delete before delete on public.provider_prices
  for each row execute function private.forbid_change();
create trigger audit_insert after insert on public.provider_prices
  for each row execute function private.audit_row('provider_price');
create trigger audit_update after update on public.provider_prices
  for each row execute function private.audit_changes('provider_price');

alter table public.provider_prices enable row level security;
revoke all on public.provider_prices from anon, authenticated, service_role;
create policy "members read" on public.provider_prices for select to authenticated
  using ((select private.is_workspace_member(workspace_id)));
create policy "editors insert" on public.provider_prices for insert to authenticated
  with check ((select private.can_edit_workspace(workspace_id)));
create policy "editors update" on public.provider_prices for update to authenticated
  using ((select private.can_edit_workspace(workspace_id))) with check ((select private.can_edit_workspace(workspace_id)));
grant select on public.provider_prices to authenticated;
grant select, insert, update on public.provider_prices to service_role;
grant insert (workspace_id, provider_label, provider_id, capability, unit_cost_usd, source_url, checked_on, notes, is_default)
  on public.provider_prices to authenticated;
grant update (provider_label, provider_id, unit_cost_usd, source_url, checked_on, notes, is_default, archived_at)
  on public.provider_prices to authenticated;

-- ---------------------------------------------------------------------
-- Planned usage of one scene version (the same rules the UI shows).
-- ---------------------------------------------------------------------
create or replace function private.scene_usage(v public.scene_versions)
returns table (images integer, video_seconds numeric, voice_chars integer, transcription_minutes numeric)
language sql
immutable
set search_path = ''
as $$
  select
    case when v.production_approach in ('stills_and_motion', 'video_clip') then v.planned_images else 0 end,
    case when v.production_approach = 'video_clip' then v.planned_video_seconds else 0 end,
    case when v.voice_over then char_length(v.script_reference) else 0 end,
    case when v.voice_over then round(coalesce(v.duration_seconds, 0) / 60.0, 3) else 0 end
$$;

-- ---------------------------------------------------------------------
-- Cost estimate for a storyboard, against the default price per capability and every budget limit.
-- Runs as the caller, so Row Level Security applies.
-- ---------------------------------------------------------------------
create or replace function public.estimate_storyboard_cost(p_storyboard uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  board public.storyboards;
  prices jsonb;
  scenes jsonb;
  t_images numeric;
  t_video numeric;
  t_voice numeric;
  t_trans numeric;
  unknown text[] := '{}';
  known_cost numeric := 0;
  b record;
  alloc numeric;
  project_spent numeric;
  reasons text[] := '{}';
begin
  select * into board from public.storyboards where id = p_storyboard;
  if board.id is null then
    raise exception 'storyboard not found' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_object_agg(capability, jsonb_build_object(
           'label', provider_label, 'unit_cost_usd', unit_cost_usd, 'checked_on', checked_on, 'source_url', source_url)), '{}'::jsonb)
  into prices
  from public.provider_prices where workspace_id = board.workspace_id and is_default;

  with u as (
    select s.id, s.position, v.title, x.*
    from public.scenes s
    join public.scene_versions v on v.id = s.current_version_id
    cross join lateral private.scene_usage(v) x
    where s.storyboard_id = p_storyboard and s.archived_at is null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'scene_id', id, 'position', position, 'title', title, 'images', images, 'video_seconds', video_seconds,
           'voice_chars', voice_chars, 'transcription_minutes', transcription_minutes) order by position), '[]'::jsonb),
         coalesce(sum(images), 0), coalesce(sum(video_seconds), 0),
         coalesce(sum(voice_chars), 0), coalesce(sum(transcription_minutes), 0)
  into scenes, t_images, t_video, t_voice, t_trans
  from u;

  -- capability → quantity
  declare
    cap text;
    qty numeric;
    unit numeric;
  begin
    for cap, qty in select * from (values
      ('image', t_images), ('video_second', t_video),
      ('voice_1k_chars', t_voice / 1000.0), ('transcription_minute', t_trans)
    ) q(c, n) loop
      if qty > 0 then
        unit := (prices -> cap ->> 'unit_cost_usd')::numeric;
        if unit is null then
          unknown := unknown || cap;
        else
          known_cost := known_cost + unit * qty;
        end if;
      end if;
    end loop;
  end;
  known_cost := round(known_cost, 4);

  select * into b from public.budget_status() where workspace_id = board.workspace_id;
  select budget_allocation_usd into alloc from public.projects where id = board.project_id;
  select coalesce(sum(coalesce(actual_usd, estimated_usd)), 0) into project_spent
  from public.budget_reservations where project_id = board.project_id and status <> 'released';

  if cardinality(unknown) > 0 then
    reasons := reasons || ('Prices unknown for: ' || array_to_string(unknown, ', '));
  end if;
  if b.workspace_id is null then
    reasons := reasons || 'No budget is set up.'::text;
  else
    if known_cost > b.remaining_usd then
      reasons := reasons || format('Over the monthly budget: $%s needed, $%s left of $%s.', known_cost, round(b.remaining_usd, 2), b.monthly_limit_usd);
    end if;
    if b.per_video_limit_usd is not null and project_spent + known_cost > b.per_video_limit_usd then
      reasons := reasons || format('Over the per-video limit of $%s.', b.per_video_limit_usd);
    end if;
  end if;
  if alloc is not null and project_spent + known_cost > alloc then
    reasons := reasons || format('Over the project budget of $%s.', alloc);
  end if;

  return jsonb_build_object(
    'storyboard_id', p_storyboard,
    'scenes', scenes,
    'totals', jsonb_build_object('images', t_images, 'video_seconds', t_video, 'voice_chars', t_voice,
                                 'transcription_minutes', t_trans),
    'prices', prices,
    'known_cost_usd', known_cost,
    'unknown', to_jsonb(unknown),
    'complete', cardinality(unknown) = 0,
    'budget', jsonb_build_object('monthly_limit_usd', b.monthly_limit_usd, 'remaining_usd', b.remaining_usd,
                                 'per_video_limit_usd', b.per_video_limit_usd, 'project_allocation_usd', alloc,
                                 'project_spent_usd', project_spent),
    'fits_budget', cardinality(reasons) = 0,
    'problems', to_jsonb(reasons),
    'estimated_at', now()
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Production readiness: every check a storyboard must pass before Phase 4 may produce it.
-- Reports only; it starts nothing.
-- ---------------------------------------------------------------------
create or replace function public.production_readiness(p_storyboard uuid)
returns table (sort integer, item text, ok boolean, detail text)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  board public.storyboards;
  proj public.projects;
  aspect text;
  d public.approval_status;
  cur boolean;
  missing text;
  est jsonb;
begin
  select * into board from public.storyboards where id = p_storyboard;
  if board.id is null then
    raise exception 'storyboard not found' using errcode = 'P0002';
  end if;
  select * into proj from public.projects where id = board.project_id;
  aspect := case when proj.video_format = 'long_horizontal_16_9' then '16:9' else '9:16' end;

  -- 1. Story concept approved, with a passed originality review still on the current concept version
  select a.decision into d from public.approvals a
  where a.project_id = proj.id and a.stage = 'research_concept' and a.subject_type is null
  order by a.created_at desc, a.id desc limit 1;
  cur := exists (
    select 1 from public.story_concepts c
    cross join lateral (
      select r.decision from public.originality_reviews r where r.concept_version_id = c.current_version_id
      order by r.created_at desc, r.id desc limit 1
    ) latest
    where c.project_id = proj.id and c.archived_at is null and latest.decision = 'passed'
  );
  sort := 1; item := 'Story concept approved (stage 1)';
  ok := coalesce(d = 'approved' and cur, false);
  detail := case when d is distinct from 'approved' then 'Not approved yet.'
                 when not cur then 'The concept changed and needs a new originality review and approval.' else 'Approved.' end;
  return next;

  -- 2. Script approved
  d := null;
  select s.approval_status into d from public.scripts s
  where s.project_id = proj.id and s.archived_at is null order by s.created_at limit 1;
  sort := 2; item := 'Script approved (stage 2)'; ok := coalesce(d = 'approved', false);
  detail := case when d is null then 'No script yet.' when d = 'approved' then 'Approved.' else 'The current script version is not approved.' end;
  return next;

  -- 3. Storyboard approved and unchanged since
  d := null; cur := null;
  select st.decision, st.current into d, cur from public.storyboard_status(p_storyboard) st;
  sort := 3; item := 'Storyboard approved (stage 3)'; ok := coalesce(d = 'approved' and cur, false);
  detail := case when d is distinct from 'approved' then 'Not approved yet.'
                 when not cur then 'Scenes changed since approval; approve again.' else 'Approved and unchanged.' end;
  return next;

  -- 4. Character and visual style approved and unchanged since
  d := null; cur := null;
  select st.decision, st.current into d, cur from public.stage4_status(proj.id) st;
  sort := 4; item := 'Characters and visual style approved (stage 4)'; ok := coalesce(d = 'approved' and cur, false);
  detail := case when d is distinct from 'approved' then 'Not approved yet.'
                 when not cur then 'The style or cast changed since approval; approve again.' else 'Approved and unchanged.' end;
  return next;

  -- 5. Every active scene has complete production instructions
  select string_agg(format('%s. %s (%s)', s.position, v.title, array_to_string(array_remove(array[
           case when trim(v.description) = '' then 'description' end,
           case when trim(v.background) = '' then 'background' end,
           case when trim(v.shot_size) = '' and trim(v.camera_instructions) = '' then 'camera' end,
           case when trim(v.lighting_preset) = '' and trim(v.lighting) = '' then 'lighting' end,
           case when v.duration_seconds is null then 'duration' end,
           case when v.aspect_ratio <> aspect then 'aspect ratio ' || v.aspect_ratio || ' ≠ ' || aspect end,
           case when v.production_approach is null then 'planned outputs' end,
           case when trim(v.generation_prompt) = '' then 'prompt' end
         ], null), ', ')), '; ' order by s.position)
  into missing
  from public.scenes s join public.scene_versions v on v.id = s.current_version_id
  where s.storyboard_id = p_storyboard and s.archived_at is null
    and (trim(v.description) = '' or trim(v.background) = '' or (trim(v.shot_size) = '' and trim(v.camera_instructions) = '')
         or (trim(v.lighting_preset) = '' and trim(v.lighting) = '') or v.duration_seconds is null or v.aspect_ratio <> aspect
         or v.production_approach is null or trim(v.generation_prompt) = '');
  sort := 5; item := 'Every scene has complete instructions'; ok := missing is null;
  detail := coalesce('Missing: ' || missing, 'Complete.');
  return next;

  -- 6. Every character used in a scene is in the cast
  select string_agg(distinct cv.name, ', ') into missing
  from public.scenes s
  join public.scene_versions v on v.id = s.current_version_id
  cross join lateral unnest(v.character_ids) as cid
  join public.characters c on c.id = cid
  join public.character_versions cv on cv.id = c.current_version_id
  where s.storyboard_id = p_storyboard and s.archived_at is null
    and not exists (select 1 from public.project_cast pc where pc.project_id = proj.id and pc.character_id = cid and pc.removed_at is null);
  sort := 6; item := 'Scene characters are in the cast'; ok := missing is null;
  detail := coalesce('Not in the cast: ' || missing, 'All in the cast.');
  return next;

  -- 7. Every cast member has a reference image
  select string_agg(cv.name, ', ') into missing
  from public.project_cast pc
  join public.characters c on c.id = pc.character_id
  join public.character_versions cv on cv.id = c.current_version_id
  where pc.project_id = proj.id and pc.removed_at is null and cardinality(cv.reference_asset_ids) = 0;
  sort := 7; item := 'Cast members have reference images'; ok := missing is null;
  detail := coalesce('No reference image: ' || missing, 'All have at least one.');
  return next;

  -- 8 and 9. Cost estimate complete and within every budget limit
  est := public.estimate_storyboard_cost(p_storyboard);
  sort := 8; item := 'Cost estimate is complete'; ok := coalesce((est ->> 'complete')::boolean, false);
  detail := case when ok then format('Estimated $%s.', est ->> 'known_cost_usd')
                 else 'Prices unknown for: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(est -> 'unknown') x) end;
  return next;
  sort := 9; item := 'Estimate fits the budget'; ok := coalesce((est ->> 'fits_budget')::boolean, false);
  detail := case when ok then 'Within all limits.' else (select string_agg(x, ' ') from jsonb_array_elements_text(est -> 'problems') x) end;
  return next;
end;
$$;

revoke all on function public.estimate_storyboard_cost(uuid), public.production_readiness(uuid) from public, anon;
grant execute on function public.estimate_storyboard_cost(uuid), public.production_readiness(uuid) to authenticated;
-- The estimate reads the budget status as the caller.
grant execute on function public.budget_status() to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.can_edit_workspace(uuid) to authenticated;
grant execute on function private.month_start() to authenticated;
grant execute on function private.valid_beats(jsonb) to authenticated, service_role;
grant execute on function private.valid_script_blocks(jsonb) to authenticated, service_role;
grant execute on function private.word_count(text) to authenticated;
grant execute on function private.stage4_snapshot(uuid) to authenticated;
grant execute on function private.storyboard_snapshot(uuid) to authenticated;
grant execute on function private.scene_usage(public.scene_versions) to authenticated;
