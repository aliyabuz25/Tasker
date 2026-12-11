-- Leyla: core schema (companies, branches, projects, tasks, subtasks, history, reminders, chat)
create extension if not exists pgcrypto;

create type member_role as enum ('owner','manager','employee');
create type task_status as enum ('todo','in_progress','review','done','cancelled');
create type task_priority as enum ('low','normal','high','urgent');
create type assignee_state as enum ('active','handed_off','removed');
create type task_event_type as enum ('created','updated','status_changed','assigned','handed_off','unassigned','subtask_added','comment','due_changed','reminder_set');
create type msg_kind as enum ('text','voice','system','ai');
create type msg_channel as enum ('app','telegram','whatsapp');

create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key,                       -- = auth.users.id
  full_name text not null,
  phone text unique,
  telegram_chat_id bigint unique,
  language text not null default 'tr' check (language in ('tr','az','en','ru')),
  timezone text not null default 'Asia/Baku',
  created_at timestamptz not null default now()
);

create table members (
  company_id uuid not null references companies on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  branch_id uuid references branches on delete set null,
  role member_role not null default 'employee',
  primary key (company_id, user_id)
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies on delete cascade,
  branch_id uuid references branches on delete set null,
  name text not null,
  description text,
  created_by uuid not null references profiles,
  created_at timestamptz not null default now()
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies on delete cascade,
  project_id uuid not null references projects on delete cascade,
  parent_task_id uuid references tasks on delete cascade,   -- subtasks
  title text not null,
  description text,
  status task_status not null default 'todo',
  priority task_priority not null default 'normal',
  due_at timestamptz,
  created_by uuid not null references profiles,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on tasks (project_id);
create index on tasks (parent_task_id);
create index on tasks (due_at) where status not in ('done','cancelled');

-- A task can have several assignees; handing off keeps the old row (state = handed_off)
create table task_assignees (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks on delete cascade,
  user_id uuid not null references profiles,
  assigned_by uuid not null references profiles,
  state assignee_state not null default 'active',
  handed_off_to uuid references profiles,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index task_assignees_one_active on task_assignees (task_id, user_id) where state = 'active';
create index on task_assignees (user_id) where state = 'active';

-- Append-only history
create table task_events (
  id bigint generated always as identity primary key,
  task_id uuid not null references tasks on delete cascade,
  actor_id uuid references profiles,
  type task_event_type not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on task_events (task_id, id);

create table reminders (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references tasks on delete cascade,
  user_id uuid not null references profiles,       -- who gets reminded
  created_by uuid not null references profiles,
  note text,
  remind_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index on reminders (remind_at) where sent_at is null;

-- Chat (app, Telegram, WhatsApp share one table)
create table messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies on delete cascade,
  user_id uuid not null references profiles,       -- the human this conversation belongs to
  sender text not null check (sender in ('user','ai')),
  kind msg_kind not null default 'text',
  channel msg_channel not null default 'app',
  body text,
  audio_path text,
  detected_lang text,
  proposal jsonb,                                  -- AI-parsed task draft awaiting confirmation
  proposal_state text check (proposal_state in ('pending','confirmed','rejected')),
  created_at timestamptz not null default now()
);
create index on messages (user_id, created_at desc);

-- ───────── Automatic history & bookkeeping ─────────
create or replace function current_uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create or replace function trg_tasks_audit() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into task_events(task_id, actor_id, type, data)
      values (new.id, new.created_by, 'created', jsonb_build_object('title', new.title));
    if new.parent_task_id is not null then
      insert into task_events(task_id, actor_id, type, data)
        values (new.parent_task_id, new.created_by, 'subtask_added', jsonb_build_object('subtask_id', new.id, 'title', new.title));
    end if;
  else
    new.updated_at := now();
    if new.status is distinct from old.status then
      new.completed_at := case when new.status = 'done' then now() else null end;
      insert into task_events(task_id, actor_id, type, data)
        values (new.id, coalesce(current_uid(), new.created_by), 'status_changed', jsonb_build_object('from', old.status, 'to', new.status));
    end if;
    if new.due_at is distinct from old.due_at then
      insert into task_events(task_id, actor_id, type, data)
        values (new.id, coalesce(current_uid(), new.created_by), 'due_changed', jsonb_build_object('from', old.due_at, 'to', new.due_at));
    end if;
    if new.title is distinct from old.title or new.description is distinct from old.description or new.priority is distinct from old.priority then
      insert into task_events(task_id, actor_id, type, data)
        values (new.id, coalesce(current_uid(), new.created_by), 'updated', jsonb_build_object('title', new.title, 'priority', new.priority));
    end if;
  end if;
  return new;
end $$;
create trigger tasks_audit_ins after insert on tasks for each row execute function trg_tasks_audit();
create trigger tasks_audit_upd before update on tasks for each row execute function trg_tasks_audit();

create or replace function trg_assignees_audit() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into task_events(task_id, actor_id, type, data)
      values (new.task_id, new.assigned_by, 'assigned', jsonb_build_object('user_id', new.user_id));
  elsif new.state is distinct from old.state then
    new.ended_at := now();
    insert into task_events(task_id, actor_id, type, data)
      values (new.task_id, coalesce(current_uid(), new.assigned_by),
              case new.state when 'handed_off' then 'handed_off'::task_event_type else 'unassigned'::task_event_type end,
              jsonb_build_object('user_id', new.user_id, 'to', new.handed_off_to));
  end if;
  return new;
end $$;
create trigger assignees_audit_ins after insert on task_assignees for each row execute function trg_assignees_audit();
create trigger assignees_audit_upd before update on task_assignees for each row execute function trg_assignees_audit();

-- Hand a task over: ends my assignment, gives it to someone else (history keeps both)
create or replace function handoff_task(p_task uuid, p_from uuid, p_to uuid) returns void language plpgsql as $$
begin
  update task_assignees set state = 'handed_off', handed_off_to = p_to
   where task_id = p_task and user_id = p_from and state = 'active';
  if not found then raise exception 'user % is not an active assignee of task %', p_from, p_task; end if;
  insert into task_assignees(task_id, user_id, assigned_by)
    values (p_task, p_to, p_from)
    on conflict do nothing;
end $$;

-- ───────── Row level security (Supabase) ─────────
create or replace function is_member(p_company uuid) returns boolean language sql stable security definer as $$
  select exists (select 1 from members where company_id = p_company and user_id = current_uid())
$$;

alter table companies enable row level security;
alter table branches enable row level security;
alter table members enable row level security;
alter table projects enable row level security;
alter table tasks enable row level security;
alter table task_assignees enable row level security;
alter table task_events enable row level security;
alter table reminders enable row level security;
alter table messages enable row level security;
alter table profiles enable row level security;

create policy profiles_read on profiles for select using (
  id = current_uid() or exists (select 1 from members a join members b on a.company_id = b.company_id
                                where a.user_id = current_uid() and b.user_id = profiles.id));
create policy profiles_self_update on profiles for update using (id = current_uid());
create policy companies_read on companies for select using (is_member(id));
create policy branches_read on branches for select using (is_member(company_id));
create policy members_read on members for select using (is_member(company_id));
-- everyone in the company can create and work with projects/tasks
create policy projects_all on projects for all using (is_member(company_id)) with check (is_member(company_id) and created_by = current_uid());
create policy tasks_all on tasks for all using (is_member(company_id)) with check (is_member(company_id));
create policy assignees_all on task_assignees for all
  using (exists (select 1 from tasks t where t.id = task_id and is_member(t.company_id)))
  with check (exists (select 1 from tasks t where t.id = task_id and is_member(t.company_id)));
create policy events_read on task_events for select
  using (exists (select 1 from tasks t where t.id = task_id and is_member(t.company_id)));
create policy reminders_own on reminders for all using (user_id = current_uid() or created_by = current_uid());
create policy messages_own on messages for all using (user_id = current_uid()) with check (user_id = current_uid());
