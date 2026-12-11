\set ON_ERROR_STOP on
begin;
insert into companies(id,name) values ('00000000-0000-0000-0000-0000000000c1','Test Co');
insert into profiles(id,full_name) values
 ('00000000-0000-0000-0000-00000000000a','Ali'),
 ('00000000-0000-0000-0000-00000000000b','Resad'),
 ('00000000-0000-0000-0000-00000000000c','Leyla');
insert into members(company_id,user_id,role) select '00000000-0000-0000-0000-0000000000c1', id, 'employee' from profiles;
insert into projects(id,company_id,name,created_by) values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000c1','Depo','00000000-0000-0000-0000-00000000000a');
insert into tasks(id,company_id,project_id,title,created_by) values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000d1','Depo sayimi','00000000-0000-0000-0000-00000000000a');
insert into tasks(company_id,project_id,parent_task_id,title,created_by) values ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000e1','Raf A','00000000-0000-0000-0000-00000000000b');
insert into task_assignees(task_id,user_id,assigned_by) values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',true);
select handoff_task('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c');
update tasks set status='done' where id='00000000-0000-0000-0000-0000000000e1';
select e.id, p.full_name as actor, e.type, e.data from task_events e left join profiles p on p.id=e.actor_id where e.task_id='00000000-0000-0000-0000-0000000000e1' order by e.id;
select pr.full_name, a.state, ho.full_name as handed_to from task_assignees a join profiles pr on pr.id=a.user_id left join profiles ho on ho.id=a.handed_off_to;
select status, completed_at is not null as has_completed_at from tasks where id='00000000-0000-0000-0000-0000000000e1';
rollback;
