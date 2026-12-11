-- emoji shown next to a task (chosen by the AI or by keyword), like Structured's task icons
alter table tasks add column if not exists icon text;
