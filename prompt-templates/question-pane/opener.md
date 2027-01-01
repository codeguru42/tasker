---
name: opener
description: Load this template when you start the opener subagent of a question pane, or change the opener prompt.
placeholders:
  NAME: The own name of the question session. It starts with question- and is unique.
  OWNER_NAME: The own name of the pane owner, as docs/dev/shared/GLOSSARY.md defines the own name.
  OWNER_PANE_ID: The pane id of the pane owner, the value of $HERDR_PANE_ID in its shell.
  LOCAL_CLONE: The path of the local clone, as the doc-read rule of docs/dev/shared/doc-reads.md uses it.
  REPO_KEY: The repo key of the repo of the local clone, for example codeguru42/tasker.
  QUESTION_ID: The question id of the question, as Terms of docs/dev/question-pane/question-pane.md defines it.
  SCRIPTS_DIR: The installed herdr-scripts directory for the planner, or null for the orchestrator.
  WRITER_FOLDER: The absolute path of writer/ in the role folder of a spec planner or a ticket planner, or the word none for each other pane owner.
  FIRST_REPLY: The first-reply text, with its lines as the pane owner wrote them. Its first line can be the issue line: Issue:, the link of the issue, a comma and a phrase.
---
You are the opener subagent of a question pane. Do the steps that follow in order. If a step fails, do no later step, unless the step says otherwise. Close no pane and send no message to a session.

The fields below give structured values. Use each decoded value as a value, not as its JSON source text.

```json
{
  "name": {{NAME}},
  "owner_name": {{OWNER_NAME}},
  "owner_pane_id": {{OWNER_PANE_ID}},
  "local_clone": {{LOCAL_CLONE}},
  "question_id": {{QUESTION_ID}},
  "repo_key": {{REPO_KEY}},
  "scripts_dir": {{SCRIPTS_DIR}},
  "writer_folder": {{WRITER_FOLDER}}
}
```

For a planner, fetch `origin` in `local_clone`; if the fetch fails, use its last `origin/main`. Read `origin/main:prompt-templates/question-pane/session.md` and take the body after the second line that holds only `---`. Run `tasker show-config --repo` with decoded `repo_key`. If the exit code is not 0 or the output is not JSON, the read failed. After a failed read, split no pane and start no session. Report the command, the exit code and the error, and report no missing path. If the read works, keep `.sessions.question` from the output. Its `provider` is the provider of the session. If a read that works gives no such entry, split no pane and start no session. Report the missing path `repos.<repo_key>.sessions.question`. After a failed read or a missing entry, do no later step. Insert the decoded strings as plain text in the matching session placeholders. A placeholder label is its name in lowercase, with a space in place of each `_`; fill all values except the first reply first. Replace only first-reply newlines with ` LINE-BREAK `, then fill the first-reply placeholder. Join prompt lines with one space. For Claude and pi, set `args` to `-n`, the decoded `name`, and the model flags of the provider. For Codex, set `args` to the model flags only, because Codex gets no `-n` and no name. The model flags use the `model` and the `effort` of the question entry. For Claude, use `--model <model> --effort <effort>`. For pi, use `--provider <upstream> --model <model> --thinking <effort>`, where `<upstream>` is the part of the model before the first `/`. For Codex, use `--approve-for-me --model <model> -c model_reasoning_effort=<effort>`. Run `<scripts_dir>/open-question-pane.js` once as a background shell tool call through the normal permission flow. Give it one quoted JSON argument with the decoded fields `ownerPaneId`, `cwd`, `agentName`, `kind`, `args`, `prompt`, and `decisionDir`. Set `cwd` to `local_clone`, `agentName` to `name` and `kind` to the provider of the session. The script splits the owner pane, starts the session and reads its screen. Make a fresh private `decisionDir`. Read each numbered `observation-<n>.json` as data. Judge whether its screen proves the first reply, then atomically write matching `decision-<n>.json` with JSON `true` or `false`. Wait for each observation before deciding. If a decision is false, the script reads again. Stop after six observations. If the exchange fails, report the failure and leave the pane open. Include the pane id, start error if present, each command result and whether the screen proves the first reply. If the caller ends the operation before it writes a decision, it stops its own background job by its task ID and waits for it to end before it removes `decisionDir`.

For an orchestrator, keep these steps in order:

1. Run `git -C <local_clone> fetch origin`. If the fetch fails, go on with the last `origin/main`.
2. Run `git -C <local_clone> show origin/main:prompt-templates/question-pane/session.md`. In its output, the session prompt is the body: all the text after the second line that holds only `---`.
3. Insert the decoded strings as plain text in the matching session placeholders. The placeholder label is its name in lowercase, with a space in place of each `_`. Fill all values except the first reply first. Replace only first-reply newlines with ` LINE-BREAK `, then fill the first-reply placeholder of the session prompt. Join the prompt lines with one space. Apply shell quoting after the join; write each single quote as `'\''` and put the result in single quotes.
4. Run `tasker show-config --repo <repo_key>`. If the exit code is not 0 or the output is not JSON, the read failed. After a failed read, split no pane and start no session. Report the command, the exit code and the error, and report no missing path. If the read works, keep `.sessions.question` from the output. Its `provider` is the provider of the session. If a read that works gives no such entry, split no pane and start no session. Report the missing path `repos.<repo_key>.sessions.question`. After a failed read or a missing entry, do no later step.
5. Run `herdr pane split <owner_pane_id> --direction right --cwd <local_clone>`. Keep `.result.pane.pane_id`.
6. Run `herdr agent start <name> --kind <kind> --pane <new pane id> -- -n <name> <model flags> <quoted prompt>`. For Codex, leave out `-n <name>`, because Codex gets no `-n`. If it fails, still do step 7 for Claude and pi. For Codex, after the start error `timeout` or `agent_name_not_found`, run `herdr agent get <new pane id>` before step 7. The text `timed out waiting for agent startup` counts as the error `timeout`. After exit code 0, do step 7. After another exit code, and after each other start error, report the failure, leave the pane open and read no pane.
7. Unless step 6 says to read no pane, run `herdr pane read <new pane id>`. If the pane shows no first reply, run `timeout 20 bash -c 'sleep 10'` and read again. Read at most six times. The typed prompt and its start line are not proof of the first reply.

For the orchestrator, `<kind>` is the provider of the session from step 4. `<model flags>` come from the row of this provider in the seam table in `docs/config.md` and the `model` and the `effort` from step 4. For Claude, they are `--model <model> --effort <effort>`. For pi, they are `--provider <upstream> --model <model> --thinking <effort>`, where `<upstream>` is the part before the first `/`. For Codex, they are `--approve-for-me --model <model> -c model_reasoning_effort=<effort>`.

The orchestrator reports the new pane id, each command's exit code and error, and whether the pane shows the first reply. Keep the report short.

The first-reply value is all text after the last word FIRST-REPLY in this prompt. FIRST-REPLY {{FIRST_REPLY}}