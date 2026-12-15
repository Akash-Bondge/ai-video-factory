-- =====================================================================
-- AI Video Factory: Phase 1c
-- Approvals, providers, budgets and enforcement, usage records, background jobs,
-- job logs, backup runs, and asset deletion (files removed, record kept).
-- Spec: docs/requirements-v3.md sections 8, 10, 11, 12, 13, 16.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Generic audit of changed columns (budgets, providers)
-- ---------------------------------------------------------------------
create or replace function private.audit_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  diff jsonb := '{}'::jsonb;
  k text;
begin
  for k in select jsonb_object_keys(to_jsonb(new)) loop
    if k not in ('updated_at') and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
      diff := diff || jsonb_build_object(k, jsonb_build_object('from', to_jsonb(old) -> k, 'to', to_jsonb(new) -> k));
    end if;
  end loop;
  if diff <> '{}'::jsonb then
    perform private.write_audit(new.workspace_id, tg_argv[0] || '.updated', tg_argv[0], new.id, diff);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Approvals (spec section 12): append-only decision records
-- ---------------------------------------------------------------------
create type public.approval_stage as enum (
  'research_concept', 'script', 'storyboard', 'character_style',
  'scene', 'final_render', 'youtube_metadata', 'final_publishing'
);

create table public.approvals (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  project_id   uuid not null references public.projects (id) on delete restrict,
  stage        public.approval_stage not null,
  subject_type text check (subject_type in ('scene', 'character', 'storyboard')),
  subject_id   uuid,
  decision     public.approval_status not null,
  comments     text not null default '' check (char_length(comments) <= 5000),
  reviewer_id  uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  check ((subject_type is null) = (subject_id is null)),
  check (decision <> 'rejected' or char_length(trim(comments)) > 0)
);
create index approvals_project_stage_idx on public.approvals (project_id, stage, created_at desc);
create index approvals_subject_idx on public.approvals (subject_id);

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
  if new.subject_type = 'scene' and not exists (
    select 1 from public.scenes s join public.storyboards b on b.id = s.storyboard_id
    where s.id = new.subject_id and b.project_id = new.project_id
  ) then
    raise exception 'scene does not belong to this project' using errcode = 'foreign_key_violation';
  end if;
  if new.subject_type = 'storyboard' and not exists (
    select 1 from public.storyboards where id = new.subject_id and project_id = new.project_id
  ) then
    raise exception 'storyboard does not belong to this project' using errcode = 'foreign_key_violation';
  end if;
  if new.subject_type = 'character' and not exists (
    select 1 from public.characters where id = new.subject_id and workspace_id = ws
  ) then
    raise exception 'character not found' using errcode = 'foreign_key_violation';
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
  end if;
  perform private.write_audit(new.workspace_id, 'approval.' || new.decision::text, 'approval', new.id,
    jsonb_build_object('stage', new.stage, 'project_id', new.project_id,
                       'subject_type', new.subject_type, 'subject_id', new.subject_id));
  return new;
end;
$$;

create trigger approvals_prepare before insert on public.approvals
  for each row execute function private.approvals_prepare();
create trigger approvals_apply after insert on public.approvals
  for each row execute function private.approvals_apply();
create trigger approvals_append_only before update or delete on public.approvals
  for each row execute function private.forbid_change();

-- A new scene version needs a fresh review: an approval applies to the version that was reviewed.
create or replace function private.scene_version_resets_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.version_number > 1 then
    update public.scenes set approval_status = 'pending_review'
    where id = new.scene_id and approval_status <> 'pending_review';
  end if;
  return new;
end;
$$;
create trigger scene_version_resets_approval after insert on public.scene_versions
  for each row execute function private.scene_version_resets_approval();

-- ---------------------------------------------------------------------
-- Providers (only the built-in dummy provider in Phase 1)
-- ---------------------------------------------------------------------
create table public.providers (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null references public.workspaces (id) on delete restrict,
  key                    text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  name                   text not null check (char_length(name) between 1 and 100),
  enabled                boolean not null default false,
  cost_known             boolean not null default false,
  manual_review_approved boolean not null default false,
  unit_cost_usd          numeric(12, 4) check (unit_cost_usd >= 0),
  monthly_limit_usd      numeric(12, 4) check (monthly_limit_usd >= 0),
  notes                  text not null default '' check (char_length(notes) <= 2000),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (workspace_id, key),
  check (not cost_known or unit_cost_usd is not null)
);
create trigger providers_updated_at before update on public.providers
  for each row execute function private.set_updated_at();
create trigger providers_no_delete before delete on public.providers
  for each row execute function private.forbid_change();
create trigger providers_audit after update on public.providers
  for each row execute function private.audit_changes('provider');

-- ---------------------------------------------------------------------
-- Budgets (one row per workspace). Limits start at $0: nothing paid can run
-- until the owner sets a limit. Changes are confirmed in the UI and audited.
-- ---------------------------------------------------------------------
create table public.budgets (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null unique references public.workspaces (id) on delete restrict,
  monthly_limit_usd   numeric(12, 4) not null default 0 check (monthly_limit_usd >= 0),
  per_video_limit_usd numeric(12, 4) check (per_video_limit_usd >= 0),
  alert_threshold     numeric(4, 3) not null default 0.8 check (alert_threshold > 0 and alert_threshold < 1),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create trigger budgets_updated_at before update on public.budgets
  for each row execute function private.set_updated_at();
create trigger budgets_no_delete before delete on public.budgets
  for each row execute function private.forbid_change();
create trigger budgets_audit after update on public.budgets
  for each row execute function private.audit_changes('budget');

create type public.reservation_status as enum ('reserved', 'settled', 'released');

create table public.budget_reservations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete restrict,
  project_id    uuid references public.projects (id) on delete restrict,
  provider_id   uuid not null references public.providers (id) on delete restrict,
  job_id        uuid,
  estimated_usd numeric(12, 4) not null check (estimated_usd >= 0),
  actual_usd    numeric(12, 4) check (actual_usd >= 0),
  status        public.reservation_status not null default 'reserved',
  created_at    timestamptz not null default now(),
  settled_at    timestamptz
);
create index budget_reservations_month_idx on public.budget_reservations (workspace_id, created_at);
create index budget_reservations_project_idx on public.budget_reservations (project_id);
create trigger budget_reservations_no_delete before delete on public.budget_reservations
  for each row execute function private.forbid_change();

create table public.usage_records (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete restrict,
  project_id     uuid references public.projects (id) on delete restrict,
  provider_id    uuid references public.providers (id) on delete restrict,
  job_id         uuid,
  reservation_id uuid references public.budget_reservations (id) on delete restrict,
  operation      text not null check (char_length(operation) between 1 and 100),
  units          numeric(14, 4) not null default 1,
  estimated_usd  numeric(12, 4),
  cost_usd       numeric(12, 4) not null check (cost_usd >= 0),
  created_at     timestamptz not null default now()
);
create index usage_records_workspace_idx on public.usage_records (workspace_id, created_at desc);
create trigger usage_records_append_only before update or delete on public.usage_records
  for each row execute function private.forbid_change();

-- New workspaces get a budget row ($0) and the dummy provider.
create or replace function private.seed_workspace_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.budgets (workspace_id) values (new.id) on conflict do nothing;
  insert into public.providers (workspace_id, key, name, enabled, cost_known, unit_cost_usd, notes)
  values (new.id, 'dummy', 'Dummy provider (no network, fake costs)', true, true, 0.40,
          'Built-in test provider. Makes no network calls and spends no real money.')
  on conflict do nothing;
  return new;
end;
$$;
create trigger workspaces_seed_defaults after insert on public.workspaces
  for each row execute function private.seed_workspace_defaults();

insert into public.budgets (workspace_id) select id from public.workspaces on conflict do nothing;
insert into public.providers (workspace_id, key, name, enabled, cost_known, unit_cost_usd, notes)
select id, 'dummy', 'Dummy provider (no network, fake costs)', true, true, 0.40,
       'Built-in test provider. Makes no network calls and spends no real money.'
from public.workspaces on conflict do nothing;

-- Money spent or held this calendar month (UTC).
create or replace function private.month_start()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select date_trunc('month', now() at time zone 'utc') at time zone 'utc' $$;

-- Atomically check every limit and hold the estimated cost. Raises 'budget_exceeded: …' when blocked.
create or replace function public.reserve_budget(
  p_workspace uuid, p_project uuid, p_provider uuid, p_estimated numeric, p_job uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.budgets;
  pr public.providers;
  proj_alloc numeric;
  spent numeric;
  rid uuid;
begin
  select * into b from public.budgets where workspace_id = p_workspace for update;  -- serialises reservations
  if b.id is null then
    raise exception 'budget_exceeded: no budget configured' using errcode = 'P0001';
  end if;
  select * into pr from public.providers where id = p_provider and workspace_id = p_workspace;
  if pr.id is null or not pr.enabled then
    raise exception 'provider_unavailable: provider is not enabled' using errcode = 'P0001';
  end if;
  if p_estimated is null or not pr.cost_known then
    if not pr.manual_review_approved then
      raise exception 'manual_review_required: cost of this provider is unknown' using errcode = 'P0001';
    end if;
  end if;
  p_estimated := coalesce(p_estimated, 0);
  if p_estimated < 0 then
    raise exception 'invalid estimate' using errcode = 'P0001';
  end if;

  select coalesce(sum(coalesce(actual_usd, estimated_usd)), 0) into spent
  from public.budget_reservations
  where workspace_id = p_workspace and status <> 'released' and created_at >= private.month_start();
  if spent + p_estimated > b.monthly_limit_usd then
    raise exception 'budget_exceeded: monthly limit of $% would be exceeded ($% used, $% needed)',
      b.monthly_limit_usd, round(spent, 2), p_estimated using errcode = 'P0001';
  end if;

  if pr.monthly_limit_usd is not null then
    select coalesce(sum(coalesce(actual_usd, estimated_usd)), 0) into spent
    from public.budget_reservations
    where provider_id = p_provider and status <> 'released' and created_at >= private.month_start();
    if spent + p_estimated > pr.monthly_limit_usd then
      raise exception 'budget_exceeded: % monthly limit of $% would be exceeded', pr.name, pr.monthly_limit_usd
        using errcode = 'P0001';
    end if;
  end if;

  if p_project is not null then
    select budget_allocation_usd into proj_alloc from public.projects
    where id = p_project and workspace_id = p_workspace;
    if not found then
      raise exception 'project not found' using errcode = 'P0001';
    end if;
    select coalesce(sum(coalesce(actual_usd, estimated_usd)), 0) into spent
    from public.budget_reservations where project_id = p_project and status <> 'released';
    if proj_alloc is not null and spent + p_estimated > proj_alloc then
      raise exception 'budget_exceeded: project budget of $% would be exceeded', proj_alloc using errcode = 'P0001';
    end if;
    if b.per_video_limit_usd is not null and spent + p_estimated > b.per_video_limit_usd then
      raise exception 'budget_exceeded: per-video limit of $% would be exceeded', b.per_video_limit_usd
        using errcode = 'P0001';
    end if;
  end if;

  insert into public.budget_reservations (workspace_id, project_id, provider_id, job_id, estimated_usd)
  values (p_workspace, p_project, p_provider, p_job, p_estimated)
  returning id into rid;
  return rid;
end;
$$;

-- Record the actual cost after an operation.
create or replace function public.settle_budget(p_reservation uuid, p_actual numeric, p_operation text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.budget_reservations;
begin
  update public.budget_reservations
  set status = 'settled', actual_usd = p_actual, settled_at = now()
  where id = p_reservation and status = 'reserved'
  returning * into r;
  if r.id is null then
    raise exception 'reservation not open' using errcode = 'P0001';
  end if;
  insert into public.usage_records (workspace_id, project_id, provider_id, job_id, reservation_id,
                                    operation, estimated_usd, cost_usd)
  values (r.workspace_id, r.project_id, r.provider_id, r.job_id, r.id, p_operation, r.estimated_usd, p_actual);
end;
$$;

create or replace function public.release_budget(p_reservation uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.budget_reservations set status = 'released', settled_at = now()
  where id = p_reservation and status = 'reserved';
$$;

-- What the dashboard shows (runs as the caller, so RLS applies).
create or replace function public.budget_status()
returns table (
  workspace_id uuid, monthly_limit_usd numeric, per_video_limit_usd numeric, alert_threshold numeric,
  spent_this_month_usd numeric, held_usd numeric, remaining_usd numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.workspace_id, b.monthly_limit_usd, b.per_video_limit_usd, b.alert_threshold,
         coalesce(sum(r.actual_usd) filter (where r.status = 'settled'), 0),
         coalesce(sum(r.estimated_usd) filter (where r.status = 'reserved'), 0),
         greatest(b.monthly_limit_usd - coalesce(sum(coalesce(r.actual_usd, r.estimated_usd))
                  filter (where r.status <> 'released'), 0), 0)
  from public.budgets b
  left join public.budget_reservations r
    on r.workspace_id = b.workspace_id and r.created_at >= private.month_start()
  group by b.workspace_id, b.monthly_limit_usd, b.per_video_limit_usd, b.alert_threshold;
$$;

-- ---------------------------------------------------------------------
-- Background jobs (D-007): claimed by one worker with SKIP LOCKED and a lease
-- ---------------------------------------------------------------------
create type public.job_status as enum ('queued', 'running', 'paused', 'succeeded', 'failed', 'cancelled', 'blocked');

create table public.jobs (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete restrict,
  project_id       uuid not null references public.projects (id) on delete restrict,
  scene_id         uuid references public.scenes (id) on delete restrict,
  provider_id      uuid not null references public.providers (id) on delete restrict,
  kind             text not null check (kind ~ '^[a-z0-9_.]{2,60}$'),
  label            text not null default '' check (char_length(label) <= 200),
  payload          jsonb not null default '{}'::jsonb check (pg_column_size(payload) <= 65536),
  result           jsonb,
  status           public.job_status not null default 'queued',
  progress         integer not null default 0 check (progress between 0 and 100),
  priority         integer not null default 0,
  attempts         integer not null default 0,
  max_attempts     integer not null default 3 check (max_attempts between 1 and 10),
  timeout_seconds  integer not null default 600 check (timeout_seconds between 5 and 86400),
  run_after        timestamptz not null default now(),
  locked_by        text,
  lease_expires_at timestamptz,
  heartbeat_at     timestamptz,
  cancel_requested boolean not null default false,
  idempotency_key  text check (char_length(idempotency_key) <= 200),
  estimated_cost_usd numeric(12, 4),
  reservation_id   uuid references public.budget_reservations (id),
  last_error       text check (char_length(last_error) <= 2000),
  created_by       uuid references auth.users (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  started_at       timestamptz,
  finished_at      timestamptz,
  updated_at       timestamptz not null default now()
);
create unique index jobs_idempotency_idx on public.jobs (workspace_id, idempotency_key) where idempotency_key is not null;
create index jobs_claim_idx on public.jobs (status, run_after, priority desc, created_at);
create index jobs_project_idx on public.jobs (project_id, created_at desc);

create or replace function private.jobs_prepare()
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
  if not exists (select 1 from public.providers where id = new.provider_id and workspace_id = ws) then
    raise exception 'provider not found' using errcode = 'foreign_key_violation';
  end if;
  if new.scene_id is not null and not exists (
    select 1 from public.scenes s join public.storyboards b on b.id = s.storyboard_id
    where s.id = new.scene_id and b.project_id = new.project_id
  ) then
    raise exception 'scene does not belong to this project' using errcode = 'foreign_key_violation';
  end if;
  new.workspace_id := ws;
  -- Server-controlled fields: a client cannot pre-set them.
  new.status := 'queued';
  new.progress := 0;
  new.attempts := 0;
  new.result := null;
  new.locked_by := null;
  new.lease_expires_at := null;
  new.cancel_requested := false;
  new.reservation_id := null;
  new.created_by := coalesce((select auth.uid()), new.created_by);
  new.created_at := clock_timestamp();
  return new;
end;
$$;
create trigger jobs_prepare before insert on public.jobs
  for each row execute function private.jobs_prepare();
create trigger jobs_updated_at before update on public.jobs
  for each row execute function private.set_updated_at();
create trigger jobs_no_delete before delete on public.jobs
  for each row execute function private.forbid_change();
create trigger jobs_audit after insert on public.jobs
  for each row execute function private.audit_row('job');

create table public.job_logs (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  job_id       uuid not null references public.jobs (id) on delete restrict,
  level        text not null check (level in ('info', 'warning', 'error')),
  message      text not null check (char_length(message) <= 2000),
  created_at   timestamptz not null default now()
);
create index job_logs_job_idx on public.job_logs (job_id, id);
create trigger job_logs_append_only before update or delete on public.job_logs
  for each row execute function private.forbid_change();

create or replace function private.job_log(p_job uuid, p_level text, p_message text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.job_logs (workspace_id, job_id, level, message)
  select workspace_id, id, p_level, left(p_message, 2000) from public.jobs where id = p_job;
$$;

-- Worker: take the next runnable job, or one whose lease expired (worker crashed).
create or replace function public.claim_job(p_worker text, p_lease_seconds integer default 60)
returns setof public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.jobs;
  recovered boolean;
begin
  select * into j from public.jobs
  where (status = 'queued' and run_after <= now())
     or (status = 'running' and lease_expires_at < now())
  order by priority desc, created_at, id
  for update skip locked
  limit 1;
  if j.id is null then
    return;
  end if;
  recovered := j.status = 'running';
  if recovered and j.attempts >= j.max_attempts then
    update public.jobs set status = 'failed', finished_at = now(), locked_by = null, lease_expires_at = null,
      last_error = 'Worker stopped during the last attempt; no attempts left'
    where id = j.id;
    if j.reservation_id is not null then
      perform public.release_budget(j.reservation_id);
    end if;
    perform private.job_log(j.id, 'error', 'Worker stopped during the last attempt; marked failed');
    return;
  end if;
  update public.jobs
  set status = 'running', attempts = attempts + 1, locked_by = p_worker,
      lease_expires_at = now() + make_interval(secs => p_lease_seconds), heartbeat_at = now(),
      started_at = coalesce(started_at, now())
  where id = j.id
  returning * into j;
  perform private.job_log(j.id, case when recovered then 'warning' else 'info' end,
    case when recovered then 'Recovered after the worker stopped; attempt ' else 'Started attempt ' end
    || j.attempts || ' of ' || j.max_attempts);
  return next j;
end;
$$;

-- Worker: extend the lease and report progress. Returns true if the user asked to cancel.
create or replace function public.heartbeat_job(p_job uuid, p_worker text, p_progress integer,
                                                p_lease_seconds integer default 60)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  cancel boolean;
begin
  update public.jobs
  set progress = greatest(0, least(100, p_progress)), heartbeat_at = now(),
      lease_expires_at = now() + make_interval(secs => p_lease_seconds)
  where id = p_job and locked_by = p_worker and status = 'running'
  returning cancel_requested into cancel;
  if cancel is null then
    raise exception 'job is no longer held by this worker' using errcode = 'P0001';
  end if;
  return cancel;
end;
$$;

-- Worker: hold budget for a job (reused across retries). Marks the job blocked if over budget.
create or replace function public.reserve_job_budget(p_job uuid, p_worker text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.jobs;
  pr public.providers;
  rid uuid;
begin
  select * into j from public.jobs where id = p_job and locked_by = p_worker and status = 'running';
  if j.id is null then
    raise exception 'job is no longer held by this worker' using errcode = 'P0001';
  end if;
  if j.reservation_id is not null then
    return true;
  end if;
  select * into pr from public.providers where id = j.provider_id;
  begin
    rid := public.reserve_budget(j.workspace_id, j.project_id, j.provider_id,
                                 case when pr.cost_known then pr.unit_cost_usd end, j.id);
  exception when sqlstate 'P0001' then
    update public.jobs set status = 'blocked', finished_at = now(), locked_by = null, lease_expires_at = null,
      last_error = sqlerrm, estimated_cost_usd = pr.unit_cost_usd
    where id = j.id;
    perform private.job_log(j.id, 'error', 'Blocked: ' || sqlerrm);
    perform private.write_audit(j.workspace_id, 'budget.blocked', 'job', j.id, jsonb_build_object('reason', sqlerrm));
    return false;
  end;
  update public.jobs set reservation_id = rid, estimated_cost_usd = pr.unit_cost_usd where id = j.id;
  perform private.job_log(j.id, 'info', 'Budget reserved: $' || coalesce(pr.unit_cost_usd, 0));
  return true;
end;
$$;

-- Worker: finish an attempt. Failed attempts are retried with backoff until max_attempts.
create or replace function public.finish_job(
  p_job uuid, p_worker text, p_outcome text, p_result jsonb default null, p_error text default null,
  p_actual_cost numeric default null
)
returns public.job_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.jobs;
  final public.job_status;
begin
  select * into j from public.jobs where id = p_job and locked_by = p_worker and status = 'running' for update;
  if j.id is null then
    raise exception 'job is no longer held by this worker' using errcode = 'P0001';
  end if;

  if p_outcome = 'succeeded' then
    final := 'succeeded';
    if j.reservation_id is not null then
      perform public.settle_budget(j.reservation_id, coalesce(p_actual_cost, j.estimated_cost_usd, 0), j.kind);
    end if;
  elsif p_outcome = 'cancelled' then
    final := 'cancelled';
  elsif p_outcome = 'failed' and j.attempts < j.max_attempts then
    final := 'queued';
  elsif p_outcome = 'failed' then
    final := 'failed';
  else
    raise exception 'unknown outcome %', p_outcome using errcode = 'P0001';
  end if;

  if final in ('cancelled', 'failed') and j.reservation_id is not null then
    perform public.release_budget(j.reservation_id);
  end if;

  update public.jobs
  set status = final,
      progress = case when final = 'succeeded' then 100 else progress end,
      result = coalesce(p_result, result),
      last_error = left(p_error, 2000),
      locked_by = null, lease_expires_at = null,
      run_after = case when final = 'queued' then now() + make_interval(secs => least(300, 5 * power(2, j.attempts)::int)) else run_after end,
      reservation_id = case when final in ('cancelled', 'failed') then null else reservation_id end,
      finished_at = case when final = 'queued' then null else now() end
  where id = j.id;

  perform private.job_log(j.id, case when final in ('succeeded', 'cancelled') then 'info' when final = 'queued' then 'warning' else 'error' end,
    case final
      when 'succeeded' then 'Succeeded'
      when 'cancelled' then 'Cancelled'
      when 'queued' then 'Attempt ' || j.attempts || ' failed: ' || coalesce(p_error, 'unknown error') || ' (will retry)'
      else 'Failed: ' || coalesce(p_error, 'unknown error')
    end);
  return final;
end;
$$;

-- User: cancel, pause, resume or retry a job. Runs with the caller's rights checked explicitly.
create or replace function public.set_job_state(p_job uuid, p_action text)
returns public.job_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.jobs;
begin
  select * into j from public.jobs where id = p_job for update;
  if j.id is null or not private.can_edit_workspace(j.workspace_id) then
    raise exception 'job not found' using errcode = '42501';
  end if;
  if p_action = 'cancel' and j.status in ('queued', 'paused', 'blocked') then
    update public.jobs set status = 'cancelled', finished_at = now() where id = j.id returning * into j;
  elsif p_action = 'cancel' and j.status = 'running' then
    update public.jobs set cancel_requested = true where id = j.id returning * into j;  -- worker stops it
  elsif p_action = 'pause' and j.status = 'queued' then
    update public.jobs set status = 'paused' where id = j.id returning * into j;
  elsif p_action = 'resume' and j.status = 'paused' then
    update public.jobs set status = 'queued', run_after = now() where id = j.id returning * into j;
  elsif p_action = 'retry' and j.status in ('failed', 'cancelled', 'blocked') then
    update public.jobs set status = 'queued', attempts = 0, progress = 0, run_after = now(), last_error = null,
      cancel_requested = false, finished_at = null where id = j.id returning * into j;
  else
    raise exception 'cannot % a % job', p_action, j.status using errcode = 'P0001';
  end if;
  perform private.job_log(j.id, 'info', initcap(p_action) || ' requested by the owner');
  perform private.write_audit(j.workspace_id, 'job.' || p_action, 'job', j.id, '{}'::jsonb);
  return j.status;
end;
$$;

-- ---------------------------------------------------------------------
-- Backup runs (written by scripts/backup.sh with the secret key)
-- ---------------------------------------------------------------------
create table public.backup_runs (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete restrict,
  status          text not null check (status in ('succeeded', 'failed')),
  started_at      timestamptz not null,
  finished_at     timestamptz not null default now(),
  location        text not null check (char_length(location) <= 500),
  database_bytes  bigint,
  asset_count     integer,
  asset_bytes     bigint,
  manifest_sha256 text check (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  notes           text not null default '' check (char_length(notes) <= 2000)
);
create index backup_runs_workspace_idx on public.backup_runs (workspace_id, finished_at desc);
create trigger backup_runs_append_only before update or delete on public.backup_runs
  for each row execute function private.forbid_change();

-- ---------------------------------------------------------------------
-- Asset deletion: the backend removes the files, then marks the record deleted.
-- Users can archive but cannot mark files deleted themselves, and deleted stays deleted.
-- ---------------------------------------------------------------------
alter type public.asset_status add value if not exists 'deleted';
alter table public.assets add column deleted_at timestamptz;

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
  if old.status::text = 'deleted' and new.status::text <> 'deleted' then
    raise exception 'a deleted file cannot be restored' using errcode = 'insufficient_privilege';
  end if;
  if new.status::text = 'deleted' and old.status::text <> 'deleted' then
    if current_user not in ('service_role', 'postgres') then
      raise exception 'files are deleted only through the backend' using errcode = 'insufficient_privilege';
    end if;
    new.deleted_at := now();
    perform private.write_audit(new.workspace_id, 'asset.deleted', 'asset', new.id,
      jsonb_build_object('storage_key', old.storage_key, 'sha256', old.sha256, 'size_bytes', old.size_bytes));
  end if;
  new.archived_at := case when new.status::text = 'archived' then coalesce(old.archived_at, now()) end;
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Row Level Security and explicit privileges
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['approvals', 'providers', 'budgets', 'budget_reservations', 'usage_records',
                           'jobs', 'job_logs', 'backup_runs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('create policy "members read" on public.%I for select to authenticated using ((select private.is_workspace_member(workspace_id)))', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert on public.%I to service_role', t);
  end loop;
end;
$$;

create policy "editors insert" on public.approvals for insert to authenticated
  with check ((select private.can_edit_workspace(workspace_id)));
grant insert (project_id, stage, subject_type, subject_id, decision, comments, workspace_id)
  on public.approvals to authenticated;

create policy "editors update" on public.budgets for update to authenticated
  using ((select private.can_edit_workspace(workspace_id))) with check ((select private.can_edit_workspace(workspace_id)));
grant update (monthly_limit_usd, per_video_limit_usd, alert_threshold) on public.budgets to authenticated;

create policy "editors update" on public.providers for update to authenticated
  using ((select private.can_edit_workspace(workspace_id))) with check ((select private.can_edit_workspace(workspace_id)));
grant update (enabled, cost_known, manual_review_approved, unit_cost_usd, monthly_limit_usd, notes)
  on public.providers to authenticated;

create policy "editors insert" on public.jobs for insert to authenticated
  with check ((select private.can_edit_workspace(workspace_id)));
grant insert (id, project_id, scene_id, provider_id, kind, label, payload, priority, max_attempts, timeout_seconds,
              idempotency_key, workspace_id)
  on public.jobs to authenticated;

grant update on public.jobs, public.budget_reservations, public.budgets, public.providers to service_role;

-- Functions: worker/backend-only functions are not callable by logged-in users or visitors.
revoke all on function public.reserve_budget(uuid, uuid, uuid, numeric, uuid), public.settle_budget(uuid, numeric, text),
  public.release_budget(uuid), public.claim_job(text, integer), public.heartbeat_job(uuid, text, integer, integer),
  public.reserve_job_budget(uuid, text), public.finish_job(uuid, text, text, jsonb, text, numeric),
  public.set_job_state(uuid, text), public.budget_status()
  from public, anon, authenticated;
grant execute on function public.reserve_budget(uuid, uuid, uuid, numeric, uuid), public.settle_budget(uuid, numeric, text),
  public.release_budget(uuid), public.claim_job(text, integer), public.heartbeat_job(uuid, text, integer, integer),
  public.reserve_job_budget(uuid, text), public.finish_job(uuid, text, text, jsonb, text, numeric)
  to service_role;
grant execute on function public.set_job_state(uuid, text), public.budget_status() to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.can_edit_workspace(uuid) to authenticated;
grant execute on function private.month_start() to authenticated;

-- ---------------------------------------------------------------------
-- Login activity (spec section 13): the app calls this right after a successful sign-in.
-- Failed attempts are recorded by Supabase Auth's own audit log.
-- ---------------------------------------------------------------------
create or replace function public.log_login()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not logged in' using errcode = '42501';
  end if;
  select workspace_id into ws from public.workspace_members where user_id = (select auth.uid()) order by created_at limit 1;
  perform private.write_audit(ws, 'auth.login', 'user', (select auth.uid()), '{}'::jsonb);
end;
$$;
revoke all on function public.log_login() from public, anon, authenticated;
grant execute on function public.log_login() to authenticated;
