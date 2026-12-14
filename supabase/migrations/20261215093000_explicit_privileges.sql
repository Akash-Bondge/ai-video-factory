-- Make table privileges explicit and identical in every environment.
-- Some Supabase setups auto-grant ALL on new public tables to API roles; this
-- migration removes everything first and grants only what the app needs.
-- No API role may DELETE: projects are archived, the audit log is append-only.

revoke all on public.workspaces, public.workspace_members, public.projects, public.audit_logs
  from anon, authenticated, service_role;

-- Logged-in user (Row Level Security filters every row)
grant select on public.workspaces, public.workspace_members, public.projects, public.audit_logs
  to authenticated;
grant update (name) on public.workspaces to authenticated;
grant insert (workspace_id, name, description, content_category, target_audience, language, video_format,
              target_duration_seconds, status, style_profile_id, budget_allocation_usd)
  on public.projects to authenticated;
grant update (name, description, content_category, target_audience, language, video_format,
              target_duration_seconds, status, style_profile_id, budget_allocation_usd)
  on public.projects to authenticated;

-- Backend and worker (secret key)
grant select, insert, update on public.workspaces, public.workspace_members, public.projects
  to service_role;
grant select, insert on public.audit_logs to service_role;

-- Future tables in public start with no API access; each migration grants explicitly.
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
