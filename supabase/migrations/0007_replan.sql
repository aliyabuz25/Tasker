-- Replan (Structured-style): how many times a task was pushed to a later time or to the inbox.
-- The UI shows a badge after 3 postponements.
alter table tasks add column if not exists postponed int not null default 0;
