-- Price list, cost estimate and production readiness (Phase 3c/3d).
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

update private.app_config set value = 'true' where key = 'allow_new_auth_users';
insert into auth.users (id, email, aud, role)
values ('aaaaaaaa-0000-0000-0000-000000000091', 'owner9@test.local', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-000000000092', 'other9@test.local', 'authenticated', 'authenticated');
select set_config('test.ws', (select workspace_id::text from public.workspace_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000091'), true);
insert into public.projects (id, workspace_id, name, video_format)
values ('d0000000-0000-0000-0000-000000000091', current_setting('test.ws')::uuid, 'Estimate P', 'short_vertical_9_16');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000091","role":"authenticated"}', true);

insert into public.storyboards (id, project_id, title) values ('b0000000-0000-0000-0000-000000000091', 'd0000000-0000-0000-0000-000000000091', 'Board');
insert into public.scenes (id, storyboard_id, position) values ('5ce00000-0000-0000-0000-000000000091', 'b0000000-0000-0000-0000-000000000091', 1);
insert into public.scene_versions (scene_id, title, description, background, shot_size, lighting_preset, duration_seconds,
                                   production_approach, planned_images, voice_over, script_reference)
values ('5ce00000-0000-0000-0000-000000000091', 'One', 'A storm', 'Cliff', 'Wide', 'Overcast', 4, 'stills_and_motion', 3, false, 'Words');

select is((public.estimate_storyboard_cost('b0000000-0000-0000-0000-000000000091') ->> 'complete')::boolean, false,
          'without prices the estimate is incomplete');
select is(public.estimate_storyboard_cost('b0000000-0000-0000-0000-000000000091') -> 'unknown', '["image"]'::jsonb,
          'only the capabilities actually used are reported unknown');

select throws_ok($$ insert into public.provider_prices (workspace_id, provider_label, capability, unit_cost_usd)
                    values (current_setting('test.ws')::uuid, 'X', 'image', 0.04) $$,
                 '23514', null, 'a price needs a source and a date');
insert into public.provider_prices (workspace_id, provider_label, capability, unit_cost_usd, source_url, checked_on, is_default)
values (current_setting('test.ws')::uuid, 'Image model A', 'image', 0.04, 'https://example.com/pricing', current_date, true);
select throws_ok($$ insert into public.provider_prices (workspace_id, provider_label, capability, is_default)
                    values (current_setting('test.ws')::uuid, 'Image model B', 'image', true) $$,
                 '23505', null, 'only one price per capability is used for estimates');
select throws_ok($$ delete from public.provider_prices $$, '42501', null, 'prices cannot be deleted');

select is((public.estimate_storyboard_cost('b0000000-0000-0000-0000-000000000091') ->> 'known_cost_usd')::numeric, 0.12::numeric,
          '3 images at $0.04 = $0.12');
select is((public.estimate_storyboard_cost('b0000000-0000-0000-0000-000000000091') ->> 'fits_budget')::boolean, false,
          'a $0 monthly budget does not fit');
update public.budgets set monthly_limit_usd = 10;
select is((public.estimate_storyboard_cost('b0000000-0000-0000-0000-000000000091') ->> 'fits_budget')::boolean, true,
          'it fits once a monthly budget is set');

select is((select count(*)::int from public.production_readiness('b0000000-0000-0000-0000-000000000091')), 9, 'nine readiness checks');
select is((select ok from public.production_readiness('b0000000-0000-0000-0000-000000000091') where sort = 1), false, 'the concept is not approved');
select matches((select detail from public.production_readiness('b0000000-0000-0000-0000-000000000091') where sort = 5), 'prompt',
               'a scene without a prompt is reported');
select is((select ok from public.production_readiness('b0000000-0000-0000-0000-000000000091') where sort = 8), true, 'the estimate is complete');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000092","role":"authenticated"}', true);
select throws_ok($$ select public.estimate_storyboard_cost('b0000000-0000-0000-0000-000000000091') $$, 'P0002', null,
                 'another user cannot estimate the owner''s storyboard');

select * from finish();
rollback;
