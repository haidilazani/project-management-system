-- RLS smoke test: owner A, developer B (on P1 only), outsider C. Lines marked "expect error" should fail.
\set ON_ERROR_STOP 0
grant all on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-00000000000a','a@x.com'),
 ('00000000-0000-0000-0000-00000000000b','b@x.com'),
 ('00000000-0000-0000-0000-00000000000c','c@x.com');
set role authenticated;
-- A
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select create_workspace('Acme','acme') as ws \gset
select add_workspace_member(:'ws','B@x.com','developer');
insert into projects(workspace_id,name,owner_id) values (:'ws','P1',auth.uid()) returning id as p1 \gset
insert into projects(workspace_id,name,owner_id) values (:'ws','P2',auth.uid()) returning id as p2 \gset
insert into project_members(project_id,user_id) values (:'p1','00000000-0000-0000-0000-00000000000b');
insert into documents(project_id,title) values (:'p1','Overview');
select 'A sees projects', count(*) from projects;
-- B
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select 'B sees projects (expect 1)', count(*) from projects;
select 'B sees docs (expect 1)', count(*) from documents;
insert into issues(project_id,title,reporter_id,number) values (:'p1','bug one',auth.uid(),0) returning number;
insert into issues(project_id,title,reporter_id,number) values (:'p1','bug two',auth.uid(),0) returning number, workspace_id = :'ws' as ws_ok;
insert into dev_updates(project_id,author_id,body) values (:'p1',auth.uid(),'did stuff') returning id as u1 \gset
insert into update_issue_links(dev_update_id,issue_id) select :'u1', id from issues where number=1;
select 'B links (expect 1)', count(*) from update_issue_links;
insert into issue_comments(issue_id,author_id,body) select id, auth.uid(), 'hi' from issues where number=1;
update project_members set focus='building' where user_id=auth.uid();
select 'B focus', focus from project_members where user_id=auth.uid();
update issues set status='closed' where number=1 returning closed_at is not null as closed_set;
\echo expect error: B cannot create project
insert into projects(workspace_id,name) values (:'ws','Nope');
\echo expect error: B cannot add doc to P2
insert into documents(project_id,title) values (:'p2','x');
select 'B sees teammates profiles (expect 2)', count(*) from profiles;
-- C
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select 'C sees projects (expect 0)', count(*) from projects;
select 'C sees issues (expect 0)', count(*) from issues;
select 'C sees profiles (expect 1)', count(*) from profiles;
\echo expect error: C cannot add doc to P1
insert into documents(project_id,title) values (:'p1','x');
\echo expect error: C cannot spoof workspace
insert into projects(workspace_id,name) values (:'ws','Evil');
\echo expect error: C cannot add self
select add_workspace_member(:'ws','c@x.com','owner');
select 'C workspaces (expect 0)', count(*) from workspaces;
