-- The backend and worker use the service role (secret key). This project does not
-- grant table access automatically, so grant it explicitly. DELETE is never granted:
-- projects are archived, and the audit log is append-only (also enforced by triggers).
grant select, insert, update on public.workspaces, public.workspace_members, public.projects
  to service_role;
grant select, insert on public.audit_logs to service_role;
grant usage on all sequences in schema public to service_role;
