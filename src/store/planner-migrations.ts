// Append a new SQL string for each schema version. Never edit an old one.
export const plannerMigrations: readonly string[] = [
  `CREATE TABLE spec_planner_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  repo_key TEXT NOT NULL,
  slug TEXT NOT NULL,
  initial_name TEXT NOT NULL,
  number INTEGER NOT NULL,
  tab_id TEXT,
  pane_id TEXT,
  parent_pane_id TEXT,
  ended INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX spec_planner_records_repo_slug_id ON spec_planner_records (repo_key, slug, id DESC);
CREATE INDEX spec_planner_records_repo_name_id ON spec_planner_records (repo_key, initial_name, id DESC);
CREATE TABLE spec_planner_approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id INTEGER NOT NULL REFERENCES spec_planner_records(id),
  approved_at TEXT NOT NULL
);
CREATE INDEX spec_planner_approvals_record_time_id ON spec_planner_approvals (record_id, approved_at, id);`,
  `CREATE TABLE layout_steps (
  number INTEGER PRIMARY KEY,
  ran_at TEXT NOT NULL
);
UPDATE spec_planner_records SET slug = lower(slug);`,
];
