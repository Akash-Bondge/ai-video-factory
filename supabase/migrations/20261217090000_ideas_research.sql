-- =====================================================================
-- AI Video Factory: Phase 2a — ideas and research (spec §7 Module 2)
-- Research (third-party material) is stored apart from original creative work.
-- =====================================================================

-- Linked project/idea must be in the same workspace as the record.
create or replace function private.check_workspace_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec jsonb := to_jsonb(new);
begin
  if tg_op = 'UPDATE' and new.workspace_id <> old.workspace_id then
    raise exception 'records cannot move between workspaces' using errcode = 'insufficient_privilege';
  end if;
  if rec ? 'project_id' and rec ->> 'project_id' is not null and not exists (
    select 1 from public.projects where id = (rec ->> 'project_id')::uuid and workspace_id = new.workspace_id
  ) then
    raise exception 'project not found' using errcode = 'foreign_key_violation';
  end if;
  if rec ? 'idea_id' and rec ->> 'idea_id' is not null and not exists (
    select 1 from public.ideas where id = (rec ->> 'idea_id')::uuid and workspace_id = new.workspace_id
  ) then
    raise exception 'idea not found' using errcode = 'foreign_key_violation';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := coalesce((select auth.uid()), new.created_by);
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Ideas
-- ---------------------------------------------------------------------
create type public.idea_status as enum ('new', 'shortlisted', 'rejected', 'promoted');

create table public.ideas (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  project_id   uuid references public.projects (id) on delete restrict,
  title        text not null check (char_length(title) between 1 and 200),
  logline      text not null default '' check (char_length(logline) <= 1000),
  category     text not null default '' check (char_length(category) <= 100),
  audience     text not null default '' check (char_length(audience) <= 500),
  tags         text[] not null default '{}' check (cardinality(tags) <= 30),
  notes        text not null default '' check (char_length(notes) <= 10000),
  status       public.idea_status not null default 'new',
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (status <> 'promoted' or project_id is not null)
);
create index ideas_workspace_status_idx on public.ideas (workspace_id, status, updated_at desc);

-- ---------------------------------------------------------------------
-- Research sources and notes
-- ---------------------------------------------------------------------
create type public.research_source_type as enum ('article', 'video', 'book', 'interview', 'website', 'dataset', 'other');
create type public.research_note_type as enum ('topic', 'audience', 'competitor_reference', 'other');

create table public.research_sources (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  project_id   uuid references public.projects (id) on delete restrict,
  idea_id      uuid references public.ideas (id) on delete restrict,
  source_type  public.research_source_type not null default 'article',
  title        text not null check (char_length(title) between 1 and 300),
  url          text check (url is null or (url ~* '^https?://' and char_length(url) <= 2000)),
  author       text not null default '' check (char_length(author) <= 300),
  published_on date,
  accessed_on  date not null default current_date,
  summary      text not null default '' check (char_length(summary) <= 10000),
  key_facts    text not null default '' check (char_length(key_facts) <= 10000),
  usage_notes  text not null default '' check (char_length(usage_notes) <= 5000),
  reliability  smallint check (reliability between 1 and 5),
  tags         text[] not null default '{}' check (cardinality(tags) <= 30),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index research_sources_workspace_idx on public.research_sources (workspace_id, created_at desc);
create index research_sources_project_idx on public.research_sources (project_id);
create index research_sources_idea_idx on public.research_sources (idea_id);

create table public.research_notes (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  project_id   uuid references public.projects (id) on delete restrict,
  idea_id      uuid references public.ideas (id) on delete restrict,
  note_type    public.research_note_type not null default 'topic',
  title        text not null check (char_length(title) between 1 and 300),
  body         text not null default '' check (char_length(body) <= 20000),
  source_ids   uuid[] not null default '{}' check (cardinality(source_ids) <= 50),
  tags         text[] not null default '{}' check (cardinality(tags) <= 30),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index research_notes_workspace_idx on public.research_notes (workspace_id, created_at desc);
create index research_notes_project_idx on public.research_notes (project_id);
create index research_notes_idea_idx on public.research_notes (idea_id);

do $$
declare
  rec record;
begin
  for rec in select * from (values ('ideas', 'idea'), ('research_sources', 'research_source'),
                                   ('research_notes', 'research_note')) as t(tbl, entity) loop
    execute format('create trigger check_links before insert or update on public.%I for each row execute function private.check_workspace_links()', rec.tbl);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', rec.tbl);
    execute format('create trigger no_delete before delete on public.%I for each row execute function private.forbid_change()', rec.tbl);
    execute format('create trigger audit_row after insert or update on public.%I for each row execute function private.audit_row(%L)', rec.tbl, rec.entity);
    execute format('alter table public.%I enable row level security', rec.tbl);
    execute format('revoke all on public.%I from anon, authenticated, service_role', rec.tbl);
    execute format('create policy "members read" on public.%I for select to authenticated using ((select private.is_workspace_member(workspace_id)))', rec.tbl);
    execute format('create policy "editors insert" on public.%I for insert to authenticated with check ((select private.can_edit_workspace(workspace_id)))', rec.tbl);
    execute format('create policy "editors update" on public.%I for update to authenticated using ((select private.can_edit_workspace(workspace_id))) with check ((select private.can_edit_workspace(workspace_id)))', rec.tbl);
    execute format('grant select on public.%I to authenticated', rec.tbl);
    execute format('grant select, insert, update on public.%I to service_role', rec.tbl);
  end loop;
end;
$$;

-- Idea status changes are worth an audit line (archive/restore is covered by audit_row).
create or replace function private.ideas_status_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    perform private.write_audit(new.workspace_id, 'idea.' || new.status::text, 'idea', new.id,
      jsonb_build_object('from', old.status, 'to', new.status, 'project_id', new.project_id));
  end if;
  return new;
end;
$$;
create trigger ideas_status_audit after update on public.ideas
  for each row execute function private.ideas_status_audit();

grant insert (id, workspace_id, project_id, title, logline, category, audience, tags, notes, status)
  on public.ideas to authenticated;
grant update (project_id, title, logline, category, audience, tags, notes, status, archived_at)
  on public.ideas to authenticated;
grant insert (id, workspace_id, project_id, idea_id, source_type, title, url, author, published_on, accessed_on,
              summary, key_facts, usage_notes, reliability, tags)
  on public.research_sources to authenticated;
grant update (project_id, idea_id, source_type, title, url, author, published_on, accessed_on, summary, key_facts,
              usage_notes, reliability, tags, archived_at)
  on public.research_sources to authenticated;
grant insert (id, workspace_id, project_id, idea_id, note_type, title, body, source_ids, tags)
  on public.research_notes to authenticated;
grant update (project_id, idea_id, note_type, title, body, source_ids, tags, archived_at)
  on public.research_notes to authenticated;

-- Turn an idea into a project in one step. Runs as the caller, so RLS decides what is allowed.
create or replace function public.promote_idea(p_idea uuid, p_video_format public.video_format)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  i public.ideas;
  pid uuid;
begin
  select * into i from public.ideas where id = p_idea for update;
  if i.id is null then
    raise exception 'idea not found' using errcode = 'P0002';
  end if;
  if i.status = 'promoted' then
    return i.project_id;
  end if;
  insert into public.projects (workspace_id, name, description, content_category, target_audience, video_format)
  values (i.workspace_id, i.title, i.logline, i.category, left(i.audience, 500), p_video_format)
  returning id into pid;
  update public.ideas set status = 'promoted', project_id = pid where id = i.id;
  -- Research gathered on the idea follows it into the project.
  update public.research_sources set project_id = pid where idea_id = i.id and project_id is null;
  update public.research_notes set project_id = pid where idea_id = i.id and project_id is null;
  return pid;
end;
$$;
revoke all on function public.promote_idea(uuid, public.video_format) from public, anon, authenticated;
grant execute on function public.promote_idea(uuid, public.video_format) to authenticated;
