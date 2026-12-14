-- =====================================================================
-- AI Video Factory: Phase 1a foundation
-- Workspaces, memberships, projects, audit log and the single-owner lock.
-- Spec: docs/requirements-v3.md sections 7 (Module 1), 13, 14.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Private schema: never exposed through the Data API.
-- ---------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.app_config (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);
revoke all on private.app_config from public, anon, authenticated;
-- Functions in this schema are not callable by API roles unless granted explicitly.
alter default privileges in schema private revoke execute on functions from public;

-- New auth accounts are refused once an owner exists, unless this is 'true'.
insert into private.app_config (key, value) values ('allow_new_auth_users', 'false');

-- ---------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Workspaces and memberships
-- ---------------------------------------------------------------------
create type public.workspace_role as enum ('owner', 'editor', 'viewer');

create table public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  user_id      uuid not null references auth.users (id) on delete restrict,
  role         public.workspace_role not null default 'owner',
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);

create trigger workspaces_set_updated_at
  before update on public.workspaces
  for each row execute function private.set_updated_at();

-- Membership checks used by every RLS policy. SECURITY DEFINER avoids
-- recursive policy evaluation on workspace_members.
create or replace function private.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.can_edit_workspace(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'editor')
  );
$$;

-- Policies call these two helpers as the logged-in user.
grant usage on schema private to authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.can_edit_workspace(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Audit log: append-only
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id           bigint generated always as identity primary key,
  workspace_id uuid references public.workspaces (id) on delete restrict,
  actor_id     uuid references auth.users (id) on delete set null,
  action       text not null check (char_length(action) between 1 and 80),
  entity_type  text,
  entity_id    uuid,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index audit_logs_workspace_created_idx on public.audit_logs (workspace_id, created_at desc);

create or replace function private.forbid_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% on %.% is not allowed: records are append-only', tg_op, tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function private.forbid_change();

-- Writes an audit entry; callable only from triggers and the backend.
create or replace function private.write_audit(
  p_workspace uuid, p_action text, p_entity_type text, p_entity_id uuid, p_details jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id, details)
  values (p_workspace, (select auth.uid()), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

-- ---------------------------------------------------------------------
-- Projects (Module 1)
-- ---------------------------------------------------------------------
create type public.video_format as enum ('short_vertical_9_16', 'long_horizontal_16_9');

create type public.project_status as enum (
  'idea', 'research', 'scripting', 'storyboarding', 'production',
  'editing', 'review', 'ready_to_publish', 'published', 'archived'
);

create table public.projects (
  id                      uuid primary key default gen_random_uuid(),
  workspace_id            uuid not null references public.workspaces (id) on delete restrict,
  name                    text not null check (char_length(name) between 1 and 200),
  description             text not null default '' check (char_length(description) <= 5000),
  content_category        text not null default '' check (char_length(content_category) <= 120),
  target_audience         text not null default '' check (char_length(target_audience) <= 500),
  language                text not null default 'en' check (char_length(language) between 2 and 35),
  video_format            public.video_format not null,
  target_duration_seconds integer check (target_duration_seconds between 1 and 14400),
  status                  public.project_status not null default 'idea',
  -- Foreign key added when style_profiles exists (checkpoint 1b).
  style_profile_id        uuid,
  -- Budget in USD; enforcement arrives in checkpoint 1c.
  budget_allocation_usd   numeric(12, 4) check (budget_allocation_usd >= 0),
  created_by              uuid references auth.users (id) on delete set null default auth.uid(),
  archived_at             timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index projects_workspace_updated_idx on public.projects (workspace_id, updated_at desc);

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function private.set_updated_at();

-- Projects are archived, never deleted (spec section 10).
create trigger projects_no_delete
  before delete on public.projects
  for each row execute function private.forbid_change();

-- Keep archived_at in step with status, and forbid moving a project between workspaces.
create or replace function private.projects_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.workspace_id <> old.workspace_id then
    raise exception 'projects cannot move between workspaces' using errcode = 'insufficient_privilege';
  end if;
  if new.status = 'archived' and new.archived_at is null then
    new.archived_at := now();
  elsif new.status <> 'archived' then
    new.archived_at := null;
  end if;
  return new;
end;
$$;

create trigger projects_guard
  before insert or update on public.projects
  for each row execute function private.projects_guard();

create or replace function private.projects_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed jsonb := '{}'::jsonb;
  k text;
begin
  if tg_op = 'INSERT' then
    perform private.write_audit(new.workspace_id, 'project.created', 'project', new.id,
      jsonb_build_object('name', new.name, 'video_format', new.video_format));
  else
    for k in select jsonb_object_keys(to_jsonb(new)) loop
      if k not in ('updated_at') and to_jsonb(new) -> k is distinct from to_jsonb(old) -> k then
        changed := changed || jsonb_build_object(k, jsonb_build_object('from', to_jsonb(old) -> k, 'to', to_jsonb(new) -> k));
      end if;
    end loop;
    if changed <> '{}'::jsonb then
      perform private.write_audit(new.workspace_id,
        case when new.status = 'archived' and old.status <> 'archived' then 'project.archived'
             when old.status = 'archived' and new.status <> 'archived' then 'project.restored'
             else 'project.updated' end,
        'project', new.id, changed);
    end if;
  end if;
  return new;
end;
$$;

create trigger projects_audit
  after insert or update on public.projects
  for each row execute function private.projects_audit();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.projects          enable row level security;
alter table public.audit_logs        enable row level security;

-- Nothing is readable without login.
revoke all on public.workspaces, public.workspace_members, public.projects, public.audit_logs from anon;

create policy "members read their workspaces"
  on public.workspaces for select to authenticated
  using ((select private.is_workspace_member(id)));

create policy "owners rename their workspaces"
  on public.workspaces for update to authenticated
  using ((select private.can_edit_workspace(id)))
  with check ((select private.can_edit_workspace(id)));

create policy "members read memberships of their workspaces"
  on public.workspace_members for select to authenticated
  using ((select private.is_workspace_member(workspace_id)));

create policy "members read projects"
  on public.projects for select to authenticated
  using ((select private.is_workspace_member(workspace_id)));

create policy "editors create projects"
  on public.projects for insert to authenticated
  with check ((select private.can_edit_workspace(workspace_id)));

create policy "editors update projects"
  on public.projects for update to authenticated
  using ((select private.can_edit_workspace(workspace_id)))
  with check ((select private.can_edit_workspace(workspace_id)));

create policy "members read audit logs"
  on public.audit_logs for select to authenticated
  using ((select private.is_workspace_member(workspace_id)));

-- Table privileges for logged-in users (RLS still filters every row).
grant select on public.workspaces, public.workspace_members, public.audit_logs to authenticated;
grant update (name) on public.workspaces to authenticated;
grant select on public.projects to authenticated;
grant insert (workspace_id, name, description, content_category, target_audience, language, video_format,
              target_duration_seconds, status, style_profile_id, budget_allocation_usd)
  on public.projects to authenticated;
grant update (name, description, content_category, target_audience, language, video_format,
              target_duration_seconds, status, style_profile_id, budget_allocation_usd)
  on public.projects to authenticated;

-- ---------------------------------------------------------------------
-- Single-owner lock and owner workspace bootstrap
-- ---------------------------------------------------------------------
create or replace function private.guard_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from auth.users)
     and coalesce((select value from private.app_config where key = 'allow_new_auth_users'), 'false') <> 'true' then
    raise exception 'new accounts are disabled for this application'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_new_auth_user
  before insert on auth.users
  for each row execute function private.guard_new_auth_user();

-- Give every user without a workspace a personal workspace they own.
create or replace function private.ensure_personal_workspace(p_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  select workspace_id into ws from public.workspace_members where user_id = p_user limit 1;
  if ws is null then
    insert into public.workspaces (name) values ('Personal') returning id into ws;
    insert into public.workspace_members (workspace_id, user_id, role) values (ws, p_user, 'owner');
    insert into public.audit_logs (workspace_id, actor_id, action, entity_type, entity_id)
      values (ws, p_user, 'workspace.created', 'workspace', ws);
  end if;
  return ws;
end;
$$;

create or replace function private.on_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.ensure_personal_workspace(new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.on_auth_user_created();

-- The owner account already exists: create its workspace now.
select private.ensure_personal_workspace(u.id) from auth.users u;

-- Belt and braces: only the two policy helpers are executable by API roles.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.can_edit_workspace(uuid) to authenticated;
