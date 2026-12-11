-- How long a task takes, in minutes ("yarım saat", "17:00-18:00"). Null = no length.
alter table tasks add column if not exists duration_min int check (duration_min is null or (duration_min > 0 and duration_min <= 1440));
