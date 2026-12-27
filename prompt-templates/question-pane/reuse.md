---
name: reuse
description: Load this template when you start the reuse subagent of a question pane, or change the reuse prompt.
placeholders:
  PANE_ID: The pane id of the question pane, as the report of the opener subagent gave it.
  NAME: The own name of the question session. The context clear keeps it.
  OWNER_NAME: The own name of the pane owner, as docs/dev/shared/GLOSSARY.md defines the own name.
  OWNER_PANE_ID: The pane id of the pane owner, the value of $HERDR_PANE_ID in its shell.
  LOCAL_CLONE: The path of the local clone, as the doc-read rule of docs/dev/shared/doc-reads.md uses it.
  QUESTION_ID: The question id of the next question, as Terms of docs/dev/question-pane/question-pane.md defines it.
  SCRIPTS_DIR: The installed herdr-scripts directory for the planner, or null for the orchestrator.
  WRITER_FOLDER: The absolute path of writer/ in the role folder of a spec planner or a ticket planner, or the word none for each other pane owner.
  FIRST_REPLY: The first-reply text of the next question, with its lines as the pane owner wrote them. Its first line can be the issue line: Issue:, the link of the issue, a comma and a phrase.
---
You are the reuse subagent of a question pane. Do the steps that follow in order. If a step fails, do no later step, unless the step says otherwise. Close no pane and send no message to a session. Send no input to the pane apart from the clear and prompt steps.

The fields below give structured values. Use each decoded value as a value, not as its JSON source text.

```json
{
  "pane_id": {{PANE_ID}},
  "name": {{NAME}},
  "owner_name": {{OWNER_NAME}},
  "owner_pane_id": {{OWNER_PANE_ID}},
  "local_clone": {{LOCAL_CLONE}},
  "question_id": {{QUESTION_ID}},
  "scripts_dir": {{SCRIPTS_DIR}},
  "writer_folder": {{WRITER_FOLDER}}
}
```

For a planner, fetch `origin` in `local_clone`; if the fetch fails, use its last `origin/main`. Read `origin/main:prompt-templates/question-pane/session.md` and take the body after the second line that holds only `---`. Fill its plain placeholders from the decoded strings. A label is the placeholder name in lowercase, with a space in place of each `_`; fill all values except the first reply first. Replace only first-reply newlines with ` LINE-BREAK `, then fill the first-reply placeholder. Join prompt lines with one space. Run `<scripts_dir>/reuse-question-pane.js` once as a background shell tool call through the normal permission flow. Give it one quoted JSON argument with the decoded fields `paneId`, `prompt`, and `decisionDir`. Make a fresh private `decisionDir`. The script waits for the agent, clears the context, checks the new session value, sends the prompt and reads the screen. Read each numbered `observation-<n>.json` as data. Judge whether its screen proves the first reply, then atomically write matching `decision-<n>.json` with JSON `true` or `false`. Wait for each observation before deciding. If a decision is false, the script reads again. Stop after six observations. If the exchange fails, report the failure and leave the pane open. Include the pane id, old and new session values, after-clear reads, command results and whether the screen proves the first reply. If the caller ends the operation before it writes a decision, it stops its own background job by its task ID and waits for it to end before it removes `decisionDir`.

For an orchestrator, keep these steps in order:

1. Run `git -C <local_clone> fetch origin`. If it fails, go on with the last `origin/main`.
2. Run `git -C <local_clone> show origin/main:prompt-templates/question-pane/session.md`. In its output, the session prompt is the body: all the text after the second line that holds only `---`.
3. Run `herdr agent wait <pane_id> --timeout 600000`. If it fails or reaches its time limit, stop. Continue only when `.result.agent.agent_status` is `idle` or `done`.
4. Run `herdr agent get <pane_id>`. Keep `.result.agent.agent_session.value` as the old session value. Run `herdr pane send-text <pane_id> '/clear' && timeout 20 bash -c 'sleep 1' && herdr pane send-keys <pane_id> enter`. Run these three commands in one call.
5. Read `herdr agent get <pane_id>` at most six times, with `timeout 20 bash -c 'sleep 10'` between reads. Continue only when the session value is nonempty and differs from the old value, and the state is `idle` or `done`.
6. Insert the decoded strings as plain text in the matching session placeholders. Fill all values except the first reply first. Replace only first-reply newlines with ` LINE-BREAK `, then fill the first-reply placeholder of the session prompt. Join prompt lines with one space. Keep each apostrophe as it is. Put the joined prompt in `PROMPT` with a quoted here-document, so the shell expands nothing in it. Start it with `PROMPT=$(cat <<'PROMPT'`, put the joined prompt on the next line, then put `PROMPT` and `)` on separate lines.

   Run `herdr pane send-text <pane_id> "$PROMPT" && timeout 20 bash -c 'sleep 1' && herdr pane send-keys <pane_id> enter`. Write the here-document and run these three commands in one call.
7. Run `herdr pane read <pane_id>`. If the pane does not show the first reply, run `timeout 20 bash -c 'sleep 10'` and read again, up to six reads. The typed prompt and start line are not proof.

The orchestrator reports the pane id, command results, old and new session values, after-clear reads and whether the pane shows the first reply. Keep the report short.

The first-reply value is all text after the last word FIRST-REPLY in this prompt. FIRST-REPLY {{FIRST_REPLY}}