---
name: orchestrator-set
description: Load this template when tasker orchestrator start fills the first prompt of a set scope, or you change that first prompt.
placeholders:
  SLUG: The slug of the scope, as docs/dev/shared/GLOSSARY.md defines it.
  ISSUE_KEYS: The list text of the issue keys of --issues, for example "A, B and C" for three keys.
  ORCHESTRATOR_FOLDER: The absolute path of the orchestrator folder, with no separator at its end.
  SCRIPTS_DIR: The absolute path of the folder herdr-scripts/ of the tasker package.
  REPORT_PANE_ID: The herdr pane ID from --report-to for the ack, or null.
  SUBAGENT_OVERRIDES: The JSON text of the values from --subagents, or null.
  NAME_COMMAND: The command that gives a Codex session its own name, or null.
---
You are orchestrator-{{SLUG}}. Your scope is the issues {{ISSUE_KEYS}}. Run git branch --show-current. If it does not print main, read nothing and tell me. If git status --porcelain --untracked-files=no prints nothing and you have the Read tool, run git pull --ff-only origin main. After a pull that worked, read docs/dev/shared/doc-reads.md with the Read tool, in pieces to the end. Then read AGENTS.md and docs/orchestrator.md as its doc-read rule says. If status printed a line, the pull failed or was denied, or you have no Read tool, run git fetch origin. Then read docs/dev/shared/doc-reads.md, AGENTS.md and docs/orchestrator.md with git show origin/main:<path>. Read each start doc in full before any other work. Then start.

The JSON fields give the start data. `orchestrator_folder` is the absolute path of your orchestrator folder, as "The orchestrator folder" of docs/dev/shared/limits.md says. `scripts_dir` is the folder of the herdr scripts. If `name_command` is not null, run it after your start reads, and before your ack and your role work, as "The name step of a Codex session" of docs/sessions.md says. `report_pane_id` is the herdr pane for your ack, or null. Do "The ack of the start" of docs/orchestrator.md at the time that section gives. `subagent_overrides` gives the values of --subagents of this start as JSON text, or null. At each subagent start, these values win over the configuration output for `sessions`, as "The overrides of a start" of docs/sessions.md says.

```json
{
  "orchestrator_folder": {{ORCHESTRATOR_FOLDER}},
  "scripts_dir": {{SCRIPTS_DIR}},
  "report_pane_id": {{REPORT_PANE_ID}},
  "subagent_overrides": {{SUBAGENT_OVERRIDES}},
  "name_command": {{NAME_COMMAND}}
}
```