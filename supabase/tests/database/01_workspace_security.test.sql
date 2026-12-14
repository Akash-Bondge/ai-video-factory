-- Row Level Security and integrity tests for checkpoint 1a.
-- Runs in CI against a throwaway database (never the real project).
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Allow test accounts for the duration of this transaction only.
update private.app_config set value = 'true' where key = 'allow_new_auth_users';

insert into auth.users (id, email, aud, role)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'owner@test.local', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-000000000002', 'other@test.local', 'authenticated', 'authenticated');

select is((select count(*)::int from public.workspace_members
           where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and role = 'owner'),
          1, 'a new user gets exactly one personal workspace as owner');

select set_config('test.ws_a', (select workspace_id::text from public.workspace_members
  where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), true);

-- Act as user A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

select lives_ok($$
  insert into public.projects (workspace_id, name, video_format)
  select workspace_id, 'A project', 'short_vertical_9_16' from public.workspace_members limit 1
$$, 'owner can create a project in their workspace');

select is((select count(*)::int from public.projects), 1, 'owner sees their project');
select is((select count(*)::int from public.workspaces), 1, 'owner sees only their own workspace');

select lives_ok($$ update public.projects set status = 'archived' $$, 'owner can archive a project');
select isnt((select archived_at from public.projects limit 1), null, 'archiving sets archived_at');

select throws_ok($$ delete from public.projects $$, '42501', null, 'projects cannot be deleted');
select throws_ok($$ update public.projects set created_by = null $$, '42501', null,
                 'created_by cannot be changed by users');

select ok((select count(*) from public.audit_logs where action like 'project.%') >= 2,
          'project create and archive are recorded in the audit log');
select throws_ok($$ delete from public.audit_logs $$, '42501', null, 'audit logs cannot be deleted by users');

-- Act as user B: must not see A's data.
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.projects), 0, 'another user cannot see the owner''s projects');
select is((select count(*)::int from public.audit_logs where action like 'project.%'), 0,
          'another user cannot see the owner''s audit log');
select throws_ok($$
  insert into public.projects (workspace_id, name, video_format)
  values (current_setting('test.ws_a')::uuid, 'Intrusion', 'short_vertical_9_16')
$$, '42501', null, 'another user cannot create a project in the owner''s workspace');

-- Logged-out visitors see nothing.
reset role;
set local role anon;
select throws_ok($$ select count(*) from public.projects $$, '42501', null, 'anonymous visitors cannot read projects');
select throws_ok($$ select value from private.app_config $$, '42501', null, 'private config is not readable');

-- Single-owner lock: with the setting back to false, new accounts are refused.
reset role;
update private.app_config set value = 'false' where key = 'allow_new_auth_users';
select throws_ok($$
  insert into auth.users (id, email, aud, role)
  values ('cccccccc-0000-0000-0000-000000000003', 'intruder@test.local', 'authenticated', 'authenticated')
$$, '42501', null, 'new accounts are refused once an owner exists');

select * from finish();
rollback;
