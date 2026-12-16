-- Scene production instructions and storyboard approval tied to scene versions (Phase 3b).
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

update private.app_config set value = 'true' where key = 'allow_new_auth_users';
insert into auth.users (id, email, aud, role)
values ('aaaaaaaa-0000-0000-0000-000000000081', 'owner8@test.local', 'authenticated', 'authenticated');
select set_config('test.ws', (select workspace_id::text from public.workspace_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000081'), true);
insert into public.projects (id, workspace_id, name, video_format)
values ('d0000000-0000-0000-0000-000000000081', current_setting('test.ws')::uuid, 'Board P', 'short_vertical_9_16');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000081","role":"authenticated"}', true);

insert into public.storyboards (id, project_id, title) values ('b0000000-0000-0000-0000-000000000081', 'd0000000-0000-0000-0000-000000000081', 'Board');
select throws_like($$ insert into public.approvals (project_id, stage, subject_type, subject_id, decision)
                      values ('d0000000-0000-0000-0000-000000000081', 'storyboard', 'storyboard', 'b0000000-0000-0000-0000-000000000081', 'approved') $$,
                   'storyboard_empty%', 'an empty storyboard cannot be approved');

insert into public.scenes (id, storyboard_id, position) values
  ('5ce00000-0000-0000-0000-000000000081', 'b0000000-0000-0000-0000-000000000081', 1),
  ('5ce00000-0000-0000-0000-000000000082', 'b0000000-0000-0000-0000-000000000081', 2);
insert into public.scene_versions (scene_id, title, shot_size, camera_movement, production_approach, planned_images, voice_over)
values ('5ce00000-0000-0000-0000-000000000081', 'One', 'Close-up', 'Slow push in', 'stills_and_motion', 3, true),
       ('5ce00000-0000-0000-0000-000000000082', 'Two', 'Wide', 'Static', 'video_clip', 0, false);

select is((select planned_images from public.scene_versions where title = 'One'), 3, 'planned outputs are stored');
select throws_ok($$ insert into public.scene_versions (scene_id, title, production_approach) values ('5ce00000-0000-0000-0000-000000000081', 'x', 'magic') $$,
                 '23514', null, 'unknown production approaches are rejected');
select throws_ok($$ insert into public.scene_versions (scene_id, title, planned_images) values ('5ce00000-0000-0000-0000-000000000081', 'x', 51) $$,
                 '23514', null, 'image count is capped');
select throws_ok($$ insert into public.approvals (project_id, stage, subject_type, subject_id, decision)
                    values ('d0000000-0000-0000-0000-000000000081', 'scene', 'storyboard', 'b0000000-0000-0000-0000-000000000081', 'approved') $$,
                 '23514', null, 'storyboard decisions must use the storyboard stage');

insert into public.approvals (project_id, stage, subject_type, subject_id, decision)
values ('d0000000-0000-0000-0000-000000000081', 'storyboard', 'storyboard', 'b0000000-0000-0000-0000-000000000081', 'approved');
select is((select jsonb_object_keys_count from (select count(*)::int as jsonb_object_keys_count from public.approvals a, jsonb_object_keys(a.reviewed_versions) where a.stage = 'storyboard') x),
          2, 'the approval records both scene versions');
select is((select current from public.storyboard_status('b0000000-0000-0000-0000-000000000081')), true, 'approved and current');

insert into public.scene_versions (scene_id, title) values ('5ce00000-0000-0000-0000-000000000082', 'Two, edited');
select is((select changed_scenes from public.storyboard_status('b0000000-0000-0000-0000-000000000081')),
          array['5ce00000-0000-0000-0000-000000000082']::uuid[], 'the edited scene is listed as changed');

update public.scenes set archived_at = now() where id = '5ce00000-0000-0000-0000-000000000082';
insert into public.approvals (project_id, stage, subject_type, subject_id, decision)
values ('d0000000-0000-0000-0000-000000000081', 'storyboard', 'storyboard', 'b0000000-0000-0000-0000-000000000081', 'approved');
select is((select current from public.storyboard_status('b0000000-0000-0000-0000-000000000081')), true, 're-approving makes it current again');
select is((select reviewed_versions from public.approvals where stage = 'scene' limit 1), null, 'other decisions keep no snapshot');

select * from finish();
rollback;
