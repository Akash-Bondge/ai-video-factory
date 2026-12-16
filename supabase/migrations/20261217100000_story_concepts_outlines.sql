-- =====================================================================
-- AI Video Factory: Phase 2b — story concepts, outlines, originality reviews
-- Spec §7 Module 2 (story concepts, outlines, structure, originality review), §21.
-- =====================================================================

create or replace function private.valid_beats(b jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(b) = 'array'
     and jsonb_array_length(b) <= 100
     and not exists (
       select 1 from jsonb_array_elements(b) e
       where jsonb_typeof(e) <> 'object'
          or jsonb_typeof(e -> 'label') is distinct from 'string'
          or jsonb_typeof(e -> 'text') is distinct from 'string'
          or char_length(e ->> 'label') > 200
          or char_length(e ->> 'text') > 5000
     )
$$;

-- ---------------------------------------------------------------------
-- Story concepts
-- ---------------------------------------------------------------------
create table public.story_concepts (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete restrict,
  project_id         uuid not null references public.projects (id) on delete restrict,
  current_version_id uuid,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index story_concepts_project_idx on public.story_concepts (project_id);

create table public.story_concept_versions (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete restrict,
  story_concept_id    uuid not null references public.story_concepts (id) on delete restrict,
  version_number      integer not null,
  title               text not null check (char_length(title) between 1 and 200),
  premise             text not null default '' check (char_length(premise) <= 5000),
  hook                text not null default '' check (char_length(hook) <= 2000),
  theme               text not null default '' check (char_length(theme) <= 2000),
  tone                text not null default '' check (char_length(tone) <= 1000),
  target_audience     text not null default '' check (char_length(target_audience) <= 1000),
  character_ids       uuid[] not null default '{}' check (cardinality(character_ids) <= 30),
  why_original        text not null default '' check (char_length(why_original) <= 5000),
  research_source_ids uuid[] not null default '{}' check (cardinality(research_source_ids) <= 50),
  change_note         text not null default '' check (char_length(change_note) <= 500),
  created_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  unique (story_concept_id, version_number)
);
alter table public.story_concepts
  add constraint story_concepts_current_fk foreign key (current_version_id) references public.story_concept_versions (id);

-- ---------------------------------------------------------------------
-- Outlines (ordered beats with a chosen structure)
-- ---------------------------------------------------------------------
create table public.outlines (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete restrict,
  project_id         uuid not null references public.projects (id) on delete restrict,
  current_version_id uuid,
  archived_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index outlines_project_idx on public.outlines (project_id);

create table public.outline_versions (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete restrict,
  outline_id     uuid not null references public.outlines (id) on delete restrict,
  version_number integer not null,
  title          text not null check (char_length(title) between 1 and 200),
  structure      text not null default 'custom' check (structure in ('three_act', 'shorts_hook_build_payoff', 'custom')),
  beats          jsonb not null default '[]'::jsonb check (private.valid_beats(beats)),
  change_note    text not null default '' check (char_length(change_note) <= 500),
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (outline_id, version_number)
);
alter table public.outlines
  add constraint outlines_current_fk foreign key (current_version_id) references public.outline_versions (id);

do $$
declare
  rec record;
begin
  for rec in
    select * from (values
      ('story_concepts', 'story_concept_versions', 'story_concept_id', 'story_concept'),
      ('outlines',       'outline_versions',       'outline_id',       'outline')
    ) as t(shell, versions, fk, entity)
  loop
    execute format('create index %I on public.%I (%I, version_number desc)', rec.versions || '_parent_idx', rec.versions, rec.fk);
    execute format('create trigger prepare_version before insert on public.%I for each row execute function private.prepare_version(%L, %L)', rec.versions, rec.shell, rec.fk);
    execute format('create trigger point_to_current after insert on public.%I for each row execute function private.point_to_current_version(%L, %L)', rec.versions, rec.shell, rec.fk);
    execute format('create trigger append_only before update or delete on public.%I for each row execute function private.forbid_change()', rec.versions);
    execute format('create trigger audit_version after insert on public.%I for each row execute function private.audit_row(%L)', rec.versions, rec.entity || '_version');
    execute format('create trigger inherit_workspace before insert or update on public.%I for each row execute function private.inherit_workspace(%L, %L)', rec.shell, 'projects', 'project_id');
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', rec.shell);
    execute format('create trigger no_delete before delete on public.%I for each row execute function private.forbid_change()', rec.shell);
    execute format('create trigger audit_shell after insert or update on public.%I for each row execute function private.audit_row(%L)', rec.shell, rec.entity);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Originality reviews: append-only checklist on a specific concept version
-- ---------------------------------------------------------------------
create table public.originality_reviews (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null references public.workspaces (id) on delete restrict,
  project_id             uuid not null references public.projects (id) on delete restrict,
  concept_version_id     uuid not null references public.story_concept_versions (id) on delete restrict,
  similar_works_checked  text not null default '' check (char_length(similar_works_checked) <= 5000),
  differences            text not null default '' check (char_length(differences) <= 5000),
  no_copied_text         boolean not null default false,
  sources_for_facts_only boolean not null default false,
  no_impersonation       boolean not null default false,
  decision               text not null check (decision in ('passed', 'needs_work')),
  notes                  text not null default '' check (char_length(notes) <= 5000),
  reviewer_id            uuid references auth.users (id) on delete set null default auth.uid(),
  created_at             timestamptz not null default now(),
  check (decision <> 'passed' or (no_copied_text and sources_for_facts_only and no_impersonation
                                   and char_length(trim(similar_works_checked)) > 0
                                   and char_length(trim(differences)) > 0))
);
create index originality_reviews_version_idx on public.originality_reviews (concept_version_id, created_at desc);

create or replace function private.originality_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
  pid uuid;
begin
  select v.workspace_id, c.project_id into ws, pid
  from public.story_concept_versions v join public.story_concepts c on c.id = v.story_concept_id
  where v.id = new.concept_version_id;
  if ws is null then
    raise exception 'concept version not found' using errcode = 'foreign_key_violation';
  end if;
  new.workspace_id := ws;
  new.project_id := pid;
  new.reviewer_id := (select auth.uid());
  new.created_at := now();
  return new;
end;
$$;

create or replace function private.originality_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.write_audit(new.workspace_id, 'originality_review.' || new.decision, 'originality_review', new.id,
    jsonb_build_object('concept_version_id', new.concept_version_id, 'project_id', new.project_id));
  return new;
end;
$$;

create trigger originality_prepare before insert on public.originality_reviews
  for each row execute function private.originality_prepare();
create trigger originality_audit after insert on public.originality_reviews
  for each row execute function private.originality_audit();
create trigger originality_append_only before update or delete on public.originality_reviews
  for each row execute function private.forbid_change();

-- ---------------------------------------------------------------------
-- Gate: stage 1 ("Research and story concept") can only be approved when the
-- current version of an active concept has a passed originality review as its latest review.
-- ---------------------------------------------------------------------
create or replace function private.concept_ready_for_approval(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.story_concepts c
    cross join lateral (
      select r.decision from public.originality_reviews r
      where r.concept_version_id = c.current_version_id
      order by r.created_at desc, r.id desc limit 1
    ) latest
    where c.project_id = p_project and c.archived_at is null and latest.decision = 'passed'
  )
$$;

create or replace function private.approvals_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stage = 'research_concept' and new.decision = 'approved' and new.subject_type is null
     and not private.concept_ready_for_approval(new.project_id) then
    raise exception 'originality_review_required: the current story concept needs a passed originality review first'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
-- Triggers fire in name order, so "approvals_zz_gate" runs after "approvals_prepare" has filled in the row.
create trigger approvals_zz_gate before insert on public.approvals
  for each row execute function private.approvals_gate();

-- ---------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['story_concepts', 'story_concept_versions', 'outlines', 'outline_versions', 'originality_reviews'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('create policy "members read" on public.%I for select to authenticated using ((select private.is_workspace_member(workspace_id)))', t);
    execute format('create policy "editors insert" on public.%I for insert to authenticated with check ((select private.can_edit_workspace(workspace_id)))', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert on public.%I to service_role', t);
  end loop;
end;
$$;
create policy "editors update" on public.story_concepts for update to authenticated
  using ((select private.can_edit_workspace(workspace_id))) with check ((select private.can_edit_workspace(workspace_id)));
create policy "editors update" on public.outlines for update to authenticated
  using ((select private.can_edit_workspace(workspace_id))) with check ((select private.can_edit_workspace(workspace_id)));

grant insert (id, project_id, workspace_id) on public.story_concepts, public.outlines to authenticated;
grant update (archived_at) on public.story_concepts, public.outlines to authenticated;
grant update on public.story_concepts, public.outlines to service_role;
grant insert (story_concept_id, title, premise, hook, theme, tone, target_audience, character_ids, why_original,
              research_source_ids, change_note, workspace_id)
  on public.story_concept_versions to authenticated;
grant insert (outline_id, title, structure, beats, change_note, workspace_id) on public.outline_versions to authenticated;
grant insert (concept_version_id, similar_works_checked, differences, no_copied_text, sources_for_facts_only,
              no_impersonation, decision, notes, project_id, workspace_id)
  on public.originality_reviews to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.can_edit_workspace(uuid) to authenticated;
grant execute on function private.month_start() to authenticated;
grant execute on function private.valid_beats(jsonb) to authenticated, service_role;
