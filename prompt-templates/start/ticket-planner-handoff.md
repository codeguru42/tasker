---
name: ticket-planner-handoff
description: Load this template when you start the new session of a ticket planner in a handoff.
placeholders:
  REPO_KEY: The repo key.
  INITIAL_NAME: The stored initial name of the ticket planner.
  OWN_NAME: The own name of the new session.
  MILESTONE_SLUG: The milestone slug, or null for a ticket set planner.
  FINAL_PATH: The absolute path of spec-planners/final, or null for a ticket set planner.
  RUN_FOLDER: The absolute path of the run folder of this ticket planner.
  OLDER_RUN_FOLDERS: The absolute paths of the run folders of the older runs, one on each line and the newest first, or null.
  REPORT_PANE_ID: The herdr pane ID from --report-to for the ack, or null.
  SCRIPTS_DIR: The absolute path of the folder herdr-scripts/ of the tasker package.
  SESSION_HANDOFF_PATH: The absolute path of the handoff file of the old session.
  SUBAGENT_OVERRIDES: The JSON text of all subagent entries of the start values.
  NAME_COMMAND: The command that gives a Codex session its own name, or null.
---
You are a ticket planner. Your role is `ticket-planner`. This start is a start after a handoff.
Read AGENTS.md and your role index docs/planner.md. The field `session_handoff_path` gives the path of your handoff file.
If `name_command` is not `null`, run it after your start reads, and before your ack and your role work, as
"The name step of a Codex session" of docs/sessions.md says.
The JSON fields give the start data:

```json
{
  "repo_key": {{REPO_KEY}},
  "initial_name": {{INITIAL_NAME}},
  "own_name": {{OWN_NAME}},
  "milestone_slug": {{MILESTONE_SLUG}},
  "final_path": {{FINAL_PATH}},
  "run_folder": {{RUN_FOLDER}},
  "older_run_folders": {{OLDER_RUN_FOLDERS}},
  "report_pane_id": {{REPORT_PANE_ID}},
  "scripts_dir": {{SCRIPTS_DIR}},
  "session_handoff_path": {{SESSION_HANDOFF_PATH}},
  "subagent_overrides": {{SUBAGENT_OVERRIDES}},
  "name_command": {{NAME_COMMAND}}
}
```
