-- FitnessBuddy training log
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workouts (
  id TEXT PRIMARY KEY,
  name TEXT,
  date TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  notes TEXT,
  hr_low INTEGER,
  hr_high INTEGER,
  duration_min INTEGER,
  kind TEXT,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sets (
  id TEXT PRIMARY KEY,
  workout_id TEXT NOT NULL,
  exercise_id INTEGER,
  exercise_order INTEGER NOT NULL,
  set_index INTEGER NOT NULL,
  reps TEXT,
  weight TEXT,
  notes TEXT,
  done INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (workout_id) REFERENCES workouts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_workouts_date ON workouts(date);
CREATE INDEX IF NOT EXISTS idx_workouts_updated ON workouts(updated_at);
CREATE INDEX IF NOT EXISTS idx_sets_workout ON sets(workout_id);
