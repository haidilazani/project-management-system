-- Rows written by version 1, so the milestones migration is tested on existing data.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'old@x.com');
insert into workspaces (id, name, slug) values ('10000000-0000-0000-0000-000000000001', 'Old', 'old-ws');
insert into workspace_members (workspace_id, user_id, role) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f1', 'owner');
insert into projects (id, workspace_id, name) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Old project');
insert into issues (id, project_id, number, title) values ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 0, 'Old issue');
insert into dev_updates (id, project_id, author_id, body) values ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f1', E'fixed src/secret.ts\nmore');
insert into update_issue_links (dev_update_id, issue_id) values ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001');
