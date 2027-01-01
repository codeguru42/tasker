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
  `CREATE TABLE roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_type TEXT NOT NULL,
  repo_key TEXT NOT NULL,
  milestone_slug TEXT,
  initial_name TEXT,
  spec_planner_number INTEGER,
  ticket_planner_run INTEGER,
  ticket_planner_end_kind TEXT,
  ended INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX roles_spec_planner ON roles (repo_key, initial_name, spec_planner_number)
  WHERE role_type = 'spec-planner';
CREATE INDEX roles_repo_milestone ON roles (repo_key, milestone_slug);
CREATE TABLE role_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  tab_id TEXT,
  pane_id TEXT,
  report_pane_id TEXT,
  started_at TEXT
);
CREATE INDEX role_sessions_role_id ON role_sessions (role_id, id DESC);
INSERT INTO roles (role_type, repo_key, milestone_slug, initial_name, spec_planner_number, ended)
SELECT 'spec-planner', newest.repo_key, newest.slug, newest.initial_name, newest.number, newest.ended
FROM (SELECT min(id) AS first_id, max(id) AS newest_id FROM spec_planner_records
      GROUP BY repo_key, initial_name, number) starts
JOIN spec_planner_records newest ON newest.id = starts.newest_id
ORDER BY starts.first_id;
INSERT INTO role_sessions (id, role_id, tab_id, pane_id, report_pane_id)
SELECT s.id, r.id, s.tab_id, s.pane_id, s.parent_pane_id
FROM spec_planner_records s
JOIN roles r ON r.repo_key = s.repo_key AND r.initial_name = s.initial_name
  AND r.spec_planner_number = s.number
ORDER BY s.id;
CREATE TABLE moved_approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  approved_at TEXT NOT NULL
);
INSERT INTO moved_approvals (id, role_id, approved_at)
SELECT a.id, s.role_id, a.approved_at
FROM spec_planner_approvals a JOIN role_sessions s ON s.id = a.record_id ORDER BY a.id;
DROP TABLE spec_planner_approvals;
DROP TABLE spec_planner_records;
ALTER TABLE moved_approvals RENAME TO spec_planner_approvals;
CREATE INDEX spec_planner_approvals_role_time_id ON spec_planner_approvals (role_id, approved_at, id);`,
  "ALTER TABLE roles RENAME COLUMN ticket_planner_end_kind TO end_kind;",
  "ALTER TABLE roles ADD COLUMN ticket_planner_no_milestone INTEGER NOT NULL DEFAULT 0;",
  `ALTER TABLE role_sessions ADD COLUMN session_id TEXT;
ALTER TABLE role_sessions ADD COLUMN provider_session_id TEXT;
ALTER TABLE role_sessions ADD COLUMN provider TEXT;
ALTER TABLE role_sessions ADD COLUMN model TEXT;
ALTER TABLE role_sessions ADD COLUMN effort TEXT;
ALTER TABLE role_sessions ADD COLUMN subagents TEXT;
CREATE UNIQUE INDEX role_sessions_session_id ON role_sessions (session_id);
ALTER TABLE role_sessions ADD COLUMN config TEXT;`,
  "ALTER TABLE role_sessions ADD COLUMN orchestrator_own_name TEXT;",
];
