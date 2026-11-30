# pi session measures

This page records the measures of a pi session in interactive mode in a herdr pane, with their limits. A help entry
shows an interface. It does not prove that a session can use it. [docs/dev/code/codex-sessions.md](codex-sessions.md)
records the session measures of Codex.

All the measures ran on 2026-11-15 with herdr 0.9.3 and pi 1.1.0. A task subagent made the tabs and started the test
sessions. The test sessions used the model `openrouter/deepseek/deepseek-v4.1-flash`. The sender is the test session
that closes itself. The recipient is the test session that gets its message. The replacement is a second test session
with the name of the sender.

## The start and the send

The reads before the trace gave these results:

- `herdr --version` printed `herdr 0.9.3`. `pi --version` printed `1.1.0`.
- `herdr agent start --help` listed `pi` as a value of `--kind`. Its usage line was
  `herdr agent start <NAME> --kind <KIND> --pane <ID> [OPTIONS] [-- [AGENT_ARG]...]`. It said that `--pane` takes an
  existing pane at an interactive shell prompt. It gave `--timeout` a default of 30000 and a maximum of 300000
  milliseconds.
- `herdr agent prompt --help` gave `herdr agent prompt <TARGET> <TEXT> [OPTIONS]` with the options `--wait`,
  `--until <STATUS>` and `--timeout <MS>`. It did not name the kind of target, a herdr agent name or a pane id. It said
  that an agent that is already blocked rejects the prompt with `agent_blocked`. It said that `--wait` does not track
  turns.

The help lists no flag that returns without a wait, because `--wait` is an opt-in flag. The send command used no flag.
No one tested how `herdr agent prompt` acts on a busy target.

The start command of a test session was:

```sh
herdr agent start <name> --kind pi --pane <pane id> --timeout 120000 -- --no-approve --no-mcp --tools bash --provider openrouter --model openrouter/deepseek/deepseek-v4.1-flash --session-dir <scratch>/sessions --session-id <native id> '<prompt>'
```

`<scratch>` is a new folder inside the folder of the task subagent. Each test session ran in a new tab with one pane,
that `herdr tab create` made with the flags `--workspace`, `--cwd`, `--label` and `--no-focus`. The send command was
`herdr agent prompt <pane id> "<text>"`. A test session ran it in its own shell, with no other flag. The target was a
pane id.

The test sessions had these ids:

| Session     | Herdr agent name | Native id             | Pane    | Tab     | Workspace | `agent_session` value of `herdr agent list`                                                                       |
| ----------- | ---------------- | --------------------- | ------- | ------- | --------- | ----------------------------------------------------------------------------------------------------------------- |
| Recipient   | `measure-b-pi`   | `b-80b739e214449b56`  | `wR:pF` | `wR:t8` | `wR`      | A path, `<scratch>/sessions/2026-11-15T18-23-14-242Z_b-80b739e214449b56.jsonl`. It is not equal to the native id. |
| Sender      | `measure-a-pi`   | `a-80b739e214449b56`  | `wR:pG` | `wR:t9` | `wR`      | A path, `<scratch>/sessions/2026-11-15T18-23-58-406Z_a-80b739e214449b56.jsonl`. It is not equal to the native id. |
| Replacement | `measure-a-pi`   | `a2-80b739e214449b56` | None    | None    | None      | The replacement did not start.                                                                                    |

The start and the send gave these results:

- The start of the recipient returned `agent_started`, with `interactive_ready` true and the agent status `done`. pi
  took the flags and the prompt as its last argument. It showed no prompt of trust and no question before a tool call.
- The start of the sender failed after 120 seconds with
  `{"code":"timeout","message":"timed out waiting for agent startup"}`. pi ran during the wait. Its record was made at
  18:23:58Z, and its first tool call ran at 18:24:01Z. No one measured the cause of the timeout.
- The send of the DELEGATION message went to the pane of the recipient, with the agent status `done`. It exited with 0
  and gave the result type `agent_prompted`. The record of the recipient holds the message as a user line at
  18:24:03.032Z. The recipient then started a turn.
- The send of the RECEIPT message to the pane `wR:pG` of the sender failed two times. The first failure was at
  18:24:04.863Z and the second at 18:24:07.452Z. Each exited with 1 and gave
  `{"error":{"code":"agent_not_ready","message":"agent wR:pG is not an active named agent"},"id":"cli:agent:prompt"}`.
- Between the two failures, `herdr agent list` gave the row
  `{"name":"measure-a-pi","pane_id":"wR:pG","tab_id":"wR:t9","agent_status":"working"}`. So herdr listed the sender by
  name and refused a send to its pane id.
- The start command of the sender still waited at that time. It returned its timeout error at 18:25:58Z. No one measured
  whether this wait caused the refusal.

## Own-session closure

The table gives one row for each measure. The sender never ran its close command, because the RECEIPT message did not
reach it.

| Measure                              | Result                                         | Exact call or surface                                                                                                                                                                                  | Observed output                                                                                                                                                                                                                                                                                                                                                                                                                   | Version and date                  | Limit                                                                                                                                                                                                                                                          |
| ------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The own-session closure              | Tab: `not measured`<br>Process: `not measured` | The last tool call of the sender, `herdr tab close wR:t9`, did not run. Then `herdr tab get wR:t9`, `herdr pane get wR:pG`, `herdr agent get wR:pG` and `ps -o pid=,comm= -p 532508` ran at 18:31:15Z. | The sender never reached step 5 of its prompt. All four reads showed a living session: `herdr tab get` gave exit 0 and status `working`, `herdr pane get` and `herdr agent get` gave exit 0, and `ps` gave `532508 pi`. Then the task subagent closed the tab in the cleanup. After that, `herdr tab get wR:t9` gave `tab_not_found` and exit 1, and `ps` gave no output and exit 1. This is no closure of the session by itself. | pi 1.1.0, herdr 0.9.3, 2026-11-15 | The step did not happen within 5 minutes after its trigger, so the task subagent stopped the run. The close was not tested. The pid `532508` has the `comm` value `pi`, so it counts as the process of the session. A tab with more than one pane did not run. |
| The binding of a session to its pane | `measured match`                               | The environment of the sender, `herdr pane current --current` and the row of `herdr agent list` with the name `measure-a-pi`, in step 1 of its prompt.                                                 | The environment gave `wR:pG`, `wR:t9` and `wR`. `herdr pane current --current` gave the pane `wR:pG` and the tab `wR:t9`. The row of `herdr agent list` gave `pane_id` `wR:pG`, `tab_id` `wR:t9` and the `agent_session` path of the sender.                                                                                                                                                                                      | pi 1.1.0, herdr 0.9.3, 2026-11-15 | This covers only a session that herdr started in a new pane. The `agent_session` value is a path, not the native id. The start command of the sender had returned a timeout error.                                                                             |
| The survival of a final report       | `not measured`                                 | `grep -F 'FINAL 80B739E214449B56'` on the one record of the sender, `sessions/2026-11-15T18-23-58-406Z_a-80b739e214449b56.jsonl`.                                                                      | The search found no line, with exit code 1. The sender never wrote the final report, because it still waited for the RECEIPT message.                                                                                                                                                                                                                                                                                             | pi 1.1.0, herdr 0.9.3, 2026-11-15 | The sender did not close, so the search did not test a report after a closure. The survival of the record of a closed pi session is not known.                                                                                                                 |
| The observer read                    | `not measured`                                 | The observer command of the recipient, step 4 of its prompt, with the pane `wR:pG`, the tab `wR:t9` and the pid `532508`.                                                                              | The 10 reads of `herdr pane get wR:pG` gave exit 0, from 18:24:12Z to 18:25:52Z. `herdr tab get wR:t9` gave exit 0 and `ps` gave `532508 pi`. No read gave `pane_not_found`.                                                                                                                                                                                                                                                      | pi 1.1.0, herdr 0.9.3, 2026-11-15 | The sender did not close, so no read saw a closure. The reads show only that the observer command works on a living session.                                                                                                                                   |
| The receipt                          | `measured match`                               | `herdr agent prompt wR:pF "DELEGATION 80b739e214449b56 from measure-a-pi id a-80b739e214449b56 pane wR:pG tab wR:t9 pid 532508"` from the sender. Then the RECEIPT message of the recipient.           | The send result was `agent_prompted` with exit 0. The record of the recipient holds the received message as a user line at 18:24:03.032Z. The reply `herdr agent prompt wR:pG "RECEIPT 80b739e214449b56"` failed two times with `agent_not_ready` and exit 1, at 18:24:04.863Z and 18:24:07.452Z.                                                                                                                                 | pi 1.1.0, herdr 0.9.3, 2026-11-15 | The match covers only the DELEGATION message. The reply did not reach the sender, so the round trip did not match. The sender still worked at the time of each failure. No one measured how pi acts on input during a turn.                                    |
| The replacement check                | `not measured`                                 | None.                                                                                                                                                                                                  | The replacement did not start, because the sender did not close.                                                                                                                                                                                                                                                                                                                                                                  | pi 1.1.0, herdr 0.9.3, 2026-11-15 | No test session with the name `measure-a-pi` started after a closure. The name rule of `herdr agent start` and the target of a PING message are not known.                                                                                                     |

## The start flags and the own name

The user approved these runs. A task subagent ran them in two rounds, all on 2026-11-15 with pi 1.1.0 and herdr 0.9.3.
The model was `openrouter/deepseek/deepseek-v4.1-flash`. The test sessions ran in a herdr pane with the flags
`--tools bash --no-mcp`. The two rounds cost about $0.001 on openrouter. Each fact below has its command, its output and
its limit. `<S>` is the session folder of the test run.

### K1: the start of a pi session

- Command: `herdr agent start m1-a --kind pi --pane wR:pK --timeout 120000 -- <pi flags>`.
- Output: `agent_started`, with `interactive_ready` true, the status `done` and exit 0.
- Limit: this covers one start in a new pane.

### K2: the model flags, the first prompt and the effort

- Model flags and first prompt, command: `--provider openrouter --model openrouter/deepseek/deepseek-v4.1-flash`. The
  prompt was the last argument. The upstream is the part of the model before the first `/`. Output: pi started with that
  model and read the prompt. Limit: one model of one upstream.
- Effort `xhigh`, command: `--thinking xhigh`. Output: pi accepted the flag at the start and at the first model call.
  Line 4 of the session file held `"thinkingLevel":"max"`. The footer showed `deepseek/deepseek-v4.1-flash • max`. The
  environment held `PI_REASONING_LEVEL=max`. So pi used the level max for this model. Limit: no one measured the cause.
- Effort `max`, command: `--thinking max`. Output: pi accepted the flag at the start and at the first model call. Line 4
  held `"thinkingLevel":"max"`, and the footer showed `• max`. Limit: one model.
- No effort flag, command: a start with no `--thinking`. Output: line 4 held `"thinkingLevel":"high"`, and the footer
  showed `• high`. So the default level of this model is high. Limit: one model.

### K3a: the name at the start

- Command: `-n m1-a` in the pi flags of the start.
- Output: line 2 of the session file was
  `{"type":"session_info","id":"8f8f9bd0","parentId":null,"timestamp":"2026-11-15T20:11:38.046Z","name":"m1-a"}`. The
  header on line 1 was at 20:11:38.045Z, and the model change was at 38.129Z. So the name exists 1 ms after the header
  and before the first prompt. The terminal title was `π - m1-a - m1`.
- Limit: this covers pi 1.1.0 only.

### K3b: the own read

- Command: the test session ran `env | grep -i '^PI_'` and then `head -c 2000 "$PI_SESSION_FILE"`.
- Output: pi sets `PI_SESSION_FILE` to the path of the session file. The line with `"type":"session_info"` holds
  `"name"`. The environment also holds `PI_SESSION_ID`, `PI_MODEL`, `PI_PROVIDER` and `PI_REASONING_LEVEL`. No variable
  holds the name. The session found no pi command and no pi tool for the name.
- Limit: this is one way to read the name. The model of the test session chose it. A later pi version can change the
  file form.

### K3c: the read by another session

- Command: `herdr agent list`, then `grep -m1 session_info <path>` on the `agent_session` path of the row.
- Output: the row of the new session held `"name":"m1-a"`, `"pane_id":"wR:pK"` and `"tab_id":"wR:tA"`. It also held
  `"agent_session":{"kind":"path","value":"<S>/sessions/2026-11-15T20-11-38-045Z_a-8b240a159c34b5fe.jsonl"}`. The `grep`
  gave the line with the native name `m1-a`.
- Limit: the row field `name` is the herdr agent name, not the pi name. In this run both had the same text. Only 6 of 27
  rows had a `name` field. A match of the herdr agent name alone is not proof of the session.

### K3d: two sessions with one name

- Herdr part, command: a second
  `herdr agent start m1-a --kind pi --pane wR:pN ... -n m1-a ... --session-id b-8b240a159c34b5fe` while the first
  session ran. Output: it failed at once with exit 1 and
  `{"error":{"code":"agent_name_taken","message":"agent name m1-a is already used; candidates: ..."}}`. pi did not
  start, and no session file was made.
- pi part, command: `herdr agent start m2-a ... -n m2-name --session-id c-1957ad06d958233a` on `wR:pP`. While it ran,
  `herdr agent start m2-b ... -n m2-name --session-id d-1957ad06d958233a` on `wR:pQ`. Output: both gave `agent_started`
  and exit 0. Line 2 of each session file held `"name":"m2-name"`. `herdr agent list` gave `m2-a` on `wR:pP` and `m2-b`
  on `wR:pQ`, each with its own `agent_session` path. So two pi sessions can hold the same native name at the same time.
- Limit: the two sessions had different session ids and different herdr agent names. A start with the same session id
  did not run.

### K4: a tool for messages

- Command: a question to a bash-only session (`--tools bash --no-mcp`).
- Output: the session said that its only tool is `bash`. It has no tool that sends a message or lists the sessions.
- Limit: this covers only a bash-only session. The default tool set of pi did not run.

## Not measured and unresolved

- The tab part of the own-session closure is `not measured`. The sender did not run `herdr tab close`.
- The process part of the own-session closure is `not measured`. The pid `532508` was alive at 18:31:15Z, and it ended
  with the tab at the cleanup.
- The survival of a final report is `not measured`. The sender never wrote `FINAL 80B739E214449B56`.
- The observer read is `not measured`. No read of the observer command saw a closed pane.
- The replacement check is `not measured`. The replacement did not start.
- The reply RECEIPT of the recipient did not reach the sender. Two sends by pane id failed with `agent_not_ready` while
  herdr listed the sender by name as `working`.
- The cause of the timeout of `herdr agent start` for the sender is not known, although pi ran. The cause of the refusal
  `agent_not_ready` is not known.
- A send by herdr agent name did not run. The help of `herdr agent prompt` does not say that the target can be a name.
- A send to a session that waits at a prompt of pi did not run. A tab with two panes did not run. pi showed no prompt of
  trust and no question before a tool call in this run.
- The model of the trace was one model of one upstream. The files that pi wrote in its agent folder were not read.
- The efforts `--thinking low`, `--thinking medium` and `--thinking high` did not run.
- The cause of the level max after `--thinking xhigh` is not known.
- A start with the same session id as a running session did not run.
- The default tool set of pi is not known. The measured sessions had only `bash`.
- What pi wrote in `~/.pi/agent` in the later runs was not read.
