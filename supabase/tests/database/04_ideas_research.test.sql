-- Ideas and research (Phase 2a).
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

update private.app_config set value = 'true' where key = 'allow_new_auth_users';
insert into auth.users (id, email, aud, role)
values ('aaaaaaaa-0000-0000-0000-0000000000d1', 'owner4@test.local', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-0000000000d2', 'other4@test.local', 'authenticated', 'authenticated');
select set_config('test.ws', (select workspace_id::text from public.workspace_members where user_id = 'aaaaaaaa-0000-0000-0000-0000000000d1'), true);
select set_config('test.ws_b', (select workspace_id::text from public.workspace_members where user_id = 'bbbbbbbb-0000-0000-0000-0000000000d2'), true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000d1","role":"authenticated"}', true);

insert into public.ideas (id, workspace_id, title, logline, category, audience)
values ('1dea0000-0000-0000-0000-0000000000d1', current_setting('test.ws')::uuid, 'Lighthouse keeper', 'A keeper befriends a storm', 'Story', 'Kids 8-12');
insert into public.research_sources (id, workspace_id, idea_id, title, url, summary)
values ('5000ce00-0000-0000-0000-0000000000d1', current_setting('test.ws')::uuid, '1dea0000-0000-0000-0000-0000000000d1',
        'History of lighthouses', 'https://example.org/lighthouses', 'My summary');
insert into public.research_notes (workspace_id, idea_id, note_type, title, body, source_ids)
values (current_setting('test.ws')::uuid, '1dea0000-0000-0000-0000-0000000000d1', 'audience', 'Who watches', 'notes',
        array['5000ce00-0000-0000-0000-0000000000d1']::uuid[]);

select is((select count(*)::int from public.ideas), 1, 'owner can add an idea');
select throws_ok($$ insert into public.research_sources (workspace_id, title, url) values (current_setting('test.ws')::uuid, 'x', 'javascript:alert(1)') $$,
                 '23514', null, 'only http(s) links are accepted');
select throws_ok($$ delete from public.ideas $$, '42501', null, 'ideas cannot be deleted (archive instead)');
select throws_ok($$ update public.ideas set status = 'promoted' $$, '23514', null, 'an idea cannot be marked promoted without a project');

update public.ideas set status = 'shortlisted' where id = '1dea0000-0000-0000-0000-0000000000d1';
select ok(exists (select 1 from public.audit_logs where action = 'idea.shortlisted'), 'status changes are audited');

select isnt(public.promote_idea('1dea0000-0000-0000-0000-0000000000d1', 'short_vertical_9_16'), null, 'an idea can be promoted to a project');
select is((select name from public.projects p join public.ideas i on i.project_id = p.id where i.id = '1dea0000-0000-0000-0000-0000000000d1'),
          'Lighthouse keeper', 'the project takes the idea''s title');
select is((select count(*)::int from public.research_sources s join public.ideas i on i.project_id = s.project_id
           where i.id = '1dea0000-0000-0000-0000-0000000000d1'), 1, 'research follows the idea into the project');
select is(public.promote_idea('1dea0000-0000-0000-0000-0000000000d1', 'short_vertical_9_16'),
          (select project_id from public.ideas where id = '1dea0000-0000-0000-0000-0000000000d1'), 'promoting twice does not create a second project');

-- Cannot link records across workspaces
select throws_ok($$ insert into public.research_notes (workspace_id, idea_id, title)
                    values (current_setting('test.ws_b')::uuid, '1dea0000-0000-0000-0000-0000000000d1', 'x') $$,
                 null, null, 'cannot write into another workspace');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
select is((select count(*)::int from public.ideas) + (select count(*)::int from public.research_sources)
          + (select count(*)::int from public.research_notes), 0, 'another user sees no ideas or research');
select throws_ok($$ insert into public.research_notes (workspace_id, idea_id, title)
                    values (current_setting('test.ws_b')::uuid, '1dea0000-0000-0000-0000-0000000000d1', 'x') $$,
                 '23503', null, 'another user cannot link to the owner''s idea');

select * from finish();
rollback;
