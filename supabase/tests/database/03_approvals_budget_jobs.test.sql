-- Approvals, budget enforcement, background jobs and asset deletion rules (checkpoint 1c).
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

update private.app_config set value = 'true' where key = 'allow_new_auth_users';
insert into auth.users (id, email, aud, role)
values ('aaaaaaaa-0000-0000-0000-0000000000c1', 'owner3@test.local', 'authenticated', 'authenticated'),
       ('bbbbbbbb-0000-0000-0000-0000000000c2', 'other3@test.local', 'authenticated', 'authenticated');
select set_config('test.ws', (select workspace_id::text from public.workspace_members
  where user_id = 'aaaaaaaa-0000-0000-0000-0000000000c1'), true);
select set_config('test.dummy', (select id::text from public.providers
  where workspace_id = current_setting('test.ws')::uuid and key = 'dummy'), true);

select is((select monthly_limit_usd from public.budgets where workspace_id = current_setting('test.ws')::uuid),
          0::numeric, 'a new workspace starts with a $0 monthly limit');
select ok(current_setting('test.dummy') <> '', 'a new workspace has the dummy provider');

-- Setup as the database owner: a project, storyboard, scene and an asset.
insert into public.projects (id, workspace_id, name, video_format)
values ('d0000000-0000-0000-0000-0000000000c1', current_setting('test.ws')::uuid, 'P', 'short_vertical_9_16');
insert into public.storyboards (id, project_id, title) values ('e0000000-0000-0000-0000-0000000000c1', 'd0000000-0000-0000-0000-0000000000c1', 'B');
insert into public.scenes (id, storyboard_id, position) values ('f0000000-0000-0000-0000-0000000000c1', 'e0000000-0000-0000-0000-0000000000c1', 1);
insert into public.assets (id, workspace_id, kind, original_filename, storage_key, mime_type, size_bytes, sha256)
values ('a5000000-0000-0000-0000-0000000000c1', current_setting('test.ws')::uuid, 'reference_image', 'x.png',
        'k/x.png', 'image/png', 10, repeat('b', 64));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000c1","role":"authenticated"}', true);

select lives_ok($$ select public.log_login() $$, 'a logged-in user can record a login');
select ok(exists (select 1 from public.audit_logs where action = 'auth.login'), 'logins appear in the activity log');

-- Approvals
insert into public.approvals (project_id, stage, subject_type, subject_id, decision, comments)
values ('d0000000-0000-0000-0000-0000000000c1', 'scene', 'scene', 'f0000000-0000-0000-0000-0000000000c1', 'approved', 'Looks good');
select is((select approval_status::text from public.scenes where id = 'f0000000-0000-0000-0000-0000000000c1'),
          'approved', 'approving a scene updates its approval status');
select is((select reviewer_id::text from public.approvals limit 1), 'aaaaaaaa-0000-0000-0000-0000000000c1',
          'the reviewer is recorded');
insert into public.scene_versions (scene_id, title) values ('f0000000-0000-0000-0000-0000000000c1', 'v1');
insert into public.scene_versions (scene_id, title) values ('f0000000-0000-0000-0000-0000000000c1', 'v2');
select is((select approval_status::text from public.scenes where id = 'f0000000-0000-0000-0000-0000000000c1'),
          'pending_review', 'saving a new scene version resets its approval');
select throws_ok($$ insert into public.approvals (project_id, stage, decision) values ('d0000000-0000-0000-0000-0000000000c1', 'script', 'rejected') $$,
                 '23514', null, 'a rejection needs a comment');
select throws_ok($$ update public.approvals set decision = 'rejected' $$, '42501', null, 'approval records cannot be edited');
select throws_ok($$ delete from public.approvals $$, '42501', null, 'approval records cannot be deleted');
select ok(exists (select 1 from public.audit_logs where action = 'approval.approved'), 'approvals are audited');

-- Budget: users change limits (audited) but cannot reserve money directly
update public.budgets set monthly_limit_usd = 1.00 where workspace_id = current_setting('test.ws')::uuid;
select ok(exists (select 1 from public.audit_logs where action = 'budget.updated'
                  and details -> 'monthly_limit_usd' ->> 'to' = '1.0000'), 'limit changes are audited with old and new values');
select throws_ok($$ select public.reserve_budget(current_setting('test.ws')::uuid, null, current_setting('test.dummy')::uuid, 0.4) $$,
                 '42501', null, 'users cannot call reserve_budget directly');
select throws_ok($$ update public.budget_reservations set status = 'released' $$, '42501', null,
                 'users cannot alter reservations');

-- Jobs: server-controlled fields cannot be forged
insert into public.jobs (id, project_id, provider_id, kind, idempotency_key)
values ('10000000-0000-0000-0000-0000000000c1', 'd0000000-0000-0000-0000-0000000000c1', current_setting('test.dummy')::uuid, 'dummy.render', 'job-1'),
       ('10000000-0000-0000-0000-0000000000c2', 'd0000000-0000-0000-0000-0000000000c1', current_setting('test.dummy')::uuid, 'dummy.render', 'job-2'),
       ('10000000-0000-0000-0000-0000000000c3', 'd0000000-0000-0000-0000-0000000000c1', current_setting('test.dummy')::uuid, 'dummy.render', 'job-3');
select throws_ok($$ insert into public.jobs (project_id, provider_id, kind, idempotency_key)
                    values ('d0000000-0000-0000-0000-0000000000c1', current_setting('test.dummy')::uuid, 'dummy.render', 'job-1') $$,
                 '23505', null, 'duplicate jobs are prevented by the idempotency key');
select throws_ok($$ update public.jobs set status = 'succeeded' $$, '42501', null, 'users cannot change job status directly');
select throws_ok($$ select public.claim_job('w') $$, '42501', null, 'users cannot claim jobs');

-- Asset deletion only via the backend
select throws_ok($$ update public.assets set status = 'deleted' where id = 'a5000000-0000-0000-0000-0000000000c1' $$,
                 '42501', null, 'users cannot mark files deleted themselves');

-- Worker (service role): $1 limit, $0.40 per job: two run, the third is blocked
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is((select id::text from public.claim_job('w1')), '10000000-0000-0000-0000-0000000000c1', 'worker claims the oldest job');
select ok(public.reserve_job_budget('10000000-0000-0000-0000-0000000000c1', 'w1'), 'first job gets budget');
select is(public.finish_job('10000000-0000-0000-0000-0000000000c1', 'w1', 'succeeded', '{"ok":true}'), 'succeeded'::public.job_status,
          'first job succeeds');
select is((select cost_usd from public.usage_records where job_id = '10000000-0000-0000-0000-0000000000c1'), 0.4000::numeric,
          'actual cost is recorded as usage');

select is((select id::text from public.claim_job('w1')), '10000000-0000-0000-0000-0000000000c2', 'worker claims the next job');
select ok(public.reserve_job_budget('10000000-0000-0000-0000-0000000000c2', 'w1'), 'second job gets budget');

-- Worker "crashes" mid-job: the lease expires and the job is recovered.
reset role;
update public.jobs set lease_expires_at = now() - interval '1 second' where id = '10000000-0000-0000-0000-0000000000c2';
set local role service_role;
select is((select attempts from public.claim_job('w2')), 2, 'an abandoned job is recovered by a new worker (attempt 2)');
select throws_ok($$ select public.heartbeat_job('10000000-0000-0000-0000-0000000000c2', 'w1', 50) $$, 'P0001', null,
                 'the old worker can no longer touch the job');
select is((select count(*)::int from public.budget_reservations where job_id = '10000000-0000-0000-0000-0000000000c2'), 1,
          'a recovered job reuses its budget reservation');
select ok(public.reserve_job_budget('10000000-0000-0000-0000-0000000000c2', 'w2'), 'recovered job keeps its budget');
select is(public.finish_job('10000000-0000-0000-0000-0000000000c2', 'w2', 'succeeded'), 'succeeded'::public.job_status,
          'recovered job completes');

select is((select id::text from public.claim_job('w2')), '10000000-0000-0000-0000-0000000000c3', 'worker claims the third job');
select ok(not public.reserve_job_budget('10000000-0000-0000-0000-0000000000c3', 'w2'), 'third job is refused budget');
select is((select status::text from public.jobs where id = '10000000-0000-0000-0000-0000000000c3'), 'blocked',
          'the over-budget job is blocked, not run');
select matches((select last_error from public.jobs where id = '10000000-0000-0000-0000-0000000000c3'), '^budget_exceeded',
               'the block reason says the budget would be exceeded');

-- Owner can cancel the blocked job; another user cannot touch it or see anything
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select is(public.set_job_state('10000000-0000-0000-0000-0000000000c3', 'cancel'), 'cancelled'::public.job_status,
          'owner can cancel a blocked job');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-0000000000c2","role":"authenticated"}', true);
select throws_ok($$ select public.set_job_state('10000000-0000-0000-0000-0000000000c3', 'retry') $$, '42501', null,
                 'another user cannot control the owner''s jobs');
select is((select count(*)::int from public.jobs) + (select count(*)::int from public.usage_records)
          + (select count(*)::int from public.approvals), 0, 'another user sees no jobs, usage or approvals');

select * from finish();
rollback;
