// Append a new SQL string for each schema version. Never edit an old one.
export const migrations: readonly string[] = [
  `CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  issue_key TEXT NOT NULL,
  repo_key TEXT NOT NULL,
  state TEXT NOT NULL,
  branch TEXT,
  worktree_path TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX tasks_repo_issue ON tasks (repo_key, issue_key);`,
  `CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL REFERENCES tasks(id),
  at TEXT NOT NULL,
  type TEXT NOT NULL,
  data TEXT
);
CREATE INDEX events_task_id ON events (task_id, id);
CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;`,
  `CREATE TABLE default_base_branches (
  repo_key TEXT PRIMARY KEY,
  branch TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`,
  `ALTER TABLE tasks ADD COLUMN title TEXT;
ALTER TABLE tasks ADD COLUMN short_ref TEXT;
ALTER TABLE tasks ADD COLUMN base TEXT;
ALTER TABLE tasks ADD COLUMN attempt INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX tasks_active_repo_issue ON tasks (repo_key, issue_key)
  WHERE state NOT IN ('finished', 'cancelled');`,
  `CREATE TABLE locks (
  name TEXT PRIMARY KEY,
  pid INTEGER NOT NULL,
  acquired_at TEXT NOT NULL
);`,
  `CREATE TABLE run_markers (
  task_id INTEGER PRIMARY KEY REFERENCES tasks(id),
  state TEXT NOT NULL,
  pid INTEGER NOT NULL,
  child_pid INTEGER,
  started_at TEXT NOT NULL
);`,
  `CREATE TABLE plan_revisions (
  task_id INTEGER NOT NULL REFERENCES tasks(id),
  version INTEGER NOT NULL,
  source TEXT NOT NULL,
  feedback TEXT,
  answer TEXT NOT NULL,
  prompt TEXT NOT NULL,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (task_id, version)
);`,
  `CREATE TABLE sessions (
  task_id INTEGER NOT NULL REFERENCES tasks(id),
  role TEXT NOT NULL,
  session_id TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  effort TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX sessions_task_plan ON sessions (task_id, role) WHERE role = 'plan';`,
  `ALTER TABLE sessions ADD COLUMN plan_version INTEGER;
CREATE UNIQUE INDEX sessions_task_execute ON sessions (task_id, plan_version) WHERE role = 'execute';
CREATE TABLE execute_todos (
  task_id INTEGER NOT NULL,
  plan_version INTEGER NOT NULL,
  todo_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('in_progress', 'done')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (task_id, plan_version, todo_id),
  FOREIGN KEY (task_id, plan_version) REFERENCES plan_revisions (task_id, version)
);
CREATE TABLE execute_fix_turns (
  task_id INTEGER NOT NULL,
  plan_version INTEGER NOT NULL,
  verify_failure TEXT NOT NULL,
  verify_log_tail TEXT,
  queued_at TEXT NOT NULL,
  done_at TEXT,
  PRIMARY KEY (task_id, plan_version),
  FOREIGN KEY (task_id, plan_version) REFERENCES plan_revisions (task_id, version)
);`,
  `CREATE TABLE verify_runs (
  task_id INTEGER NOT NULL REFERENCES tasks(id),
  number INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('passed', 'failed', 'timed_out', 'dirty_before', 'dirty_after')),
  commands TEXT NOT NULL,
  failing_command INTEGER,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  PRIMARY KEY (task_id, number)
);`,
  `CREATE TABLE reviews (
  task_id INTEGER NOT NULL REFERENCES tasks(id),
  number INTEGER NOT NULL,
  revision TEXT NOT NULL,
  prompt TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  PRIMARY KEY (task_id, number)
);
CREATE TABLE review_findings (
  task_id INTEGER NOT NULL,
  number INTEGER NOT NULL,
  position INTEGER NOT NULL CHECK (position >= 1),
  file TEXT NOT NULL,
  line INTEGER,
  category TEXT,
  summary TEXT NOT NULL,
  failure_scenario TEXT NOT NULL,
  dismissed_at TEXT,
  dismiss_reason TEXT,
  PRIMARY KEY (task_id, number, position),
  FOREIGN KEY (task_id, number) REFERENCES reviews (task_id, number),
  CHECK ((dismissed_at IS NULL) = (dismiss_reason IS NULL))
);
ALTER TABLE sessions ADD COLUMN review_number INTEGER;
CREATE UNIQUE INDEX sessions_task_review ON sessions (task_id, review_number) WHERE role = 'review';`,
  `CREATE TABLE quota_events (
  repo_key TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event TEXT NOT NULL,
  received_at TEXT NOT NULL
);`,
  `ALTER TABLE tasks ADD COLUMN synced_base_tip TEXT;`,
  `ALTER TABLE tasks ADD COLUMN parent_task_id INTEGER;
UPDATE tasks SET parent_task_id = (
  SELECT MAX(parent.id) FROM tasks AS parent
  WHERE parent.repo_key = tasks.repo_key AND 'refs/heads/' || parent.branch = tasks.base
);`,
  `ALTER TABLE tasks ADD COLUMN accepted_revision TEXT;
UPDATE tasks SET accepted_revision = (
  SELECT json_extract(data, '$.revision') FROM events
  WHERE events.task_id = tasks.id AND events.type = 'accepted'
  ORDER BY events.id DESC LIMIT 1
);`,
  `ALTER TABLE tasks ADD COLUMN undo_before_head TEXT;
ALTER TABLE tasks ADD COLUMN undo_after_head TEXT;
ALTER TABLE tasks ADD COLUMN undo_synced_base_tip TEXT;`,
  `ALTER TABLE tasks ADD COLUMN tracker_marked INTEGER NOT NULL DEFAULT 0;
UPDATE tasks SET tracker_marked = EXISTS (
  SELECT 1 FROM events
  WHERE events.task_id = tasks.id AND events.type = 'tracker_update'
    AND json_extract(events.data, '$.action') = 'in_progress'
    AND json_extract(events.data, '$.result') = 'ok'
);`,
  `ALTER TABLE sessions ADD COLUMN provider_session_id TEXT;
ALTER TABLE sessions ADD COLUMN usage_total_input_tokens INTEGER;
ALTER TABLE sessions ADD COLUMN usage_total_output_tokens INTEGER;
ALTER TABLE sessions ADD COLUMN usage_total_cache_creation_input_tokens INTEGER;
ALTER TABLE sessions ADD COLUMN usage_total_cache_read_input_tokens INTEGER;`,
  `ALTER TABLE tasks ADD COLUMN published_revision TEXT;`,
  `ALTER TABLE tasks ADD COLUMN reopen_start_head TEXT;`,
  `ALTER TABLE tasks ADD COLUMN pr_number INTEGER;`,
  `ALTER TABLE tasks ADD COLUMN merge_origin TEXT;
UPDATE tasks
SET merge_origin = (
  SELECT CASE
    WHEN json_extract(events.data, '$.from') IN ('accepted', 'in_peer_review')
      THEN json_extract(events.data, '$.from')
    ELSE NULL
  END
  FROM events
  WHERE events.task_id = tasks.id
    AND events.type = 'transition'
    AND json_extract(events.data, '$.to') = 'merging'
  ORDER BY events.id DESC
  LIMIT 1
)
WHERE state = 'merging'
   OR (state IN ('failed', 'interrupted') AND (
     SELECT json_extract(events.data, '$.from')
     FROM events
     WHERE events.task_id = tasks.id
       AND events.type = 'transition'
       AND json_extract(events.data, '$.to') = tasks.state
     ORDER BY events.id DESC
     LIMIT 1
   ) = 'merging');`,
  `ALTER TABLE sessions ADD COLUMN trusted_extensions TEXT;`,
  `ALTER TABLE tasks ADD COLUMN undo_before_base TEXT;
ALTER TABLE tasks ADD COLUMN undo_before_parent_task_id INTEGER;
ALTER TABLE tasks ADD COLUMN undo_after_base TEXT;
ALTER TABLE tasks ADD COLUMN undo_after_parent_task_id INTEGER;`,
  `ALTER TABLE tasks ADD COLUMN card_marked INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE sessions ADD COLUMN reported_model TEXT;`,
  `ALTER TABLE reviews ADD COLUMN outcome TEXT NOT NULL DEFAULT 'completed'
  CHECK (outcome IN ('completed', 'failed'));
ALTER TABLE reviews ADD COLUMN error TEXT DEFAULT NULL
  CHECK ((outcome = 'completed' AND error IS NULL) OR (outcome = 'failed' AND error IS NOT NULL AND length(error) > 0));
INSERT INTO reviews (task_id, number, revision, prompt, started_at, ended_at, outcome, error)
SELECT sessions.task_id, sessions.review_number, '', '', sessions.created_at, sessions.created_at, 'failed',
  'the migration recorded a failed review for a session with no review row'
FROM sessions
JOIN tasks ON tasks.id = sessions.task_id
WHERE sessions.role = 'review'
  AND sessions.review_number IS NOT NULL
  AND tasks.state <> 'reviewing'
  AND NOT EXISTS (
    SELECT 1 FROM reviews
    WHERE reviews.task_id = sessions.task_id AND reviews.number = sessions.review_number
  )
  AND NOT (
    tasks.state IN ('quota_blocked', 'awaiting_quota_approval', 'interrupted')
    AND (
      SELECT json_extract(events.data, '$.from')
      FROM events
      WHERE events.task_id = tasks.id
        AND events.type = 'transition'
        AND json_extract(events.data, '$.to') = tasks.state
      ORDER BY events.id DESC
      LIMIT 1
    ) IS 'reviewing'
  );`,
  `ALTER TABLE tasks ADD COLUMN pr_url TEXT;
UPDATE tasks
SET pr_url = (
  SELECT json_extract(events.data, '$.url')
  FROM events
  WHERE events.task_id = tasks.id
    AND events.type = 'pr_opened'
  ORDER BY events.id DESC
  LIMIT 1
)
WHERE pr_number IS NOT NULL;`,
  `UPDATE sessions SET provider = 'claude' WHERE provider = 'claude-code';
UPDATE quota_events SET provider = 'claude' WHERE provider = 'claude-code';`,
];
