-- Script Studio and scene breakdown (Phase 2c).
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

update private.app_config set value = 'true' where key = 'allow_new_auth_users';
insert into auth.users (id, email, aud, role)
values ('aaaaaaaa-0000-0000-0000-0000000000f1', 'owner6@test.local', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-0000000000f2', 'other6@test.local', 'authenticated', 'authenticated');
select set_config('test.ws', (select workspace_id::text from public.workspace_members where user_id = 'aaaaaaaa-0000-0000-0000-0000000000f1'), true);
insert into public.projects (id, workspace_id, name, video_format)
values ('d0000000-0000-0000-0000-0000000000f1', current_setting('test.ws')::uuid, 'Script P', 'short_vertical_9_16');
insert into public.characters (id, workspace_id) values ('c4a20000-0000-0000-0000-0000000000f1', current_setting('test.ws')::uuid);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000f1","role":"authenticated"}', true);

insert into public.scripts (id, project_id) values ('5c000000-0000-0000-0000-0000000000f1', 'd0000000-0000-0000-0000-0000000000f1');
insert into public.script_versions (script_id, title, blocks) values ('5c000000-0000-0000-0000-0000000000f1', 'S', $j$[
  {"type":"scene","text":"Cliff"},
  {"type":"narration","text":"one two three four five six"},
  {"type":"dialogue","text":"hello there","character_id":"c4a20000-0000-0000-0000-0000000000f1"},
  {"type":"description","text":"Storm clouds"},
  {"type":"scene","text":"Lighthouse"},
  {"type":"narration","text":"the end"}
]$j$);

select throws_ok($$ insert into public.script_versions (script_id, title, blocks) values ('5c000000-0000-0000-0000-0000000000f1', 'S', '[{"type":"song","text":"x"}]') $$,
                 '23514', null, 'unknown block types are rejected');
select throws_like($$ select public.create_scene_breakdown('5c000000-0000-0000-0000-0000000000f1') $$,
                   'script_not_approved%', 'an unapproved script cannot be broken down');
select throws_ok($$ insert into public.approvals (project_id, stage, subject_type, subject_id, decision)
                    values ('d0000000-0000-0000-0000-0000000000f1', 'storyboard', 'script', '5c000000-0000-0000-0000-0000000000f1', 'approved') $$,
                 '23514', null, 'script decisions must use the script stage');

insert into public.approvals (project_id, stage, subject_type, subject_id, decision)
values ('d0000000-0000-0000-0000-0000000000f1', 'script', 'script', '5c000000-0000-0000-0000-0000000000f1', 'approved');
select is((select approval_status::text from public.scripts where id = '5c000000-0000-0000-0000-0000000000f1'), 'approved', 'approving sets the script status');
select is((select a.subject_version_id from public.approvals a where a.subject_id = '5c000000-0000-0000-0000-0000000000f1'),
          (select current_version_id from public.scripts where id = '5c000000-0000-0000-0000-0000000000f1'), 'the approval records the exact version reviewed');

select set_config('test.board', public.create_scene_breakdown('5c000000-0000-0000-0000-0000000000f1')::text, true);
select is((select count(*)::int from public.scenes where storyboard_id = current_setting('test.board')::uuid), 2, 'one scene per scene heading');
select is((select v.title from public.scenes s join public.scene_versions v on v.id = s.current_version_id
           where s.storyboard_id = current_setting('test.board')::uuid and s.position = 1), 'Cliff', 'scene title comes from the heading');
select is((select v.description from public.scenes s join public.scene_versions v on v.id = s.current_version_id
           where s.storyboard_id = current_setting('test.board')::uuid and s.position = 1), 'Storm clouds', 'descriptions become the scene description');
select is((select v.character_ids from public.scenes s join public.scene_versions v on v.id = s.current_version_id
           where s.storyboard_id = current_setting('test.board')::uuid and s.position = 1), array['c4a20000-0000-0000-0000-0000000000f1']::uuid[],
          'dialogue speakers become scene characters');
select is((select v.duration_seconds from public.scenes s join public.scene_versions v on v.id = s.current_version_id
           where s.storyboard_id = current_setting('test.board')::uuid and s.position = 1), 3.2::numeric, '8 spoken words at 150 wpm ≈ 3.2 s');
select is((select source_script_version_id from public.storyboards where id = current_setting('test.board')::uuid),
          (select current_version_id from public.scripts where id = '5c000000-0000-0000-0000-0000000000f1'), 'the storyboard links to the script version');
select isnt(public.create_scene_breakdown('5c000000-0000-0000-0000-0000000000f1'), current_setting('test.board')::uuid,
            'running it again makes a new storyboard instead of overwriting');

-- A new version resets approval and blocks the breakdown again
insert into public.script_versions (script_id, title, blocks) values ('5c000000-0000-0000-0000-0000000000f1', 'S', '[{"type":"scene","text":"New"}]');
select is((select approval_status::text from public.scripts where id = '5c000000-0000-0000-0000-0000000000f1'), 'pending_review', 'a new version needs a new approval');
select throws_like($$ select public.create_scene_breakdown('5c000000-0000-0000-0000-0000000000f1') $$,
                   'script_not_approved%', 'the breakdown is blocked again until re-approval');
select throws_ok($$ update public.script_versions set title = 'x' $$, '42501', null, 'script versions cannot be edited');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-0000000000f2","role":"authenticated"}', true);
select throws_ok($$ select public.create_scene_breakdown('5c000000-0000-0000-0000-0000000000f1') $$, 'P0002', null,
                 'another user cannot break down the owner''s script');

select * from finish();
rollback;
