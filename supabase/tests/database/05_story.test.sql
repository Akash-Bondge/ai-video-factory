-- Story concepts, outlines and the originality gate (Phase 2b).
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

update private.app_config set value = 'true' where key = 'allow_new_auth_users';
insert into auth.users (id, email, aud, role)
values ('aaaaaaaa-0000-0000-0000-0000000000e1', 'owner5@test.local', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-0000000000e2', 'other5@test.local', 'authenticated', 'authenticated');
select set_config('test.ws', (select workspace_id::text from public.workspace_members where user_id = 'aaaaaaaa-0000-0000-0000-0000000000e1'), true);
insert into public.projects (id, workspace_id, name, video_format)
values ('d0000000-0000-0000-0000-0000000000e1', current_setting('test.ws')::uuid, 'Story P', 'short_vertical_9_16');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000e1","role":"authenticated"}', true);

insert into public.story_concepts (id, project_id) values ('c0c00000-0000-0000-0000-0000000000e1', 'd0000000-0000-0000-0000-0000000000e1');
insert into public.story_concept_versions (story_concept_id, title, premise) values ('c0c00000-0000-0000-0000-0000000000e1', 'Keeper', 'v1');
select is((select workspace_id::text from public.story_concepts where id = 'c0c00000-0000-0000-0000-0000000000e1'),
          current_setting('test.ws'), 'concept takes the project workspace');

-- Approval of stage 1 is refused without an originality review
select throws_like($$ insert into public.approvals (project_id, stage, decision) values ('d0000000-0000-0000-0000-0000000000e1', 'research_concept', 'approved') $$,
                   'originality_review_required%', 'stage 1 cannot be approved before an originality review');
select lives_ok($$ insert into public.approvals (project_id, stage, decision, comments) values ('d0000000-0000-0000-0000-0000000000e1', 'research_concept', 'changes_requested', 'more work') $$,
                'requesting changes needs no review');

-- A pass requires all confirmations
select throws_ok($$ insert into public.originality_reviews (concept_version_id, decision, similar_works_checked, differences)
                    select current_version_id, 'passed', 'x', 'y' from public.story_concepts where id = 'c0c00000-0000-0000-0000-0000000000e1' $$,
                 '23514', null, 'a review cannot pass without the three confirmations');
insert into public.originality_reviews (concept_version_id, decision, similar_works_checked, differences, no_copied_text, sources_for_facts_only, no_impersonation)
select current_version_id, 'passed', 'Checked similar shorts', 'Different ending and setting', true, true, true
from public.story_concepts where id = 'c0c00000-0000-0000-0000-0000000000e1';
select lives_ok($$ insert into public.approvals (project_id, stage, decision) values ('d0000000-0000-0000-0000-0000000000e1', 'research_concept', 'approved') $$,
                'stage 1 can be approved after a passed review');

-- A new concept version needs a new review
insert into public.story_concept_versions (story_concept_id, title, premise) values ('c0c00000-0000-0000-0000-0000000000e1', 'Keeper', 'v2');
select throws_like($$ insert into public.approvals (project_id, stage, decision) values ('d0000000-0000-0000-0000-0000000000e1', 'research_concept', 'approved') $$,
                   'originality_review_required%', 'a new concept version needs its own review');
select throws_ok($$ update public.originality_reviews set decision = 'needs_work' $$, '42501', null, 'reviews cannot be edited');
select throws_ok($$ delete from public.story_concept_versions $$, '42501', null, 'concept versions cannot be deleted');

-- Outlines: structured beats are validated
insert into public.outlines (id, project_id) values ('0071e000-0000-0000-0000-0000000000e1', 'd0000000-0000-0000-0000-0000000000e1');
select lives_ok($$ insert into public.outline_versions (outline_id, title, structure, beats)
                   values ('0071e000-0000-0000-0000-0000000000e1', 'O', 'shorts_hook_build_payoff', '[{"label":"Hook","text":"A storm"}]') $$,
                'a valid outline saves');
select throws_ok($$ insert into public.outline_versions (outline_id, title, beats) values ('0071e000-0000-0000-0000-0000000000e1', 'O', '[{"label":1}]') $$,
                 '23514', null, 'malformed beats are rejected');
select is((select version_number from public.outline_versions where outline_id = '0071e000-0000-0000-0000-0000000000e1'), 1, 'outline version 1 recorded');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-0000000000e2","role":"authenticated"}', true);
select is((select count(*)::int from public.story_concept_versions) + (select count(*)::int from public.outline_versions)
          + (select count(*)::int from public.originality_reviews), 0, 'another user sees no story work');

select * from finish();
rollback;
