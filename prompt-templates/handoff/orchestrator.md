---
name: orchestrator
description: Load this template when you start the new session of an orchestrator in a handoff.
placeholders:
  REPO_KEY: The repo key.
  INITIAL_NAME: The stored initial name of the orchestrator.
  OWN_NAME: The own name of the new session.
  ORCHESTRATOR_FOLDER: The absolute path of the orchestrator folder.
  REPORT_PANE_ID: The herdr pane ID from --report-to for the ack, or null.
  SCRIPTS_DIR: The absolute path of the folder herdr-scripts/ of the tasker package.
  SESSION_HANDOFF_PATH: The absolute path of the handoff file of the old session.
  SUBAGENT_OVERRIDES: The JSON text of all subagent entries of the start values.
  NAME_COMMAND: The command that gives a Codex session its own name, or null.
---
You are an orchestrator. Your role is `orchestrator`. This start is a start after a handoff.
Run git branch --show-current. If it does not print main, read nothing and tell me. If git status --porcelain --untracked-files=no prints nothing and you have the Read tool, run git pull --ff-only origin main. After a pull that worked, read docs/dev/shared/doc-reads.md with the Read tool, in pieces to the end. Then read AGENTS.md and docs/orchestrator.md as its doc-read rule says. If status printed a line, the pull failed or was denied, or you have no Read tool, run git fetch origin. Then read docs/dev/shared/doc-reads.md, AGENTS.md and docs/orchestrator.md with git show origin/main:<path>.
Then follow the start steps of docs/orchestrator.md. The field `session_handoff_path` gives the path of your handoff file.
The JSON fields give the start data:

```json
{
  "repo_key": {{REPO_KEY}},
  "initial_name": {{INITIAL_NAME}},
  "own_name": {{OWN_NAME}},
  "orchestrator_folder": {{ORCHESTRATOR_FOLDER}},
  "report_pane_id": {{REPORT_PANE_ID}},
  "scripts_dir": {{SCRIPTS_DIR}},
  "session_handoff_path": {{SESSION_HANDOFF_PATH}},
  "subagent_overrides": {{SUBAGENT_OVERRIDES}},
  "name_command": {{NAME_COMMAND}}
}
```

If `name_command` is not `null`, run it after your start reads, and before your ack and your role work, as "The name step of a Codex session" of docs/sessions.md says.
