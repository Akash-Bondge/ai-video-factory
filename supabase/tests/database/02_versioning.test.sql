-- Version history, immutability and workspace isolation for checkpoint 1b.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

update private.app_config set value = 'true' where key = 'allow_new_auth_users';
insert into auth.users (id, email, aud, role)
values ('aaaaaaaa-0000-0000-0000-00000000000a', 'owner2@test.local', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-00000000000b', 'other2@test.local', 'authenticated', 'authenticated');

select set_config('test.ws_a', (select workspace_id::text from public.workspace_members
  where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), true);
select set_config('test.ws_b', (select workspace_id::text from public.workspace_members
  where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'), true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- Character with three saves
insert into public.characters (id, workspace_id)
values ('c0000000-0000-0000-0000-000000000001', current_setting('test.ws_a')::uuid);
insert into public.character_versions (character_id, name, clothing)
values ('c0000000-0000-0000-0000-000000000001', 'Asha', 'red scarf');
insert into public.character_versions (character_id, name, clothing)
values ('c0000000-0000-0000-0000-000000000001', 'Asha', 'blue scarf');

select is((select max(version_number) from public.character_versions
           where character_id = 'c0000000-0000-0000-0000-000000000001'), 2, 'versions are numbered 1, 2');
select is((select v.clothing from public.characters c join public.character_versions v on v.id = c.current_version_id
           where c.id = 'c0000000-0000-0000-0000-000000000001'), 'blue scarf', 'character points at the latest version');

-- Restore version 1 = copy it into a new version 3
insert into public.character_versions (character_id, name, clothing, change_note)
select character_id, name, clothing, 'Restored from version 1' from public.character_versions
where character_id = 'c0000000-0000-0000-0000-000000000001' and version_number = 1;
select is((select v.version_number from public.characters c join public.character_versions v on v.id = c.current_version_id
           where c.id = 'c0000000-0000-0000-0000-000000000001'), 3, 'restoring creates version 3');
select is((select count(*)::int from public.character_versions
           where character_id = 'c0000000-0000-0000-0000-000000000001'), 3, 'all three versions are kept');

select throws_ok($$ update public.character_versions set clothing = 'green' $$, '42501', null,
                 'versions cannot be edited');
select throws_ok($$ delete from public.character_versions $$, '42501', null, 'versions cannot be deleted');
select throws_ok($$ delete from public.characters $$, '42501', null, 'characters cannot be deleted');

-- A client cannot choose its own version number or workspace
insert into public.character_versions (character_id, name, workspace_id)
values ('c0000000-0000-0000-0000-000000000001', 'Asha', current_setting('test.ws_b')::uuid);
select is((select workspace_id::text from public.character_versions
           where character_id = 'c0000000-0000-0000-0000-000000000001' and version_number = 4),
          current_setting('test.ws_a'), 'workspace is taken from the parent, not the client');

-- Storyboard and scenes (project created as the database owner for brevity)
reset role;
insert into public.projects (id, workspace_id, name, video_format)
values ('d0000000-0000-0000-0000-000000000001', current_setting('test.ws_a')::uuid, 'P', 'short_vertical_9_16');
set local role authenticated;
insert into public.storyboards (id, project_id, title)
values ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'Main');
select is((select workspace_id::text from public.storyboards where id = 'e0000000-0000-0000-0000-000000000001'),
          current_setting('test.ws_a'), 'storyboard inherits the project workspace');

insert into public.scenes (id, storyboard_id, position)
values ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 1);
insert into public.scene_versions (scene_id, title, duration_seconds)
values ('f0000000-0000-0000-0000-000000000001', 'Opening', 4.5);
select is((select v.title from public.scenes s join public.scene_versions v on v.id = s.current_version_id
           where s.id = 'f0000000-0000-0000-0000-000000000001'), 'Opening', 'scene has a current version');
select lives_ok($$ update public.scenes set position = 2 where id = 'f0000000-0000-0000-0000-000000000001' $$,
                'scenes can be reordered');
select throws_ok($$ update public.scenes set current_version_id = null $$, '42501', null,
                 'users cannot repoint the current version directly');

-- Prompt versions are stored separately
insert into public.prompts (id, workspace_id) values ('a1000000-0000-0000-0000-000000000001', current_setting('test.ws_a')::uuid);
insert into public.prompt_versions (prompt_id, name, body) values ('a1000000-0000-0000-0000-000000000001', 'Scene', 'A {subject}');
select is((select count(*)::int from public.prompt_versions), 1, 'prompt version saved');

-- Assets: users cannot insert file records or change file facts
select throws_ok($$
  insert into public.assets (workspace_id, kind, original_filename, storage_key, mime_type, size_bytes, sha256)
  values (current_setting('test.ws_a')::uuid, 'reference_video', 'x.mp4', 'k/x.mp4', 'video/mp4', 1, repeat('a', 64))
$$, '42501', null, 'only the backend can create file records');

-- Audit entries were written
select ok((select count(*) from public.audit_logs where action = 'character_version.created') >= 3,
          'character versions are recorded in the audit log');

-- Another user sees none of it
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from public.character_versions), 0, 'other user cannot see character versions');
select is((select count(*)::int from public.scenes), 0, 'other user cannot see scenes');
select throws_ok($$
  insert into public.character_versions (character_id, name) values ('c0000000-0000-0000-0000-000000000001', 'Hijack')
$$, null, null, 'other user cannot add versions to the owner''s character');

select * from finish();
rollback;
