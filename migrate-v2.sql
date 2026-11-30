-- Additive v2 migration. Safe to run once on an existing database.
-- Never drops columns or rows.
ALTER TABLE workouts ADD COLUMN duration_min INTEGER;
ALTER TABLE workouts ADD COLUMN kind TEXT;
