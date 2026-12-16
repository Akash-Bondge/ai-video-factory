-- Reference analyses, project style and cast, stage 4 approval tied to versions (Phase 3a).
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

update private.app_config set value = 'true' where key = 'allow_new_auth_users';
insert into auth.users (id, email, aud, role)
values ('aaaaaaaa-0000-0000-0000-000000000071', 'owner7@test.local', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-000000000072', 'other7@test.local', 'authenticated', 'authenticated');
select set_config('test.ws', (select workspace_id::text from public.workspace_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000071'), true);
select set_config('test.ws2', (select workspace_id::text from public.workspace_members where user_id = 'bbbbbbbb-0000-0000-0000-000000000072'), true);
insert into public.projects (id, workspace_id, name, video_format)
values ('d0000000-0000-0000-0000-000000000071', current_setting('test.ws')::uuid, 'Cast P', 'short_vertical_9_16'),
       ('d0000000-0000-0000-0000-000000000073', current_setting('test.ws2')::uuid, 'Other P', 'short_vertical_9_16');
insert into public.assets (id, workspace_id, kind, original_filename, storage_key, mime_type, size_bytes, sha256)
values ('a5500000-0000-0000-0000-000000000071', current_setting('test.ws')::uuid, 'reference_video', 'r.mp4', 'k/r.mp4', 'video/mp4', 10, repeat('a', 64)),
       ('a5500000-0000-0000-0000-000000000072', current_setting('test.ws')::uuid, 'character_image', 'c.png', 'k/c.png', 'image/png', 10, repeat('b', 64));
insert into public.characters (id, workspace_id) values
  ('c4a20000-0000-0000-0000-000000000071', current_setting('test.ws')::uuid),
  ('c4a20000-0000-0000-0000-000000000072', current_setting('test.ws2')::uuid);
insert into public.character_versions (character_id, name) values
  ('c4a20000-0000-0000-0000-000000000071', 'Asha'), ('c4a20000-0000-0000-0000-000000000072', 'Other');
insert into public.style_profiles (id, workspace_id) values ('5d000000-0000-0000-0000-000000000071', current_setting('test.ws')::uuid);
insert into public.style_profile_versions (style_profile_id, name) values ('5d000000-0000-0000-0000-000000000071', 'Warm paper');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000071","role":"authenticated"}', true);

-- Reference analyses
select lives_ok($$ insert into public.reference_analyses (asset_id, pacing) values ('a5500000-0000-0000-0000-000000000071', 'Fast cuts') $$,
                'a reference video can be analysed');
select throws_ok($$ insert into public.reference_analyses (asset_id) values ('a5500000-0000-0000-0000-000000000072') $$,
                 '23514', null, 'only reference videos can be analysed');
select throws_ok($$ update public.reference_analyses set technical = '{}' $$, '42501', null, 'users cannot write the measured facts');
select throws_ok($$ delete from public.reference_analyses $$, '42501', null, 'analyses cannot be deleted');

-- Stage 4 needs a style and a cast
select throws_like($$ insert into public.approvals (project_id, stage, decision) values ('d0000000-0000-0000-0000-000000000071', 'character_style', 'approved') $$,
                   'style_required%', 'stage 4 needs a style');
update public.projects set style_profile_id = '5d000000-0000-0000-0000-000000000071' where id = 'd0000000-0000-0000-0000-000000000071';
select throws_like($$ insert into public.approvals (project_id, stage, decision) values ('d0000000-0000-0000-0000-000000000071', 'character_style', 'approved') $$,
                   'cast_required%', 'stage 4 needs a cast');
select throws_ok($$ insert into public.project_cast (project_id, character_id) values ('d0000000-0000-0000-0000-000000000071', 'c4a20000-0000-0000-0000-000000000072') $$,
                 '23503', null, 'characters from another workspace cannot join the cast');
insert into public.project_cast (project_id, character_id, role) values ('d0000000-0000-0000-0000-000000000071', 'c4a20000-0000-0000-0000-000000000071', 'hero');
select throws_ok($$ insert into public.project_cast (project_id, character_id) values ('d0000000-0000-0000-0000-000000000071', 'c4a20000-0000-0000-0000-000000000071') $$,
                 '23505', null, 'a character is in the cast only once');

insert into public.approvals (project_id, stage, decision) values ('d0000000-0000-0000-0000-000000000071', 'character_style', 'approved');
select is((select reviewed_versions -> 'characters' ->> 'c4a20000-0000-0000-0000-000000000071' from public.approvals where stage = 'character_style'),
          (select current_version_id::text from public.characters where id = 'c4a20000-0000-0000-0000-000000000071'),
          'the approval records the character version reviewed');
select is((select current from public.stage4_status('d0000000-0000-0000-0000-000000000071')), true, 'approved and current');

insert into public.character_versions (character_id, name) values ('c4a20000-0000-0000-0000-000000000071', 'Asha v2');
select is((select current from public.stage4_status('d0000000-0000-0000-0000-000000000071')), false, 'a new character version shows as changed since approval');

update public.project_cast set removed_at = now() where character_id = 'c4a20000-0000-0000-0000-000000000071';
select is((select count(*)::int from public.project_cast where removed_at is not null), 1, 'removing from the cast keeps the record');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000072","role":"authenticated"}', true);
select is((select count(*)::int from public.reference_analyses) + (select count(*)::int from public.project_cast), 0, 'another user sees none of it');
select throws_ok($$ update public.projects set style_profile_id = '5d000000-0000-0000-0000-000000000071' where id = 'd0000000-0000-0000-0000-000000000073' $$,
                 '23503', null, 'cannot point at another workspace''s style');

select * from finish();
rollback;
