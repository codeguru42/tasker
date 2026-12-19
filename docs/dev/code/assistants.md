---
name: assistants
description: Load this document when you change an assistant provider, its limits or its session behavior.
---

# Assistants

An assistant is a coding-agent program. Tasker starts it in the worktree of a task to plan, to execute and to review.
The assistant interface lets tasker run each assistant program in the same way. A command never imports the module of
one assistant.

Standalone herdr scripts and the functions they call run within the same provider limits as the caller. Existing
measures of direct herdr commands and shell wrappers still describe those forms. No measure covers the new script paths
for the deny rule, sandbox or auto-mode classifier.

tasker stores a value that an assistant gives for a session in one form for each provider. The code that stores and
passes the value has no case for one provider. Each provider turns the report of its program into that form, and a
provider with no such value leaves it NULL. An example is the `usage` event, which holds the four counters of
`TokenUsage` for one run or `"unavailable"`, for each provider. Another example is the column `reported_model`, which
holds the first model that a provider reported for a session. A name of a column names no provider.

## Refuse, never drop

A provider that cannot enforce a limit that tasker asks for (`access`, `deniedCommands`, `deniedEditPaths` or `sandbox`)
must refuse the run before it starts the program. A run with less confinement than tasker asked for can write or read
outside the limits that the user relies on. The doc comment of the interface holds the rule for the code.

There is one exception. For `codex`, the provider writes no rule for `deniedCommands`, and it does not refuse a run
because the list is not empty. The sandbox is the only limit, and it blocks only some commands of the list.
[The codex provider](#the-codex-provider) says which commands stay open.

## The session id

The caller must make the session id and must record it before the run. As a result, a crash, a timeout or a quota stop
still leaves an id to continue. No provider has to report an id. A provider can still report the id that its program
makes. A continued `codex` run needs that id.

## The outcome of an interrupted run

When tasker passes SIGINT or SIGTERM to a run, the provider gives the outcome `interrupted` with that signal. A quota
outcome wins over it, because a quota outcome rests on a parsed event. The interrupted outcome wins over a failure and
over a timeout.

## The prompt

A provider must send the prompt on stdin, never in argv. A prompt can be longer than the argv limit of the system.

## New and continued sessions

A new session uses the provider, the model and the effort of the configuration. A continued session must use the
provider, the model and the effort that it recorded when it started, also after the configuration changed. A continued
session also trusts the extensions that it recorded at its start, and the extensions of the current configuration. The
session and its context belong to that assistant and that model. A change of the provider, the model or the effort
applies to new sessions only. Other values of the configuration, for example `assistant.correctiveTurns`, apply to each
run.

A continued `pi` session is the one exception for the model. It runs on the model that `pi` reported, if the session
stored one. Else it runs on the model that it recorded at its start. A router such as `openrouter/openrouter/auto` can
answer with another model on each request. A change of the configuration must not switch a session that is under way.

For now, tasker assumes that the user configures a model and not a router such as `openrouter/auto`. The turns of one
`tasker task execute` keep the model that the session recorded from the configuration when the execute started. A turn
does not read a reported model, and the model check does not run again between turns.

## The limits of a run

Each run gets typed limits in `RunInput`. The limits name no assistant, so a new provider has no syntax of Claude Code
to parse.

| Field             | Type                                 | Meaning                                                                                                                   |
| ----------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `access`          | `"read-only"` or `"workspace-write"` | Whether the edit tools can change files of the worktree                                                                   |
| `deniedCommands`  | `readonly string[]`                  | Each entry is the leading words of a shell command that the assistant must not run, for example `git push`                |
| `deniedEditPaths` | `readonly string[]`                  | Each entry is an absolute path that the edit tools must not change. An entry that ends in `/**` covers each path under it |

Each role gets these limits. [The assistant surface](version-control.md#assistant-surface) gives the entries of the
surface.

| Role    | `access`          | `deniedCommands`                        | `deniedEditPaths`                                     |
| ------- | ----------------- | --------------------------------------- | ----------------------------------------------------- |
| plan    | `read-only`       | the entries of the surface, and `herdr` | `[]`                                                  |
| review  | `read-only`       | the entries of the surface, and `herdr` | `[]`                                                  |
| execute | `workspace-write` | the entries of the surface              | `<worktree>/.git`, `<worktree>/.git/**`, `<clone>/**` |

`<clone>` is `sandbox.sharedFolder`.

Review also carries the captured base and tip revisions to its provider. Git reads use these IDs to select the commits
and committed file contents for review. Plan runs have no review range. A refine run carries its captured range in
`readRange`, not in `reviewRange`. Only the pi provider uses `readRange`. The other providers ignore it, so their
network, tools and sandbox do not change.

## The limits of each role

A task runs the assistant in one of three roles: plan, execute or review. Plan and review use read-only access. Review
also has a captured revision range and provider-specific limits on its tools and network. Execute has write access.

The rows of the plan, execute and review sessions in [the table](../orchestrator/permissions.md#the-table) follow these
limits.

### The plan and review roles

The plan and review roles run in plan mode. Plan shell limits follow the execute sandbox write paths and read deny list.
Under `claude-code`, the plan shell also gets deny rules for `git push` and `herdr`. Under `codex`, these roles get no
command deny rule. Their deadline is the plan deadline of the configuration.

Review uses stricter provider limits than plan. Claude Code and Codex close shell networking for review. Claude Code
also denies writes to the worktree and shared Git folder. Pi gives review a scoped `review_git` tool and no shell. Under
pi, a refine run also gets `review_git` for its captured range. A `tasker task plan` run keeps the plain read tools.
Claude Code and Codex can still use their ordinary file tools to read worktree files.

Under `pi`, the `tasker task plan` run has no shell and no sandbox. The review and refine runs also have no shell or
sandbox. They get the scoped `review_git` tool for the captured range. The guard applies the read deny list to file
tools and checks the review tool against the trusted limits file (see [The pi provider](#the-pi-provider)). Pi's
ordinary `read`, `grep`, `find` and `ls` tools can read worktree files.

Plan mode blocks Claude Code `Edit` and `Write`, but it does not block a shell write. A host test on Claude Code 2.1.300
showed this. The plan sandbox limits shell writes to its allowed paths. Review also blocks shell writes to the worktree
and shared Git folder with explicit sandbox denies. Provider tests check both deny paths. A native Linux bwrap probe
showed that writes to both paths fail while a positive allowed-path write succeeds. The provider refuses these roles in
the same cases as the execute role (see [Sandbox](#sandbox)).

herdr is the terminal workspace manager that holds the sessions of the user. The reason for the deny rule of `herdr`: a
session that can send input to the pane of another session can approve the permission prompts of that session. These
`herdr` commands act on another pane or another session (herdr 0.9.3, measured on 2026-10-25):

- Input: `pane send-text`, `pane send-keys`, `pane run`, `agent send-keys` and `agent prompt`.
- Close or stop: `pane close`, `tab close`, `workspace close`, `worktree remove`, `session stop` and `session delete`.
  With no target of its own, `server stop` stops the server that holds all the sessions.
- Start or attach: `agent start`, `agent attach` and `session attach`.
- Other changes: `pane split`, `pane swap`, `pane move`, `pane resize`, `pane zoom`, `pane focus`, `pane rename`,
  `pane input`, `pane report-agent`, `pane report-agent-session`, `pane release-agent`, `pane report-metadata`,
  `agent rename`, `agent focus`, `tab create`, `tab rename`, `tab focus`, `workspace create`, `workspace rename`,
  `workspace focus`, `workspace report-metadata`, `worktree create` and `worktree open`.
- Reads: `pane read`, `pane wait-output`, `pane get`, `pane current`, `pane layout`, `pane process-info`,
  `pane neighbor`, `pane edges`, `pane list`, `agent read`, `agent wait`, `agent get`, `agent explain`, `agent list`,
  `tab get`, `tab list`, `workspace get`, `workspace list`, `worktree list` and `session list`.

The deny rule does not cover `sh -c 'herdr agent list'`, and it also does not cover other forms that start a new shell,
for example `bash -c 'herdr agent list'` and `printf 'herdr agent list' | sh` (`claude` 2.1.310). It covers
`cd /tmp && herdr agent list`, `env herdr agent list` and the absolute path of the `herdr` program. In the sandbox of
these roles, `herdr agent list` and `sh -c 'herdr agent list'` exit with 1 and print `Operation not permitted` (measured
on 2026-10-25).

### The execute role

The execute role runs under the `default` permission mode, with a `PermissionRequest` hook of tasker. The hook answers
each question that no allow rule or deny rule decides. It allows only a Write or an Edit under
`<worktree>/.claude/skills/`. It denies each other question, so a tool call that no allow rule covers is still denied.
The hook writes no file. The deny rules run before the hook.

These facts of `claude` 2.1.310 give the reason for the mode. Under `dontAsk`, `claude` denies each write under
`.claude/`, also with an allow rule, a sandbox write path or a `PreToolUse` hook, and a `PermissionRequest` hook does
not run. Under `default`, the hook can answer. The hook allows only the one folder `.claude/skills/`, because a write to
`.claude/settings.json` can change the permissions of a later session. The shell still cannot write under
`.claude/skills/`, because the sandbox blocks it.

The hook makes four checks on `tool_input.file_path`, in this order. It denies the question at the first check that
fails, and the deny message gives the reason:

1. The path is absolute.
2. No part of the path is `.` or `..`.
3. As text, the path starts with `<worktree>/.claude/skills/` and has a part after that prefix.
4. No part of the path, from `<worktree>/.claude` down, is a symbolic link. The hook reads each part with `lstat`. It
   stops at the first part that does not exist.

The Write tool of `claude` 2.1.310 resolves `..` as text before it writes, and the kernel follows a link first. A real
path would have to follow both rules, and the two can disagree. A check on the text, with no link and no `.` or `..`
part, needs no real path. As a result, the text of the path and the path that the kernel writes cannot disagree.

The deadline is the execute deadline of the configuration. One deadline covers every turn of a run. A start can replace
it with the time that is left (see "The rules for the caller").

The allow list holds these rules, in this order:

- `Read`, `Glob` and `Grep`, each limited to the worktree.
- `Edit` and `Write`, each limited to the worktree.
- The shell, which runs in the sandbox.
- `StructuredOutput`.
- `Skill`.
- `TodoWrite`.
- `NotebookEdit`, limited to the worktree.
- `Agent` and `Task`.
- `Read` of `<configuration folder>/skills/**` and of `<configuration folder>/plugins/**`.

`Read`, `Glob` and `Grep` need a path rule. A plain `Glob` or `Grep` lists and searches files outside the worktree. A
host test showed this. With a path rule, a call outside the worktree is denied. Without any `Glob` or `Grep` rule, the
tools are not available at all.

The deny list names only `Edit` for the `.git` entry of the worktree and for the shared git folder of the clone. The
`Edit` rules cover each tool that edits a file, also `Write`. `claude` 2.1.310 warns that a `Write` deny rule does not
match in the file permission checks. A deny wins over an allow. As a result, git data changes only through `git`
commands in the sandboxed shell.

The sandbox stops `herdr`. In the sandboxed shell, `herdr agent list`, `sh -c 'herdr agent list'` and the absolute path
of the `herdr` program each exit with 1 and print `Operation not permitted` (herdr 0.9.3, `claude` 2.1.310, measured on
2026-10-25). As a result, the execute role gets no deny rule for `herdr`.

The sandbox follows the rules in [Sandbox](#sandbox). Its write paths and its shared folder come from the version
control. Its read deny list holds these paths:

- The ssh key of every configured repo. The version control gives it.
- The `.ssh` folder of the user.
- The folder of the `gh` configuration.
- The git credentials file and the `.netrc` file.
- The folder `.config/acli` in the home folder of the user. It holds the Jira login of `acli`. Tasker runs `acli`
  outside the sandbox, so no session needs it.
- The credentials file of Claude Code.
- The credentials file of Codex.
- The files `auth.json`, `mcp-auth.json` and `models.json` in up to three agent folders of `pi`, as
  [The agent folder](#the-agent-folder) says.
- The folder of the publish tokens of every configured repo. The version control gives it.
- The configuration of tasker.

With the key of any repo, the shell can push to that repo, because the network stays open (see the limits of
[Sandbox](#sandbox)). This is the reason for the items of every configured repo in the list. Each path of the list is
absolute, because the shell runs in the worktree.

Each entry goes in only when the variables that name it are set. A path that does not exist still goes in the list. The
`claude` program reads its own credentials outside the sandbox, so the list denies only the shell.

### The environment of the shell

The filter of the phases drops the GitHub token and the ssh agent of the user (see [phases.md](phases.md)). As a result,
the shell of the assistant has no GitHub token and no ssh agent of the user. The shell also cannot read the paths of the
[read deny list](#the-execute-role).

### The limits of the roles

- The network stays open for plan and execute. Review shell networking is closed by its provider configuration.
- The assistant can read files that the lists do not name.
- Claude Code plan mode lets the assistant write its plan file under the configuration folder, outside the worktree.

### The rules for the caller

- The caller must move the task into a spawning state before the run starts.
- The caller must record the session before the run starts.
- For the execute role, the caller must build the prompt with the commit text that the run gives, and must replace the
  base ref placeholder in it.
- For the execute role, the caller gives each start the time that is left of one deadline that covers every turn. A time
  of 0 or less goes to the run unchanged, so the caller must stop before it starts a turn with no time left.
- For the execute role, the caller must not start a second turn after a refused first start, because the start of a
  later turn continues the session.

### The seccomp filter

A plain `bwrap` keeps the network namespace of the host. So no hide mount can cover an abstract socket or a socket at a
path that tasker does not know. The pi sandbox loads one seccomp filter instead. A seccomp filter is a small program
that the kernel runs at each system call. This filter blocks each new `AF_UNIX` socket and the three `io_uring` calls.
It allows each other call. `src/assistant/seccomp.ts` builds the filter. `unixSocketFilter(arch)` gives the bytes for
`x64` and `undefined` for each other architecture. `seccompArchRefusal(arch)` gives the reason text.

The program has 15 instructions of 8 bytes each. The numbers are little-endian.

| Row | Meaning                                                                    |
| --- | -------------------------------------------------------------------------- |
| 0   | Load the architecture of the call.                                         |
| 1   | If the architecture is x86-64, skip row 2.                                 |
| 2   | Kill the process for another architecture.                                 |
| 3   | Load the call number.                                                      |
| 4   | If the x32 bit `0x40000000` is set, go to row 5. Else skip row 5.          |
| 5   | Kill the process for an x32 call.                                          |
| 6   | If the call is `socket` (41), go to row 11.                                |
| 7   | If the call is `io_uring_setup` (425), go to row 10.                       |
| 8   | If the call is `io_uring_enter` (426), go to row 10.                       |
| 9   | If the call is `io_uring_register` (427), go to row 10. Else go to row 14. |
| 10  | Fail the call with `EPERM`.                                                |
| 11  | Load the low 32 bits of the first argument of `socket`, the domain.        |
| 12  | If the domain is `AF_UNIX` (1), go to row 13. Else go to row 14.           |
| 13  | Fail the call with `EPERM`.                                                |
| 14  | Allow the call.                                                            |

The filter leaves `socketpair` open, because a socket pair cannot reach another program. It blocks the `io_uring` calls,
because an `io_uring` operation can make a socket that the filter does not see.

The caller writes the filter bytes to a pipe at fd 3 of `bwrap` and closes the pipe right after the spawn. The argument
`--seccomp 3` tells `bwrap` to read the filter from fd 3. The bytes never come from a file, so no file can change the
filter.

tasker measured these facts on 2026-11-04 and again on 2026-11-15 on Debian with Linux 6.12 on x86-64 with `bubblewrap`
0.12.0.

- `bwrap --help` lists `--seccomp FD`.
- With no filter, a connect to a socket at a path and a connect to an abstract socket work.
- With the filter, each such connect fails with `EPERM`. This holds also in a child of a child.
- With the filter, `socket(AF_UNIX)` fails. `socketpair()`, `AF_INET`, `AF_INET6` and `AF_NETLINK` work.
- `io_uring_setup` fails with `EPERM` with the filter. Without the filter, it works.
- With the filter and `--unshare-pid --new-session --die-with-parent`, `git --version`, `sort`, a background job of
  `bash` and `getent hosts github.com` work.
- A `node` script that spawned `bwrap` with a fourth stdio pipe, wrote the program and ended the pipe, held the filter.
- A message of 7 bytes, an empty fd 3 and a closed fd 3 each make `bwrap` exit with 1.
- The call numbers and the offsets come from `asm/unistd_64.h`, `linux/audit.h` and `linux/seccomp.h`.

Nobody measured a real pi run with the filter, a socket that `io_uring` makes, a 32-bit or x32 program, or a host with
`nss-resolve`.

The limits of the filter:

- The filter runs only on Linux on x86-64. On another architecture, the precheck of pi refuses the run.
- The network stays open to the Bash tool of execute.
- A 32-bit program dies at its first system call.
- A program that needs a Unix socket fails in pi. Examples are `gpg-agent` for the signature of a commit,
  `git credential-cache`, the keyring and Docker.

## The claude-code provider

The provider runs Claude Code in print mode. It sends the prompt on stdin and reads one event from each line of stdout.
It makes no budget in money, because a money budget means nothing on a subscription.

### Arguments

`claude` refuses the streaming output format in print mode unless verbose output is on. The provider always turns it on.

Each tool rule goes as its own argument, so a rule with a space stays one rule. The host measure showed this. The two
tool lists take any number of values, so they come last. The prompt cannot follow them, and it goes to stdin. A review
adds `--setting-sources ""`, `--strict-mcp-config` and `--tools Read,Glob,Grep,Bash,Skill,StructuredOutput`. The empty
source list skips user, project and local settings. Tasker supplies review settings inline. Strict MCP configuration
gives review no MCP servers. The tool list omits editing, delegation and tools that can leave plan mode. A measured
Claude Code 2.1.332 plan-mode request succeeded with empty setting sources and strict MCP configuration. Provider tests
check review settings, structured answers and the exact tool list.

In a test by hand on the local machine, write `--allowedTools=Bash`, and send the prompt on stdin or close stdin with
`< /dev/null`. A plain `claude -p --allowedTools Bash "<prompt>"` reads the prompt as a tool name (`claude` 2.1.300).

The schema goes inline as JSON text. `claude` parses the argument as JSON, and a file path fails on its first character.

A continued session also gets the model. A host measure showed that a resume with a model runs the given model.

One prepared run serves every turn of a session. The first start of a new session creates the session with
`--session-id`. Each later start continues it with `--resume`. A continued session uses `--resume` from the first start.
The flag changes when `start` is called, not when the run ends.

### Tool rules

These facts of `claude` give the reasons for some rules of the allow list of [the execute role](#the-execute-role).

The program `claude` answers `--json-schema` through a tool named `StructuredOutput`. A real capture showed a denial of
this tool under `dontAsk` without a rule. A measure on `claude` 2.1.300 showed no denial. The rule stays, so that both
cases work. The hook denies such a call in the `default` mode in the same way, so the rule is still needed.

The model calls the subagent tool `Agent`, and the `init` event of `claude` 2.1.300 lists it as `Task`. A measure on
2.1.300 showed that neither is denied without a rule. The list names both, because a later `claude` can use either name.

A skill points the model at reference files in the skills folder and the plugins folder of the configuration folder of
`claude`. The configuration folder is `CLAUDE_CONFIG_DIR`, or `.claude` under `HOME`. A measure on `claude` 2.1.300
showed that `dontAsk` denies the read of a skill file without a rule. In the `default` mode, the hook denies the same
call, so the rules stay. With the two rules, the read of a skill file and of a plugin skill file passes, and the read of
`settings.json` stays denied. The two rules name exactly the patterns `<configuration folder>/skills/**` and
`<configuration folder>/plugins/**`. Never allow the whole configuration folder, because it holds the credentials and
the settings. When neither variable is set, the list has no skill rule.

### The environment

The child gets the environment that [phases.md](phases.md) describes. This doc does not repeat the filter rules.

`CLAUDE_CONFIG_DIR` passes the filter on purpose. It locates the configuration of the child: its credentials, its trust
of folders and its settings. Without it, the child falls back to `$HOME/.claude.json`, not the folder that the user set.

A stray Anthropic key is a risk. With such a key, `claude` bills the API and not the subscription, and it gives no
error. The filter drops these keys for this reason.

### The stream

Each event is one JSON object on one line. A kill or a deadline can leave a cut last line. The provider drops a line
that does not parse and keeps the events before it.

The `init` event names the requested model, and this is not always the model that ran. A measure under the plan
permission mode showed the difference. Only `init` keeps the `[1m]` suffix of a long-context model. Subagent messages
and `<synthetic>` messages do not name the model of the main thread, so the provider skips them.

The model usage of the `result` event adds up each model of the session, also of earlier runs.

`claude` splits one API message into several `assistant` events with the same message id and the same usage. The output
count of these events is an early snapshot. As a result, only the `result` event gives exact totals. The result of a
continued run covers only that run.

Permission denials can come with the error flag set. A denied tool does not always end the run in an error.

### Sandbox

A run with a sandbox keeps the shell of the assistant inside limits. Plan and execute shells can write to the worktree,
a temp folder and the caller's write paths. They cannot read the caller's deny paths. The provider passes these limits
to `claude` as inline settings. A review shell has no write paths. It has explicit `denyWrite` paths for the real
worktree and shared Git folder, and it keeps the caller's read denies.

Each setting has a reason:

- `claude` must refuse to start when it cannot build the sandbox. A run with less confinement is the case that "refuse,
  never drop" forbids.
- A command must never leave the sandbox. The setting that allows this is off. The schema of `claude` says that a
  command which asks to leave the sandbox is then ignored, and tasker relies on that text. No host test ran this case.
- Plan and execute use the write and deny paths of the caller, and the provider adds none. Review sets no write paths
  and adds its two write denies.

The provider refuses a sandbox before it starts the program in three cases:

- The platform is not Linux or macOS.
- The platform is Linux, and `bwrap` or `socat` is not on the `PATH` of the child.
- The shared git folder of the worktree has a name that ends in `.git`. The reason is in
  [version-control.md](version-control.md#sandbox-write-paths).

On Linux, `bwrap` comes from the `bubblewrap` package, and `socat` has its own package. The setting that makes `claude`
fail when the sandbox is not available is the second guard, behind the check of the provider.

Plan and execute shells can use only the folder `claude-<uid>` in the temp root, as a real path. `claude` keeps its own
sockets there. The provider never opens all Unix sockets, because they include the sockets of the ssh agent and the
keyring. When this folder is a shared temp folder, or holds one, the provider gives no socket rule. Then no command can
use a Unix socket. Review gets no optional socket grant. When the provider cannot resolve the folder, the run fails
before the start, and the reason holds the error code and no path. macOS uses this rule. Linux ignores it, because
`seccomp` cannot filter by path.

The sandbox can always write the folder `claude-<uid>` in the temp root (`/tmp/claude-<uid>`). So a test of the sandbox
on the local machine runs outside that folder (`claude` 2.1.300).

The sandbox leaves placeholder files in the worktree. `bwrap` makes an empty read-only file for each protected path that
does not exist, for example `.bashrc`, `.mcp.json` and some entries of `.claude/`. A killed `claude` does not clean
them, and a normal exit still leaves `.claude/.cc-writes` and `.claude`. Measures on `claude` 2.1.289 and 2.1.299 gave
the same lists.

After each sandboxed run that reached the start, the provider removes these placeholders. It removes a path only when
git does not track it and the path is an empty file with a read-only mode and one link, or an empty folder. The cleanup
follows no symlink, also not in a parent folder. When `.claude` is a symlink, the cleanup leaves it and each entry of
its target. A file with data and any other name stay. The outcome lists the removed paths, or the error. The cleanup
never changes the kind of the outcome. A refused run starts nothing, so it has no cleanup.

The limits of the sandbox:

- Plan and execute shells can connect to all domains, because their assistant and package hosts need network access.
  Review sets `allowedDomains` to an empty list for the shell. The Claude Code process stays outside the sandbox and can
  reach its model service. A native Linux bwrap probe showed that a shell network namespace can block a loopback Git
  push while an enabled control can push. Provider tests check the review sandbox settings.
- Only the shell of the assistant is in the sandbox. The `claude` program is not.
- A plan or execute shell command can write `objects/`, `refs/` and `logs/` of the clone, because `git commit` needs
  them. Review denies writes to its shared Git folder. See the known limit in
  [version-control.md](version-control.md#sandbox-write-paths).
- In the bare clone of a live sandboxed execute run, `claude` 2.1.310 shows no `config.lock`, but `claude` 2.1.284 to
  2.1.289 can hold one.
- After a kill of `claude` 2.1.310, the bare clone keeps no `config.lock`, `.mcp.json` or `.claude/` folder, but
  `claude` 2.1.299 left them there.
- A later `claude` can widen the write list in a way that the guard of the `.git` name does not catch. The guard follows
  `claude` 2.1.299.

### Quota

When a rate limit stops a run, the last event is a `result` with `terminal_reason: "api_error"` and
`api_error_status: 429`. `claude` exits with a code other than 0. The `subtype` and `stop_reason` of that result say
`"success"` and `"stop_sequence"`. These values are decoys, so the provider does not read them. The text of the last
turn gives the reset in local time with no date, so the provider does not read it either. The reset time comes from the
rejected rate-limit event.

A quota outcome wins over a failure, because the next step is a resume, not a fix.

[The outcome of an interrupted run](#the-outcome-of-an-interrupted-run) gives the order of a quota outcome, the
interrupted outcome, a failure and a timeout.

The provider says which events are quota events, because only the provider can read its own stream. During each run,
tasker records the last quota event of the repo. The record comes after the transcript write, so a failed record write
cannot drop a transcript line. [The `quota_events` table](data-root.md#quota_events-table) holds the record.

Paid usage (overage) is usage past the subscription quota, and it costs money. The caller must pass the overage stop
only under `overagePolicy: "decline"`. The caller must pass the reset time of the window that the user approved. An
event in that window does not stop the run. An overage stop ends the child at once. Its outcome wins over the timeout,
because it rests on the parsed event, not on whether the stop beat the exit of the child.

The approved window of the task is the reset time of the last approval of the task. The caller passes it to each run
under each policy. Each policy has one kind of pause and one compare with the approved window:

- Under `decline`, the pause is `quota_blocked` at the start of paid usage.
- Under `ask`, the pause is `awaiting_quota_approval` after a run whose use of the quota window reaches
  `quotaApprovalThreshold`. The caller asks the provider for the warning, then asks whether the approved window
  suppresses it. The caller does not read the events itself.

An event shows the start of paid usage when `isUsingOverage` is `true`, or when `status` is `rejected` and
`overageStatus` is `allowed` or `allowed_warning`. In the second case, the subscription is spent and paid usage is on. A
high `utilization` alone does not show it. The presence of `overageStatus` does not show it, and neither does
`overageStatus: "rejected"`, because an `allowed` event can carry `overageStatus` too. With paid usage off, the stop
comes through the quota stop.

An approval stores the `resetsAt` of the pause record. The approved window is then the window of the pause.

The events have these facts:

- Under `rateLimitType: "overage"`, the flat use and reset time describe the cap of paid usage, not the spend of the
  subscription. A capture showed `utilization: 0.99` there while `isUsingOverage` was `false`.
- Under `rateLimitType: "overage"`, the relevant window and the spent window can differ.
- Each policy compares its own window with the approved window. Under `decline`, it is the spent window. Under `ask`, it
  is the window of the warning.
- `unifiedWindows` is missing in older captures. A real `allowed` event has no flat use, so the entry of the window must
  win.
- The last warning window counts, not the highest. A run can pass into a new window, and the high use of the old window
  must not hide the new one.
- A warning with no reset time never matches an approval, so the pause comes again.
- A field can be missing or not a number. A bad event never throws.

### Limits

Tasker keeps the events itself, so the provider has no transcript path.

No real capture shows the start of paid usage. This rule of the start of paid usage is the best known form. The stream
can report paid usage only after the first paid request, so one paid request can pass before the stop.

### Doctor checks

The version check and the login check are required. Each of them runs once for all repos of the provider. On Linux, two
more required checks make sure that `bwrap` and `socat` are on `PATH`. Each missing program (`claude`, `bwrap` or
`socat`) gets the fix to install it, because only an install fixes that cause. A missing login gets the fix to log in,
and other causes, such as a failed run of the program, get no fix. The detail of the login check holds no value of the
output, because that output holds the email address of the user.

The model check of a continued session uses the model forms of the configuration. It holds no second rule.

## The codex provider

The provider lets a repo name `codex` in `assistant.provider`. It runs each role, and it gives the doctor checks of
Codex. It starts `codex exec`, or `codex exec resume` for a continued session. It reads the JSON events from stdout. The
prompt goes on stdin, and the last argument is `-`. A run with `access` of `"workspace-write"` (the execute role) gets
write keys and a hook. A run with `access` of `"read-only"` gets neither.

The hooks of the user run in each execute run. The argument `--dangerously-bypass-hook-trust` runs them, also under
`--ignore-user-config`. The provider adds no way around this.

### The arguments

`codexArgs()` in `src/assistant/codex/args.ts` builds the list. The same `-c` values go to a new session and to a
continued session.

- `--ignore-user-config` and `--ignore-rules` leave out the configuration and the rules of the user and of the worktree.
  They do not leave out the hooks of the user (see "Measures and limits"). A `.codex/config.toml` in the worktree loads
  without `--ignore-user-config`.
- `-c approval_policy="never"`: the run asks no question, because nobody answers.
- `-c web_search="disabled"` alone does not turn off web search, because the model can still search through an MCP tool.
  Together with `-c features.apps=false` it does.
- `-c default_permissions="tasker"` names a permission profile that the run defines with
  `-c permissions.tasker.filesystem={...}`. The table grants read of `"/"`. A smaller grant makes each command fail.
  `filesystemTable()` builds the table in a `Map`, so a path has one key. The key is `JSON.stringify(path)`, so a dot, a
  space or a quote stays in one key.
- Under `workspace-write`, the cwd, the temp folder and each path of `sandbox.allowWrite` are keys with the value
  `"write"`. The temp folder is `TMPDIR`, or `/tmp` when `TMPDIR` is not set. A `read-only` run has no write key and
  does not read `sandbox.allowWrite`.
- Each path of `sandbox.denyRead` is a key with the value `"deny"`. So are the folder `herdr` under `XDG_CONFIG_HOME`
  (or under `HOME/.config`), the real path of the file that `SSH_AUTH_SOCK` names, the real path of the folder that
  `XDG_RUNTIME_DIR` names and the real path of `/var/run/docker.sock`. `codexSocketDenyPaths()` in
  `src/assistant/codex/sockets.ts` gives the socket paths for every role, from the env before the child filter. It
  leaves out `SSH_AUTH_SOCK` when its real path cannot be read. It leaves out the runtime folder or Docker socket when
  its path is missing or passes through a non-directory. Another real-path error fails the run before spawn. A deny key
  under a write key holds.
- Two facts of the table hold for every key. A key must not be a symbolic link, because the run then fails at the start.
  So a link becomes its target, and a link that cannot resolve is left out. Both lists use real paths, with a link
  resolved in every part. An existing path under another deny key must not be a key, because the run then fails at the
  start. So the table leaves it out. A deny path wins over a write path. A write key that is on or under a deny path is
  dropped. A deny key under a write key stays. A path that does not exist stays.
- Under `workspace-write`, `-c hooks.PreToolUse=[...]` and `--dangerously-bypass-hook-trust` follow the network line.
  `codexHookArgs()` builds them. The matcher is `^apply_patch$`, the command is a TOML string, and the timeout is 10
  seconds. A continued session gets the same arguments.
- `-c permissions.tasker.network.enabled=true`: plan, refine and execute enable command networking. A review with a
  pinned range sets this value to `false`. The Codex argument test checks both values. A separate native Linux bwrap
  probe showed that closed networking blocks a loopback Git push and that the open-network control can push.
- Never use `-s`, `--sandbox` or `sandbox_mode`, because a profile does not compose with them. Never use `--ephemeral`,
  because an ephemeral session cannot be continued.

### The values of a session

Codex gives the thread id in the `thread.started` event. A continued run needs it. tasker stores the id in
`provider_session_id` of the `sessions` table. A continued run with no id gets a `failure` outcome before the spawn. A
failed write does not stop the run.

The `usage` of `turn.completed` is a total for the whole thread, not for the run. tasker stores the last total in the
`usage_total_` columns of the `sessions` table. The usage of a run is the total of the run minus the stored total, never
below 0. NULL counts as zero. A run with no `turn.completed` gives `"unavailable"` and leaves these columns as they are.
A failed write does not stop the run, and the next run then counts too much.

`input_tokens` includes the cached tokens, so `inputTokens` is `input_tokens` minus `cached_input_tokens`.
`output_tokens` includes the reasoning tokens.

The provider keeps `<sessionId>.schema.json` under `sessionDir`, with `jsonSchema` for `--output-schema`. Its path comes
from `src/store/layout.ts`.

### The outcome

The rules differ from `claude-code` in these points.

- There is no quota outcome. `overageStop` has no effect.
- A top-level `error` or `turn.failed` event gives a `failure` outcome with its message. An `item.completed` event with
  item type `error` is a warning, and the reader ignores it.
- `permissionDenials` is always `[]`. A command that the sandbox blocks is a normal `command_execution` item with the
  shell error in `aggregated_output`.

A `read-only` run sets no `sandboxCleanup`. A `workspace-write` run can leave the empty folders `.agents`, `.aws` and
`.codex` in the worktree. The sandbox makes them as mount points during the run, and it does not always remove them.
After each run that reached the spawn step, also after a kill or a failure, the provider removes them with
`removePlaceholders()`. `absentPlaceholders()` in `src/assistant/codex/placeholders.ts` names only the folders that did
not exist before the spawn. A folder with an entry, a file and a link stay. A failed removal gives an `error` in
`sandboxCleanup` and never changes the kind of the outcome.

A deny of the hook adds no event, so `permissionDenials` stays `[]`.

### What the sandbox blocks and what stays open

No `-c` key and no flag gives one run a `forbidden` rule. A rules file loads only from the Codex home of the user or
from a trusted worktree, and `--ignore-user-config` drops the trust. `--ignore-rules` drops each rule. So the task
subagent tested no form that passes a rule, because no rule exists. The sandbox is the only limit on `deniedCommands`,
and it does not block every entry.

Plan, refine and execute commands can connect to each Unix socket at a path that no deny key covers, because their
network is on. The profile denies the herdr folder, the file of `SSH_AUTH_SOCK`, the folder of `XDG_RUNTIME_DIR` and the
Docker socket in every role. The Docker socket gives root on the host to each member of the group `docker`. The folder
of `XDG_RUNTIME_DIR` holds the session bus. On a desktop host, it also holds other sockets of the user, for example of
the keyring. A tool that needs one of these denied sockets fails, for example `systemctl --user`. Review also disables
network access for its sandboxed commands.

For plan, refine and execute, these sockets stay open: an abstract socket, a socket at another path, and a herdr socket
at a custom path (`HERDR_SOCKET_PATH` outside the default folder). Examples of another path are a socket that
`DOCKER_HOST` names, a bus outside `XDG_RUNTIME_DIR` and an ssh agent that `SSH_AUTH_SOCK` does not name.
`/run/user/<uid>` for a run with no `XDG_RUNTIME_DIR` is another example. A later issue adds a seccomp filter that
blocks them.

The sandbox blocks each path of `denyRead`. In a `read-only` run it blocks each write. In an execute run it blocks each
write outside the write keys. A `TMPDIR` under `XDG_RUNTIME_DIR` gets no write key, because a deny path wins.

`git push` over https or ssh with a key file stays open to plan, refine and execute shell commands, because their
network is open. Review sets `permissions.tasker.network.enabled=false`, so its commands cannot push to a network
remote. The review profile also has no filesystem write access. A Codex review has layers 2 and 3 of the push guard, and
no layer 1. See [Push guard](version-control.md#push-guard).

### The limits of the execute role

The execute role writes the worktree, the temp folder and each path of `sandbox.allowWrite`. The sandbox protects
`<worktree>/.git`, `.codex`, `.agents` and `.aws` by itself. A repo that tracks a file under `.codex/` or `.agents/`
cannot edit it in an execute run.

The sandbox cannot tell `apply_patch` from a `git commit`, because both run as the same run. A `git commit` must write
under `<clone>/refs`, `objects`, `logs` and `worktrees/<name>`, so these are write paths. As a result, `apply_patch` can
add a file there too. A `PreToolUse` hook of tasker closes this gap for `apply_patch`. It gets `deniedEditPaths`
(`<worktree>/.git`, `<worktree>/.git/**` and `<clone>/**`).

`src/assistant/codex/edit-hook-main.ts` runs as `node edit-hook-main.js <worktree> <denied...>`. It reads the stdin of
the hook, and `editHookAnswer()` decides. A deny is one line of JSON with exit code 0. An allow prints nothing. The hook
reads each `*** Add File:`, `*** Update File:`, `*** Delete File:` and `*** Move to:` header. It denies a patch that it
cannot read, a path with a `..` part, a denied path, a symbolic link in the path, a path that it cannot read and a path
outside the worktree. It writes no file. An indented `***` line that matches no header is a context line of a hunk. A
`***` line with no indent that matches no header is a patch that the hook cannot read.

The hook denies an `apply_patch` path outside the worktree that no entry names. This is a decision that the issue did
not state. The reason is the limit of the `claude` provider, which allows `Edit` and `Write` only in the worktree. The
shell can still write the temp folder.

Codex lets the patch pass when the hook fails. A crash, output that is not JSON, a timeout and a `command` that names a
missing file all allow the patch. Three guards follow. The main script runs everything in one `try`, loads the hook with
a dynamic `import()`, and prints a literal deny line in the `catch`. The provider makes sure that the script is a file
before the spawn, and gives a `failure` outcome if not. The timeout is 10 seconds, and the hook is fast. A timeout of
the hook allows the patch.

| Limit                 | `claude-code`                          | `codex`                                                                     |
| --------------------- | -------------------------------------- | --------------------------------------------------------------------------- |
| Edit of a denied path | The deny rules of the edit tools       | The hook, for `apply_patch` only                                            |
| `deniedCommands`      | Deny rules (layer 1 of the push guard) | No rule. The sandbox is the only limit                                      |
| Denied edit           | An entry in `permissionDenials`        | No event. `permissionDenials` is `[]`                                       |
| Hooks of the user     | The provider passes no flag for them   | Run, because of `--dangerously-bypass-hook-trust`                           |
| Cleanup               | The placeholders of the sandbox        | The empty folders `.agents`, `.aws` and `.codex` that the sandbox can leave |

### The doctor checks

`doctorChecks()` gives the checks `codex version` and `codex login`. They run once for all repos of the provider.
`codex version` makes sure that `codex` is on `PATH` and starts. `codex login` makes sure that `codex` has a login.

The task subagent measured `codex login status` on `codex-cli 0.166.0` on 2026-10-31. With a login, the exit code was 0.
With an empty folder as `CODEX_HOME`, the exit code was 1 and stderr was `Not logged in`.

`CODEX_HOME` passes [the filter](phases.md#the-environment-of-a-phase) on purpose. It locates the credentials and the
configuration of the child.

### Measures and limits

Each measure below ran on `codex-cli 0.166.0` on 2026-10-31, unless it names another date. All measures ran on Linux. A
run on macOS or Windows is unmeasured.

- Prompt: `codex exec -` and `codex exec resume <id> -` read the prompt from stdin.
- Session id: the `thread.started` event gives `thread_id`. `codex exec resume <thread_id>` continues the session and
  prints the same id.
- Flags of a continued session: `codex exec resume` takes `--json`, `-m`, `-c`, `--ignore-user-config`, `--ignore-rules`
  and `--output-schema`. It takes no `-s`.
- Structured answer: the answer is the text of the `item.completed` event whose item type is `agent_message`. The plan
  schema and the review schema pass unchanged, because no key is optional (#681). A schema with an optional key fails
  with `invalid_json_schema`.
- Structured answer in a continued session: `codex exec resume` takes `--output-schema`, and the answer follows the
  schema.
- Effort: `low`, `medium`, `high` and `xhigh` work through `-c model_reasoning_effort`. Codex does not refuse another
  value at the start. The model call fails, with an `error` event and a `turn.failed` event, and the exit code is 1.
- One permission profile: the `-c` values of "The arguments" define a profile with no file of the Codex home. A write of
  a command fails with `Read-only file system`. A profile that grants read to less than `"/"` makes each command fail.
- Read deny: a path of `denyRead` gives `Permission denied` for a file and for a folder, also with a dot, a space or a
  quote in the name. A path that does not exist is no error. The login still works with `auth.json` on the list.
- Network: a command reaches the network only with `permissions.tasker.network.enabled=true`.
- Denied command: no `-c` key and no flag gives one run a `forbidden` rule. A rules file loaded only from a trusted
  worktree, and it held under `approval_policy="never"`. `--ignore-user-config` and `--ignore-rules` each drop it.
- Blocked command in the stream: a command that a `forbidden` rule refuses gives no event, only an error line on stderr.
  A command that the sandbox blocks is a normal `command_execution` item. A failed model call gives an `error` event and
  a `turn.failed` event, and the exit code is 1.
- Other rules: a rules file in a trusted worktree loads without the two flags. `--ignore-rules` drops it.
- Usage: `input_tokens` includes `cached_input_tokens`, and `output_tokens` includes the reasoning tokens.
  `turn.completed` gives a total for the whole thread.
- herdr (2026-11-01): with the network on, `herdr agent list` and `sh -c 'herdr agent list'` work, also with only
  `"/"="read"` in the table. With the network off they fail with `Operation not permitted`. With a deny key for
  `<home>/.config/herdr`, both fail with `Permission denied`, and the run still finishes.
- ssh agent (2026-11-01): with the network on, `ssh-add -l` and a connect to `SSH_AUTH_SOCK` work. With a deny key for
  the real path of the socket, both fail with `Permission denied`.
- Runtime folder and Docker (2026-11-04): with the network on and only `"/"="read"`, a connect to
  `$XDG_RUNTIME_DIR/bus`, to `/var/run/docker.sock` and to `/run/docker.sock` works. With deny keys for the real paths
  of `XDG_RUNTIME_DIR` and of `/var/run/docker.sock`, each connect fails with `Permission denied`. A connect to an
  abstract socket still works.

  On 2026-11-05, `codexArgs()` with this branch and the host env built a `read-only` table with deny keys
  `/home/codeguru/.config/herdr`, `/run/user/30033` and `/run/docker.sock`. With that table and the network on,
  `codex sandbox` returned `EACCES Permission denied` for connects to `/run/user/30033/bus`, `/var/run/docker.sock` and
  `/run/docker.sock`. One real `codex exec` with the final `read-only` arguments exited 0 and gave `thread.started` and
  `turn.completed`.

- Keys of the table (2026-11-01): a key that is a symbolic link makes the start fail with
  `bwrap: Can't mount on symlink destination`. An existing path under a denied folder makes the start fail with
  `bwrap: Can't create file ...: Read-only file system`. A missing path under a denied folder is fine. A deny key under
  a write key holds. A write key under a deny key reopens the path: the run started, and a write to it worked. The
  provider never builds such a table: it drops the write key.
- Write profile (2026-11-01): plain keys with `write` for the worktree, the temp folder and the clone paths give the
  same results as `extends=":workspace"`. `git commit` works in a linked worktree of a bare clone, and `<clone>/logs`
  must exist. The line about `packed-refs.lock` on stderr is known.
- Edit of denied paths (2026-11-01): `apply_patch` cannot change `<worktree>/.git`, `<clone>/description` or
  `<clone>/hooks/*`. It can add files under `<clone>/refs`, `objects`, `logs` and `worktrees/<name>`. A patch path
  `sub/../x.txt` writes `x.txt`. The shell has no `apply_patch`.
- Config folders (2026-11-01): `apply_patch` and the shell cannot write `<worktree>/.codex/` and `<worktree>/.agents/`.
- Hook (2026-11-01): the inline `-c hooks.PreToolUse=[...]` form needs no file in the Codex home. It runs only with
  `--dangerously-bypass-hook-trust`, in `codex exec` and in `codex exec resume`. `tool_name` is `apply_patch`, and
  `tool_input.command` holds the bare patch text. A deny line with exit 0, or exit 2 with the reason on stderr, blocks
  the call. A crash, output that is not JSON, a timeout and a missing script allow the patch. The unit of the hook
  timeout is seconds: a hook with `timeout=2` that sleeps 15 seconds let the patch pass, and the real hook with
  `timeout=10` ran in about a second and denied the patch. The flag adds two `error` items to the stream, and the reader
  ignores them.
- Hooks of the user (2026-11-01): the hook in `~/.codex/hooks.json` does not run under `--ignore-user-config`. With
  `--dangerously-bypass-hook-trust` it runs.
- Hooks of the repo (2026-11-01): a `.codex/hooks.json` of an untrusted worktree did not run, also with
  `--dangerously-bypass-hook-trust` and `--ignore-user-config`. A trusted worktree is unmeasured.
- Placeholders: a `read-only` run leaves no file in the worktree, after a normal exit and after SIGKILL. A write run
  (2026-11-01) makes the empty folders `.agents`, `.aws` and `.codex` during the run, and they stayed after the run in
  some runs and not in others. In a real provider run, the cleanup removed the folders that were still there after the
  run, and `sandboxCleanup.removed` listed them. The state after SIGKILL is unmeasured.
- bwrap: not measured. The run cannot make the sandbox fail on the test host.
- Other tools: web search stays on through an MCP tool unless `features.apps=false` is set. `--ignore-user-config`
  leaves out the MCP servers of the user.
- Configuration: `--ignore-user-config` leaves out `config.toml` of the user. A `.codex/config.toml` of a trusted
  worktree loads without the flag and not with it. Hooks did not run in `codex exec` without
  `--dangerously-bypass-hook-trust`.

Some measures are weaker. The measures of the profile, of the rules and of the configuration ran on the real Codex home
of the user. A rules file of the user is not proven to load, because none existed. `--ignore-rules` rests on its help
text. Nobody measured a host where the sandbox cannot start. Nobody measured a hook of a trusted worktree.

- `overageStop` has no effect.
- A hook that crashes, times out or names a missing file lets the patch pass. The guards of "The limits of the execute
  role" reduce this.
- A tool path that skips the hook skips `deniedEditPaths`. The sandbox still limits it to the write paths.
- An abstract socket and a socket at a path that no deny key covers stay open to a command.
- macOS and Windows are unmeasured.
- A sandboxed command can outlive a SIGKILL of `codex`.

## The pi provider

After each upgrade of `pi`, a person measures these facts again, because no test shows a change of them. Later tickets
add their items to this list:

- The output of `pi list --no-approve`.
- The output and the exit codes of `pi auth check --json`.
- The skill folders of the user that `pi` reads.
- The forms of a package source, and the rule that `pi update` does not move a configured ref.
- The rule of the agent folder of `pi`, which `piAgentDir()` and `piAgentDirs()` copy.
- The model form `provider/id`, the thinking levels of `--model` and `--thinking`, and the model that `pi` resolves for
  a model id that the catalog does not hold.
- The built-in extension keys, tool sources, `-builtin:<name>` entries and `--no-mcp` behavior.
- The sources of the extensions of the agent folder and the form of the key of each source.
- The source and path of tools loaded with `-e`, including tool replacement.
- The path forms, Unicode-space handling, read variants and default paths of pi file tools.
- Project file loading under `--no-approve` and relative imports from a built extension loaded with `-e`.
- The folders where `pi` installs npm and git packages, and the folder of the npm cache.
- The skill paths of project files under `--no-approve`, including the links `.agents/skills`, `.pi/skills`, `.agents`
  and `.pi`, and one skill folder inside each project skill folder.
- The order of `--session-dir`, `PI_CODING_AGENT_SESSION_DIR` and the `sessionDir` setting, and the forms of
  `PI_CODING_AGENT_SESSION_DIR` that `pi` keeps, expands or converts.
- The commands of `pi` that end before `pi` reads `PI_CODING_AGENT_SESSION_DIR`.

### The agent folder

The agent folder of `pi` holds its credentials, its `settings.json` and its extensions. `pi` takes the folder from
`PI_CODING_AGENT_DIR`, else from `.pi/agent` under the home folder. It expands a value of `~` or `~/...` with the home
folder. It converts a `file://` URL to a path. It uses a relative value as it stands. A measure on `pi` 1.1.0 on
2026-11-03 showed these facts.

`piAgentDir()` in `src/assistant/config-folders.ts` is the one home of the agent folder in tasker. It reads
`TASKER_PI_CODING_AGENT_DIR`, and it follows the rules of `pi` for the value, with three differences. A blank value
counts as unset, as for each other variable of tasker. If `HOME` is not set, an unset value or a value that starts with
`~` gives no folder. The reason: tasker never takes the home folder of the host from the system, but `pi` does when
`HOME` is unset. For a `file://` URL that `pi` cannot convert, it gives the value as it stands, where `pi` throws.

The read deny list holds three files of the agent folder: `auth.json`, `mcp-auth.json` and `models.json`. `auth.json`
holds the saved API keys and OAuth credentials of `pi`. `mcp-auth.json` holds the OAuth tokens of its MCP servers.
`models.json` can hold an API key of an endpoint as plain text. The shell and the read tools of a run need none of the
three files.

Of the files of `claude`, `codex` and `pi`, the deny list holds only their credential files, not their session folders.
So it holds no entry of the session folder of `pi`.

The list holds the three files in up to three folders: the folder of `TASKER_PI_CODING_AGENT_DIR`, the folder of
`PI_CODING_AGENT_DIR` and `.pi/agent` under `HOME`. `piAgentDirs()` gives these folders, with the rules of
`piAgentDir()` for each value. The first folder is the agent folder of the `pi` of tasker. The other two are agent
folders that a `pi` of the user can use. Without `TASKER_PI_CODING_AGENT_DIR`, `.pi/agent` under `HOME` is also the
agent folder of the `pi` of tasker. Tasker passes no `PI_CODING_AGENT_DIR` of its own environment to a `pi` child.

`TASKER_PI_CODING_AGENT_DIR` and `TASKER_PI_CODING_AGENT_SESSION_DIR` are the two inputs of tasker for the agent folder
and the session folder of `pi`. The filter of the phases drops each name that starts with `TASKER_`, so no child gets
them. This follows `TASKER_GH_CONFIG_DIR`, which the forge child gets as `GH_CONFIG_DIR`. `piChildEnv()` passes the
agent folder as `PI_CODING_AGENT_DIR` and a set `TASKER_PI_CODING_AGENT_SESSION_DIR` as `PI_CODING_AGENT_SESSION_DIR` to
each `pi` child. Without `PI_CODING_AGENT_DIR`, the child uses `$HOME/.pi/agent`, not the folder that the user set.
`PI_CODING_AGENT_SESSION_DIR` locates the sessions of a `pi` command that names no `--session-dir`.

A run of the pi provider and each doctor check that starts `pi` refuse a `TASKER_PI_CODING_AGENT_DIR` that is set and
not absolute, before `pi` starts. The rule also refuses `~`, `~/...` and a `file://` URL, so that each `TASKER_` folder
name has one check and one text. The reason: `pi` uses a relative value as it stands, and the file that it opens follows
the cwd of the `pi` process. The deny path of tasker is absolute, so the two can name different files. The deny list
adds no pi entry for a folder that is not absolute, and it never refuses a run of another provider. Nobody measured a
full run of `pi` in a sandbox, or the cwd that tasker gives a `pi` child.

With no `TASKER_PI_CODING_AGENT_DIR`, a run of the pi provider and each doctor check that starts `pi` also refuse a set
`HOME` that is not absolute. The reason: the agent folder is then `.pi/agent` under `HOME`, so a relative `HOME` gives a
relative agent folder. The deny list holds no pi entry for a relative folder, so `piChildEnv()` refuses such a folder
and does not make it absolute. A set `TASKER_PI_CODING_AGENT_DIR` names the agent folder of the `pi` of tasker. A
relative `HOME` then gives no deny entry for `.pi/agent` under `HOME`, and none for a `PI_CODING_AGENT_DIR` of `~` or
`~/...`.

### The program

The variable `TASKER_PI_BIN` names the `pi` program. For the rule of the resolve, see
[TASKER_ACLI_BIN](jira.md#tasker_acli_bin) in `docs/dev/code/jira.md`.

### The environment of a pi child

Each `pi` child gets the agent folder as `PI_CODING_AGENT_DIR`. `piChildEnv()` gives a reason in four cases, in this
order. First, `TASKER_PI_CODING_AGENT_DIR` is set and not absolute. Second, `TASKER_PI_CODING_AGENT_SESSION_DIR` is set
and not absolute. Third, `TASKER_PI_CODING_AGENT_DIR` is not set, and `HOME` is set and not absolute. Fourth,
`piAgentDir()` gives no folder.

[The agent folder](#the-agent-folder) gives the reason for the first and third cases. On a reason, a run refuses before
the spawn, and each doctor check that starts `pi` fails.

A set `TASKER_PI_CODING_AGENT_SESSION_DIR` passes to each `pi` child as `PI_CODING_AGENT_SESSION_DIR`, as it stands. An
unset or blank value passes no such name. A set value that is not absolute gives the second reason. For the reason of
the refusal, see the paragraph of [the agent folder](#the-agent-folder) that starts "A run of the pi provider and each
doctor check". Its sentence about the cwd of the `pi` process also holds for the session folder.

`pi --version`, `pi auth check` and `pi list` end before `pi` reads `PI_CODING_AGENT_SESSION_DIR`. This fact comes from
a read of the package code of `pi` 1.1.0 on 2026-11-07. No one ran `pi` for it.

### The model forms

tasker splits a `pi` model at its first `/`. The part before it is the upstream. The upstream is the model service that
`pi` calls and that bills the task. The part after it is the model id.

tasker gives pi the arguments `--provider <upstream> --model <upstream>/<model>`. Here `<model>` is the whole configured
model, with its upstream. For example, the configured model `openrouter/openrouter/auto` gives
`--model openrouter/openrouter/openrouter/auto`.

pi picks one model of its catalog for the value of `--model`. The catalog is the list of models that pi knows. With
`--provider <upstream>`, pi removes one prefix `<upstream>/` from `--model` and keeps only the models of that upstream.
The rest is the pattern. pi matches the pattern in this order, with no regard to case:

1. `<provider>/<id>` of a model as a whole.
2. The part before the first `/` as the provider and the rest as the id.
3. The id alone.
4. Each model whose id or `name` holds the pattern as a part. Of several such models, pi prefers an id that does not end
   in `-` and eight digits. Of these, it takes the id that sorts last.

If nothing matches, pi makes a custom model with the pattern as its id. A custom id is an id that pi sends as it is,
with no entry in its catalog. Then pi warns
`Model "<pattern>" not found for provider "<provider>". Using custom model id.` The source is `resolveCliModel()` in
`dist/core/model-resolver.js` of the package `@earendil-works/pi-coding-agent` 1.1.0.

A task subagent measured the results below on 2026-11-18 with `pi` 1.1.0. No measure called a model. The measure ran the
resolver of `pi` over the `openrouter` models of its package, with the real `name` of each model. Each resolved model
has the provider `openrouter`.

| Case            | Configured model                      | Form    | `--model`                                        | Resolved id                                   | Real name                 | Warning                                                                                                 |
| --------------- | ------------------------------------- | ------- | ------------------------------------------------ | --------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1               | `openrouter/openrouter/auto`          | task    | `openrouter/openrouter/openrouter/auto`          | `openrouter/auto`                             | Auto Router               | None                                                                                                    |
| 2               | `openrouter/anthropic/claude-fable-5` | task    | `openrouter/openrouter/anthropic/claude-fable-5` | `anthropic/claude-fable-5`                    | Anthropic: Claude Fable 5 | None                                                                                                    |
| 3               | `openrouter/anthropic/claude-new-x`   | task    | `openrouter/openrouter/anthropic/claude-new-x`   | custom id `openrouter/anthropic/claude-new-x` | Same as the id            | `Model "openrouter/anthropic/claude-new-x" not found for provider "openrouter". Using custom model id.` |
| 4               | `openrouter/auto-be`                  | task    | `openrouter/openrouter/auto-be`                  | `openrouter/auto-beta`                        | Auto Router (Beta)        | None                                                                                                    |
| 5               | `openrouter/auto`                     | task    | `openrouter/openrouter/auto`                     | `auto`                                        | Auto                      | None                                                                                                    |
| 1, session form | `openrouter/openrouter/auto`          | session | `openrouter/openrouter/auto`                     | `auto`                                        | Auto                      | None                                                                                                    |

In the rows of the task form, a catalog id resolves to itself (cases 1, 2 and 5). An id that the catalog does not hold
resolves to a model other than the configured one. That model is the custom id `<upstream>/<id>` (case 3), or a catalog
model whose id or name holds `<upstream>/<id>` as a part (case 4).

The form `--model <model>` is a trap. On 2026-11-16, a run of `pi` 1.1.0 with
`--provider openrouter --model openrouter/openrouter/auto` made one model call. The assistant message had the provider
`openrouter` and the model `auto`, not `openrouter/auto`. For the configured model `openrouter/openrouter/auto`, that
value is the form `--model <model>`, the form of a pi role session. The last row of the table gives the same result with
no model call. The same value is the task form of the configured model `openrouter/auto` (case 5). For that model,
`auto` is the right model.

To test that the catalog holds a model id, follow these steps:

1. Run `pi --offline --list-models <upstream>`.
2. Keep only the rows whose `provider` column equals `<upstream>`.
3. If the `model` column of such a row equals the id as a whole value, the catalog holds the id.

The test has these limits:

- The command prints a table with the columns `provider`, `model`, `context`, `max-out`, `thinking` and `images`. Each
  line also holds the provider and the other columns. So `grep -x -F <id>` over the whole output never matches.
- The argument of `--list-models` is a fuzzy search over the text `<provider> <id>` of each model. It is not a filter by
  provider. A fuzzy search matches a text that holds the letters of the search word in the same order. So the output can
  hold rows of other providers. For example, on 2026-11-17 with `pi` 1.1.0, `pi --offline --list-models anthropic`
  printed 35 rows of the provider `openrouter`.
- The output holds only the models of a provider that has a login. The resolve of a task run reads all models. So the
  list can differ from the catalog of a task run. No one tested whether the list equals the catalog of a task run, or
  whether a task run without `--offline` changes the catalog from the remote catalog of pi.

### The doctor checks of pi

The checks run in this order: `pi version`, on Linux `sandbox: bwrap`, one `pi-auth:<upstream>` for each upstream,
`superpowers:pi` and `simple-english:pi`. `pi version` makes sure that `pi` runs. `sandbox: bwrap` makes sure that
`bwrap` is on `PATH`. `pi-auth:<upstream>` makes sure that `pi` has a login for the upstream. `superpowers:pi` makes
sure that the superpowers package is installed and is version 6.4.1 or later. `simple-english:pi` makes sure that the
skill `simple-english` is in a skill folder of the user.

A command that continues a `pi` session on a reported model first runs `assertSessionModel` on that model.
`assertSessionModel` runs the model checks of the provider. If the upstream of the reported model differs from the
upstream of the recorded model, it also runs `pi-auth:<upstream>` for that upstream.

`tasker doctor` tests only the upstreams of the configuration. `modelChecks` of `pi` does not give this check. If a
check fails, the command refuses the run with `<name> runs on <model>, and pi refuses it: <detail>`.

A task subagent measured these facts on 2026-11-07 with `pi` 1.1.0 on Linux. No measure called a model.

- `pi --version` printed `1.1.0`.
- `pi auth check --provider openrouter --json --no-refresh` with a login exited 0 and printed
  `{"status":"ready","provider":"openrouter","authType":"oauth"}`.
- The same command for `nosuchprov` exited 1 and printed
  `{"status":"not_ready","provider":"nosuchprov","reason":"provider_not_found"}`.
- The same command for `openrouter` with an empty folder as `PI_CODING_AGENT_DIR` and no variable that ends in
  `_API_KEY` exited 1 and printed
  `{"status":"not_ready","provider":"openrouter","reason":"credentials_not_configured"}`.
- `pi list --no-approve` with an empty folder as `PI_CODING_AGENT_DIR` exited 0 and printed `No packages installed.`.
- `pi list --no-approve` with a package of the user printed `User packages:`, a line with two spaces and the source, and
  a line with four spaces and the path.

The reasons for the checks:

- The timeout of `pi-auth:<upstream>` allows a refresh of an OAuth login over the network.
- `--credentials` prints the secret.
- With no `--no-refresh`, the check gives the same answer as a run.
- `pi update` does not move a configured ref and keeps the range of an `npm:` source, so the remediation also names
  `pi install`.
- `pi` loads a skill of the worktree only with the trust of the project, and each run of tasker refuses that trust. So
  `simple-english:pi` does not look there.

### The arguments of pi

For a new plan session, tasker runs `pi` with these arguments, in this order:

```text
-p --mode json --no-approve --provider <upstream> --model <upstream>/<model> --thinking <effort> --session-id <sessionId> --session-dir <sessionDir> --tools read,grep,find,ls,submit_answer --no-mcp -e <guard file> --tasker-guard-limits <limits path> -e <answer extension file> --tasker-answer-schema <schema path>
```

For a continued plan, refine or execute session, tasker uses `--session <sessionId>` in place of
`--session-id <sessionId>`. A continued review also uses `--session <sessionId>` and keeps `review_git` in its tool
list. If a run has no answer schema, `--tools` lists only `read,grep,find,ls`, except review and refine also keep
`review_git`. The command leaves out the answer extension and `--tasker-answer-schema` when no schema exists.

A review session adds `review_git` to `--tools` because it has a pinned revision range. A continued review keeps this
tool. A refine run also adds `review_git` for its captured range. A `tasker task plan` run keeps the plain read-only
tool list.

For a run with the access `workspace-write`, `--tools` lists `read,bash,edit,write,grep,find,ls`, plus `submit_answer`
when the run has a schema. The other arguments stay the same.

`--no-approve` keeps pi from loading extensions of the worktree. For a `tasker task plan` run, `--tools` gives pi only
the read tools and, when the run has a schema, `submit_answer`. A review and a refine run also get `review_git`. Pi
trims the prompt before it makes the user message. `--no-mcp`, `-e <guard file>` and
`--tasker-guard-limits <limits path>` load and configure [the guard extension](#the-guard-extension).

A read-only run never gives pi `edit` or `write`. With sandbox limits, the guard registers `bash`. It never gives
`--no-skills`, `-ns`, `--no-tools`, `-nt`, `--no-builtin-tools` or `-nbt`. When the model reads the `SKILL.md` of a
skill, pi loads the skill, so the run keeps the `read` tool and the discovery of skills. The run never gives
`--no-extensions` or `-ne`, because this flag also turns off the built-in extensions of pi. The run loads each extension
that the user trusts in `assistant.trustedExtensions`.

### The limits of the plan and review roles

Pi runs the plan and review roles with read-only access. Neither role gets a shell or sandbox. A `tasker task plan` run
gets `read`, `grep`, `find` and `ls`. A review and a refine run get the same tools. When tasker supplies a captured
range, they also get `review_git`. That tool reads the commit list, net diff, listed commit patches and committed files
at the pinned tip. It returns bounded pages. The guard limits have no read roots, skill roots, protected paths, write
roots or denied write paths. The guard applies the read deny list to ordinary file tools. It checks the review tool list
against the trusted range and source. Tests use the real guard, a linked worktree and real Git. They cover empty output,
literal paths, paging, errors and rejected writes. See [the guard extension](#the-guard-extension).

### The limits of the execute role

Pi runs the execute role with the access `workspace-write`. It gets the tools `read`, `bash`, `edit`, `write`, `grep`,
`find` and `ls`, and `submit_answer` when the run has a schema. The read roots and the write roots are the worktree. The
guard gets the read deny list, the denied commands and the denied edit paths from tasker. It resolves each denied edit
path through links before the provider writes the limits. Bash runs in [the sandbox](#the-sandbox), and the guard tests
each command as [the check of the shell commands](#the-check-of-the-shell-commands) says.

The skill roots are the `skills` folder of the agent folder and `$HOME/.agents/skills`. The protected paths are `$HOME`,
the agent folder, and its `auth.json`, `settings.json`, `sessions` and `extensions`. The guard drops a skill root on or
above a protected path. It keeps a skill root under a protected path, so the two skill folders work. The read deny list
still applies to each skill root.

Bash can already read paths under the protected parents. Only the read deny list limits an allowed skill root. The
measured `--no-approve` runs took no project skill path from `.pi/settings.json`. They also took no skill through any of
the six measured links. Those forms did not add a skill root for a later start. Another link form can still place a
skill root under `$HOME`.

The agent folder comes from `TASKER_PI_CODING_AGENT_DIR` or its default. A `PI_CODING_AGENT_DIR` in the run input does
not select it.

Each start of an execute run takes these steps in order:

1. Tasker checks the host, the child environment, the extensions, the file of a continued session, the injected files,
   the answer check, the program and the arguments. This step makes no temp folder.
2. Tasker checks the sandbox and makes a new temp folder. See [The sandbox](#the-sandbox).
3. Tasker checks the pi folders, then the trusted extensions.
4. Tasker writes the limits and, for a run with a schema, the schema file.
5. Tasker marks the spawn and starts pi.

A refusal after step 1 removes the temp folder. If the removal fails before the spawn, its code joins the reason. If it
fails after the spawn, the outcome has `sandboxCleanup`. A corrective turn repeats these steps. If a corrective start
fails before the spawn, the run returns the outcome of the turn before.

The pi folders are the agent folder and, when `HOME` is an absolute path, `$HOME/.pi`. The check uses real paths. An
allowed write path or the temp folder of the start must not equal, contain or lie under a pi folder. The worktree must
not equal or lie under a pi folder. It can contain one, so `<worktree>/.pi` stays writable. If tasker cannot find the
real path of a folder, the refusal says `tasker cannot find the real path of <folder>: <code>`.

The check of trusted extensions uses the keys that [the precheck of extensions](#the-precheck-of-extensions) lists. A
`folder` key is its own path. A key of `extensions` in `settings.json` and a local package source are absolute paths or
paths from the agent folder. A key that is `~` or starts with `~/` is a path under `HOME` instead. If `HOME` is not set
or is blank, the refusal says `tasker cannot find the real path of <key>: EINVAL`. Another package source uses the agent
folder. A built-in key needs no path.

The check refuses a trusted extension that is equal to, under or above the worktree, an allowed write path or the temp
folder. A trusted extension that one start can change can bring new code into a later start. The reason masks the user
part of a URL.

Development needs to update `.claude`, `.codex`, `.agents` and `.pi` in the worktree. The `claude-code` provider allows
edits only under `<worktree>/.claude/skills/`. The codex sandbox protects `.codex` and `.agents`. Pi execute can edit
all four folders. The guard and the sandbox give these four folders no separate rule.

A Bash write path that equals, lies under or contains a pi folder can write there. A path that equals or contains the
agent folder can write `settings.json` and `sessions`. It can also make a missing `auth.json`. The folder `$HOME/.pi`
holds the default agent folder. The decision of 2026-11-12 forbids writes under it.

An execute run can change the configuration that a later `claude` or `codex` session loads in the worktree. For example,
`.claude/settings.json` can set the permissions of a later Claude session.

A task subagent measured these facts with pi 1.1.0, Debian Linux 6.12, bubblewrap 0.12.0 and git 2.47.3. Measures 1 to 3
ran on 2026-11-10. Measure 4 ran on 2026-11-11, and its link part ran on 2026-11-15.

- A commit in a linked worktree moved its branch, but git printed a read-only error for `packed-refs.lock`.
- A write to `$HOME/x` failed.
- `herdr agent list`, `ssh-add -l` and a connection to a D-Bus socket failed inside the sandbox and worked outside it.
- The npm and git packages installed under the scratch agent folder. Only the npm cache was under the scratch `HOME`.
- Under `--no-approve`, pi took no skill from the project file `.pi/settings.json`. It took no skill through six links:
  `.agents/skills`, `.pi/skills`, `.agents`, `.pi`, a skill folder inside `.agents/skills` and a skill folder inside
  `.pi/skills`. Each matching `--approve` run took the skill on 2026-11-15.

### The answer tool

When a run has a plan or review schema, tasker writes it to `<sessionDir>/<sessionId>.schema.json`. The answer extension
reads it from `--tasker-answer-schema` and registers `submit_answer` with that schema. Pi checks the call arguments
against the schema. Tasker tests the answer again with `RunInput.checkAnswer`, as
[the corrective turns](#corrective-turns) say.

The tool returns `Answer accepted.` and `terminate: true` for a valid call. pi ends the turn after the calls of one
message only when each call returns `terminate: true`. So a valid call alone ends the run with no other request to the
model. With another call in the same message, the model gets another request (measure 11), and the answer is still the
last accepted call. The guard limits name the tool with source `cli`, because pi reports tools from `-e` extensions with
source `cli`. A valid call has a `toolResult` with `isError` false. Tasker takes the raw arguments of the last accepted
top-level call. Tasker takes the arguments as the model sent them, not the form that pi changed. pi changes some types
of the arguments before its own test, and tasker trusts only its own test. The matching `toolResult` must have `isError`
false. The provider tests this call first with `RunInput.checkAnswer`. If the call fails the test, the provider tests
the text object next. The first candidate that passes wins.

Tasker reads the text of the last assistant message for the text object. It parses the whole text as JSON first. If that
fails, it takes the last valid JSON code fence. The answer extension adds the `tasker-answer` section to the system
prompt in its `before_agent_start` handler. The words of the section live in `prompt-templates/pi/answer-section.md`,
and the extension reads the file at its load. The section tells the model three things: call `submit_answer` one time,
as the last action; after three rejected calls, the tool goes away; with no tool, end the reply with the answer as one
JSON object in a fenced `json` block. The prompts of the steps do not change, so they stay the same for every provider.
The rule is in a section of its own, because pi leaves the description and the prompt guidelines of a hidden tool out of
the request. After three rejected top-level `submit_answer` calls, the extension registers the tool again with
`exposure: "hidden"`. Nested calls do not count.

### Corrective turns

A run with a schema can end with no usable answer, because pi has no flag for a JSON Schema of the answer. A usable
answer is a value that passes the answer test. The answer test calls `RunInput.checkAnswer` on at most two candidates:
the arguments of the last accepted call, then the text object. The first candidate that passes is the answer.

A clean end with no usable answer can start a corrective turn, while the limit and the time of the run allow it.
[The outcome of pi](#the-outcome-of-pi) defines a clean end. A corrective turn is a pi process that continues the
session of the run with a corrective prompt on stdin. Each corrective turn uses the model of the first process of the
run. The prompt names the problems and gives the schema again. The provider reads the words of the corrective prompt
from `prompt-templates/pi/corrective.md` before the first process of a run with a schema and `assistant.correctiveTurns`
above 0. The provider starts at most `assistant.correctiveTurns` corrective turns in one run.

Each caller that sets `jsonSchema` also sets `checkAnswer`, as this table says:

| Role               | The code that fills `checkAnswer`                                                 | The function                                                                                |
| ------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| plan, refine       | `runPlanModeAnswer()` in `src/tasks/plan-run.ts`, from its field `check`          | `checkPlanAnswer` of `src/plan/answer.ts`, which `runPlanRevision()` gives as `check`       |
| review             | `runPlanModeAnswer()` in `src/tasks/plan-run.ts`, from its field `check`          | `checkReviewAnswer` of `src/review/answer.ts`, which `src/tasks/review.ts` gives as `check` |
| execute, each turn | `executeLocked()` in `src/tasks/execute.ts`, right after `turnResultJsonSchema()` | The new `checkTurnResult` of `src/plan/turn-result.ts`                                      |

The corrective turns have these reasons:

- Pi tests the arguments of a call with its own rules, and these rules can differ from the check of the caller. So
  tasker trusts only the answer test.
- The answer test is the check that the caller runs after the run. So the corrective prompt gives the same rules and the
  same messages as that check.
- One short correction often makes the answer usable.
- The corrective turns share the one time limit of the run, so a correction never gives the run a second full time
  limit.
- A failed or timed-out corrective turn gives the outcome of the process before it. So a failed correction never hides
  the first problem.
- A quota stop or an interrupt of a corrective turn passes on, so tasker can resume the session.
- The corrective turns live in the pi provider, because no other provider needs them.
- The corrective prompt gets no prompt version, because the transcript of the run holds its exact text.

### The session file

Pi stores a session at `<sessionDir>/<timestamp>_<sessionId>.jsonl`. A new run uses `--session-id <sessionId>`. A
continued run uses `--session <sessionId> --session-dir <sessionDir>` and keeps the existing file. If that file is
missing, tasker refuses with `the pi session <sessionId> has no session file, so the run cannot continue it`.

Tasker records the file size before the run starts. If the stream has an `agent_end` event, tasker reads its ordered
`message_end` events. If the stream has no `agent_end`, tasker reads only the session-file bytes added after the
recorded size. This keeps earlier messages out of the answer. For the usage, tasker reads the session-file bytes added
after the recorded size in each run, also when the stream has an `agent_end` event. When the file exists after the run
starts, tasker returns its path as `transcriptPath`.

### The outcome of pi

The pi provider runs only on Linux. It runs its checks before it starts pi: the host, child environment, extension
trust, continued-session file, injected extension files and, for a run with a schema, `RunInput.checkAnswer`. A run with
a schema and no `RunInput.checkAnswer` gives `failure` with the reason
`a run with a JSON Schema needs RunInput.checkAnswer`.

After it starts pi, the first matching result sets the outcome:

1. A missing program gives `failure` with `<program> is not installed or not on PATH`.
2. A failed start gives `failure` with the start error.
3. A signal that tasker passed gives `quota` after a quota stop, else `interrupted`.
4. The deadline gives `timeout`.
5. A quota stop gives `quota` with the cause `rate_limit`, with any exit code and with any signal of pi that tasker did
   not pass.
6. A signal that stopped pi gives `failure` with `pi was killed by <signal>` and the end of stderr.
7. A final assistant message with `stopReason` `error` or `aborted` gives `failure` unless it is a quota stop (see
   [The quota stop](#the-quota-stop)). The reason is its `errorMessage`, capped at 500 characters. If there is no
   `errorMessage`, the reason is `pi ended its turn with <stopReason>`.
8. A nonzero exit gives `failure` with `pi exited <code>` and the end of stderr.
9. No final assistant message gives `failure` with `the assistant ended with no result`.
10. A clean end with no usable answer gives `failure`. A clean end is the end of a pi process that matches none of rows
    1 to 9. The reason is `the assistant gave no structured answer:`, then one line `  - <problem>` for each problem.
    [The corrective turns](#corrective-turns) give the problems.
11. Each other run gives `success`.

pi exits with 0 when a turn fails in JSON mode, so the row of `stopReason` comes before the row of the exit code.

The last assistant message controls the result after retries. A stream can have more than one `agent_end` event.
Permission denials are `[]`, and `overageStop` has no effect.

The usage of a `pi` run is the sum of the usage values that the run added. These are the usage values:

- For each assistant message of the run, the `usage` of its `message_end` event. An assistant message has `message.role`
  `"assistant"`.
- For an assistant message with no `message_end` event, the `usage` of its last `message_update` event. If a run stops
  in the middle of a message, for example at a timeout, that message has no `message_end` event. A `message_update`
  event belongs to the last `message_start` event of an assistant message before it.
- The `usage` of the `message_end` event of each tool result message of the run that has one (`message.role`
  `"toolResult"`). It holds model work that a tool did. The provider does not read the copies of these messages in
  `turn_end` and `agent_end`.
- The `result.usage` of each `compaction_end` event of the run.
- The `usage` of each usage entry (`"type": "usage"`, for example the kind `cache_warm`) that this run added to the
  session file. The provider reads the part of the session file that this run added in each run for these entries.

These rules hold:

- A usage value is valid when each of its four fields is a number of 0 or more. The provider skips a usage value that is
  not valid.
- The provider also skips a usage value whose four counters are all 0. pi sets the counters of a message to 0 at its
  start, and it does not always change them. Zero counts look like a real measure.
- If the run gives no usage value that the provider reads, `usage` is `"unavailable"`, never zero counts.
- Each usage value counts once. The provider reads messages and compactions from stdout and from the part of the session
  file that this run added. A value that it reads from both counts once.
- The key of a message is its `message.role`, its `message.timestamp` and its four counters. The key of a compaction is
  its four counters. If a key shows more than once in one source, it counts as often as it shows in the source that
  holds it most often.

The four counters come from these fields of a pi usage value:

| `TokenUsage`               | pi usage field |
| -------------------------- | -------------- |
| `inputTokens`              | `input`        |
| `outputTokens`             | `output`       |
| `cacheCreationInputTokens` | `cacheWrite`   |
| `cacheReadInputTokens`     | `cacheRead`    |

The provider reads no other field, because `output` already holds `reasoning` and `cacheWrite` already holds
`cacheWrite1h`.

The usage of each corrective turn of the run (`assistant.correctiveTurns`) counts in the usage of the run. The `pi`
provider stores no usage total for a session, because a usage value of pi belongs to one message, not to the whole
session. It ignores `RunInput.usageTotal` and never calls `onUsageTotal`.

Each outcome of a run with an assistant message gives `reportedModel`. An assistant message is a `message_end` event
whose `message.role` is `"assistant"`. The provider takes the first assistant message of the run whose `stopReason` is
not `"error"` or `"aborted"`. A failed request can have no `responseModel`, and its model is the router. The value is
`<provider>/<id>`. `<provider>` is `message.provider`, and `<id>` is `message.responseModel`, or `message.model` if the
message has no `responseModel`.

If stdout lacks the assistant messages, the provider reads them from the part of the session file that the run added. A
run with corrective turns starts several `pi` processes.

The provider takes the first such message of the first process that has one.

### The quota stop

A pi run that the upstream stops with HTTP 402 gives the outcome `quota` with the cause `rate_limit`. The upstream is
the model service that pi calls. A 402 (Payment Required) means that the account of the upstream has no budget left. The
provider reads only the final assistant message of each pi process. That message must have `stopReason` `"error"` and an
`errorMessage` that starts with `402: ` or with `402 `.

In json mode, pi exits 0 after a failed turn. So the provider looks for the quota stop before it looks at the exit code.
The quota outcome wins over a failure. If tasker passed a signal, the quota outcome also wins over the interrupted
outcome. If tasker passed no signal, a timeout wins over the quota outcome, as for `claude-code`.

The reset time comes only from a `Retry-After` value, as seconds or as an HTTP date. A guessed reset time resumes the
task too early or too late. So the provider reads no prose of the body and no field of another provider. In a body that
parses, the value comes from `metadata.headers` or from `error.metadata.headers`. pi cuts a body after 4000 characters
and adds `... [truncated <N> chars]`, so the body loses its structure. Then the provider takes a `Retry-After` value
from anywhere in the text before that marker, only when each value is complete and all values agree.

Only a 402 counts. pi retries most 429 errors itself, so a pause at a 429 can stop work that the next try finishes.

The rules follow the error forms of pi 1.1.0, not a capture of a real upstream. `formatProviderError()` of pi writes
`402: <body>`. The `anthropic-messages` API of pi writes `402 <body>` with no colon, and its body is the whole response.
Some other APIs of pi put a label before the status, for example `OpenAI API error (402): <body>`. This labeled form
gives a failure.

### The measures of the plan and review roles

These measures ran with pi 1.1.0 on Linux on 2026-11-07. Each run used a new scratch folder, a new empty folder as
`PI_CODING_AGENT_DIR`, a scratch `HOME`, `PI_TELEMETRY=0`, `--offline`, a scripted `fauxp` provider and no real model.

1. The faux provider exited with 0, and the assistant text was `faux answer`. Pi made `auth.json` and
   `models-store.json`, each with `{}`, in the empty agent folder. A new `--session-id` prints this on stderr:
   `Warning: No project session found with id '<id>'; creating a new session with that id.`
2. The user message is not exactly the text of stdin. pi trims leading and trailing whitespace. Stdin
   `  lead\n\nmid  line\ntail \n\n` gave the content `[{"type":"text","text":"lead\n\nmid  line\ntail"}]`. Stdin
   `no newline` gave `no newline`.
3. `--session-id s3` made `<dir>/2026-11-08T02-21-01-485Z_s3.jsonl` with 6 lines. A later run with
   `--session s3 --session-dir <dir>` kept that file and added the user message and assistant message at its end (9
   lines). The stream of the later run started with a `session` record, then `agent_start`, `turn_start` and
   `message_start` with role `user`.
4. A missing session exited with 1. Stderr was `No session found matching 'nosuch'`, stdout was empty, and pi made no
   session file.
5. With `--tools read,grep,find,ls,submit_answer`, `toolsAdded` of the first system message was
   `["read","grep","find","ls","submit_answer"]`. With `--tools read,grep,find,ls`, it was
   `["read","grep","find","ls"]`.
6. The plan schema and review schema both started with exit 0. A schema file with text `not json {` gave exit 1, empty
   stdout and no session file. Stderr had `Error: Unknown option: --tasker-answer-schema` and
   `Error: Failed to load extension "<path>": Failed to load extension: the answer extension cannot read its schema file`.
   A schema file `[1]` gave the same results with `the answer extension schema is not a JSON object`.
7. A valid call had a `toolResult` with `isError` false and text `Answer accepted.`. The model got no other request (1
   request), and pi exited with 0. The final assistant message had `stopReason` `stop`, the default of the faux
   provider. The limits entry needs source `cli`. With source `local`, the guard blocked the valid call with
   `the tool source does not match the guard limits`. `pi.getAllTools()` reported
   `{"path":"<absolute path of the -e file>","source":"cli","scope":"temporary","origin":"top-level"}` for a tool of an
   `-e` extension.
8. A rejected call had a `toolResult` with `isError` true and this text:

   ```text
   Validation failed for tool "submit_answer":
     - findings: must be array

   Received arguments:
   {
     "findings": "x"
   }
   ```

   The model got another request (2 requests).

9. Three rejected calls were followed by a fourth call with valid arguments. The request after the third rejected call
   had this extra system message at the end of its messages:
   `{"role":"system","content":"","toolsRemoved":[{"name":"submit_answer"}]}`. That request still had the
   `tasker-answer` section in the first system message's sections: preamble, tools, rules, docs, cwd, tasker-answer. The
   fourth call had `isError` true and text `Tool submit_answer not found`. The prototype added the section with
   `event.systemPromptOptions.sections["tasker-answer"] = text` in the `before_agent_start` handler. It withdrew the
   tool with `pi.registerTool({... exposure: "hidden"})` after the third `tool_execution_end` event with `isError` true
   and no `parentToolCallId`.
10. A final assistant message with `stopReason` `error` and `errorMessage` `scripted provider failure` made pi exit
    with 0. The `message_end` event held the `stopReason` and `errorMessage`. Pi made no `auto_retry_*` event and made 1
    request. With `errorMessage` `429 rate limit exceeded, overloaded`, pi made 4 requests. Events were
    `auto_retry_start` `{"attempt":1,"maxAttempts":3,"delayMs":2000,"errorMessage":...}`, then attempt 2 with `delayMs`
    4000, then attempt 3 with `delayMs` 8000. An `entry_appended` event followed each `auto_retry_start`, and an
    `agent_end` event followed each failed turn. Then came `auto_retry_end`
    `{"success":false,"attempt":3,"finalError":"429 rate limit exceeded, overloaded"}` and `agent_settled`. Pi exited
    with 0. The script gave the same error on each retry. A stream can hold more than one `agent_end` event.
11. Two calls in one message, a `read` call and a valid `submit_answer` call, both ran. Both `toolResult` messages had
    `isError` false, and the model got another request (2 requests). The text of the second assistant message ended the
    run.
12. The `read` call for the denied file had `isError` true and text `the file path is denied`.
13. Models `m` and `fauxp/m` were used with `--provider fauxp`. `--model fauxp/fauxp/m` ran model `m`, not `fauxp/m`.
    `--model fauxp/fauxp/fauxp/m` ran model `fauxp/m`. `--model fauxp/m` ran `m`, and `--model m` ran `m`. The cause is
    `findExactModelReferenceMatch()` in `dist/core/model-resolver.js` of pi. After pi removes the prefix `<provider>/`
    from `--model`, it first matches a model whose `<provider>/<id>` equals the pattern. It then matches a model whose
    id equals the pattern.
14. A scripted `bash` call and a scripted `write` call each had `isError` true, with text `Tool bash not found` and
    `Tool write not found`. No file appeared in the run folder.

### The guard extension

The guard extension checks each tool call before the tool runs. It defines limits for a pi run. The pi provider loads it
with `-e` for every role.

The guard trusts a tool only when its name and source match the limits file and pi still reports that source. It checks
the current source on each call, including a call made through `ctx.executeTool()`. For `review_git`, the limits also
need two full commit IDs and the trusted guard extension as the tool source. The shared review tool check requires the
built-in `read`, `grep`, `find` and `ls` tools, and rejects duplicate or extra tools. If `submit_answer` is present, it
must have a CLI source and an absolute path. The guard rejects a missing or invalid range, a changed source or a
different worktree. The tool accepts only `log`, `diff`, `show` and `file` requests. Each request stays inside the
captured range, and output uses pages with a next offset or an end marker. The guard tests exercise these checks against
real Git in a linked worktree. The limits of a refine run hold its captured range in `reviewRange` too, so the same
check applies.

The fields and their meanings are in [guard-limits.ts](../../../src/assistant/pi/guard-limits.ts). The path checks run
in the order shown in [guard-extension.ts](../../../src/assistant/pi/guard-extension.ts). They resolve real paths
through [real-path.ts](../../../src/real-path.ts). The guard compares supplied paths and real paths. A deny path takes
priority over an allowed root.

Before valid limits exist, each tool call blocks. An unreadable or invalid limits file stops pi before its first
provider request. A tool-handler error blocks the call with a fixed reason. A skill-handler error removes all skill
folders supplied by pi.

`skillRoots` adds read roots only when `readRoots` is a list. The guard drops a skill root on or above a protected path,
and a skill root on, under or above a denied path. Missing roots grant no access. The guard blocks each call of the
`powershell` tool. For a sandboxed run, it tests each call of the `bash` tool as
[The check of the shell commands](#the-check-of-the-shell-commands) says.

The guard keeps a skill root under a protected path, because the two skill folders of pi lie under `$HOME` and the agent
folder. So it can keep a skill root under `sessions` or `extensions` of the agent folder. The read deny list still
blocks such a root if the list names it.

The guard has one limit. A later extension can change a call's input after the guard passes it. Pi loads extensions
named with `-e` first. The limit applies to each extension that pi loads after the guard.

A task subagent measured facts 1–11 on 2026-11-07 with pi 1.1.0 on Linux. Each run used a new scratch folder, a scratch
home folder and an empty `PI_CODING_AGENT_DIR`. Each run set `PI_TELEMETRY=0` and used `-p --mode json --offline`, a
faux provider and no real model.

1. Pi loaded these built-in extensions by default: `builtin:llama.cpp`, `builtin:mcp`, `builtin:codemode` and
   `builtin:tool-search`. The commands `llama` and `mcp` came from `builtin:llama.cpp` and `builtin:mcp`. The tools
   `codemode` and `tool_search` came from `builtin:codemode` and `builtin:tool-search`. An unknown built-in extension
   made pi exit with code 1. The tools `codemode` and `tool_search` reported source `builtin`.
2. A `-builtin:<name>` entry in the extensions list of the agent configuration stopped each of those built-in extensions
   from loading.
3. `--no-mcp` stopped `builtin:mcp`, including when the command also named `-e builtin:mcp`.
4. Built-in tools reported source `builtin` and paths `builtin:<tool name>`. Tools from a file named with `-e` reported
   source `cli` and that file's absolute path. No built-in extension tool shared a built-in tool's name. By default, pi
   enabled `read`, `bash`, `edit` and `write`. The tools `grep`, `find` and `ls` needed `--tools`.
5. A tool from an extension named with `-e` replaced the built-in `read`. `pi.getAllTools()` reported the source of the
   replacement tool, and that tool ran.
6. A factory error made pi exit with code 1 before the faux provider received a request. The error text appeared on
   stderr, so factory errors must not include limits-file values.
7. The factory saw `--tasker-guard-limits` and its path as separate `process.argv` entries. The
   `--tasker-guard-limits=<path>` form was one entry and failed validation. `pi.getFlag()` had no value during factory
   load; `session_start` had the path.
8. A `before_agent_start` event gave each skill's `filePath`, `baseDir` and `sourceInfo`.
9. Pi dropped one leading `@`: `@at.txt` opened `at.txt`, and `@@at.txt` opened `@at.txt`. It expanded `~` and `~/`. It
   converted lowercase `file://` paths and decoded `%20`. `file://localhost` worked.

   A file URL with another host failed. Pi treated uppercase `FILE://` as a relative path. It changed U+00A0, U+202F and
   U+3000 to plain spaces. A file with U+00A0 in its name did not open from a path with U+00A0.

   For a missing `read` path, pi tried the narrow no-break space in ` AM.` and ` PM.` matches, NFD, right apostrophes,
   and NFD with right apostrophes. The case of `AM` or `PM` stayed the same, and pi did not try NFC. `read` without a
   path failed before the guard event. `grep`, `find` and `ls` without a path used the worktree.

10. The project held `.pi/extensions/probe.ts` and `.pi` configuration entries `../pe.ts`, `+builtin:mcp` and package
    `../pkg`. The user configuration disabled `builtin:mcp`. Under `--no-approve`, nothing from the project loaded, and
    `builtin:mcp` stayed off. With `--approve`, the three project extensions ran and `builtin:mcp` loaded. An earlier
    try used `./pe.ts` and `./pkg`; they resolved against `.pi` and did not load.
11. A built extension loaded with `-e` imported a relative module from a scratch built-file layout and `node:fs`. Pi ran
    its factory, and the imported function returned its value. Pi exited with code 0. This measure did not use tasker's
    actual `dist/` folder.

The reasons for the guard rules:

- An extension can register a tool with the name of a built-in tool, and it can do this during a run. So the guard
  extension finds the source of the tool again on each call.
- `--no-mcp` turns off the built-in MCP support of `pi`, so no server of `mcp.json` connects. Such a server can start a
  process outside the limits of tasker.
- For a missing `read` path, `pi` opens a variant of the path. So the guard extension tests each variant.
- `pi` changes a Unicode space to a plain space, so the text of the path and the opened file can disagree.
- A write through a dangling symbolic link makes a file where the link points.
- The guard extension reads `process.argv`, because `pi` gives the value of an extension flag only after the load.
- `/proc` shows the environment, the command line and the open files of the `pi` process and of the other processes of
  the user. The read deny list cannot name each such path.

### The precheck of extensions

The keys of each source and the exact-match rule are in [`trustedExtensions`](../../config.md#assistant). The trust list
of a continued session follows [New and continued sessions](#new-and-continued-sessions).

An `extensions` entry that starts with `-` or `!` gives no key. Only `-builtin:<name>` removes a removable built-in key.
A `builtin:<name>` or `+builtin:<name>` entry keeps its key, also when the list has `-builtin:<name>`. A missing
`settings.json` or `extensions/` folder gives no entry.

The precheck refuses when it cannot find a real path of the agent folder or worktree. It refuses an agent folder whose
real path is in the worktree. It also refuses an unreadable or invalid `settings.json`, invalid `extensions` or
`packages`, or an extensions folder it cannot list. [The code](../../../src/assistant/pi/extensions.ts) gives the text
and order of each reason.

A user extension loads after the guard extension. Its `tool_call` handler runs after the handler of
[the guard extension](#the-guard-extension). `--no-approve` covers only the resources of the worktree, not the
extensions of the agent folder.

An unreadable source can still hold an extension that `pi` loads. A parse error can quote a secret of the file. An exact
match cannot trust more than the user named. A removed entry of the configuration must not break a session that is under
way.

The precheck masks the user part of a URL when it prints a key. The URL of a package source can hold a token. The column
`sessions.trusted_extensions` stores each key unmasked. The same text already stands in the `settings.json` of pi, which
a run can read.

A built-in extension runs code in the `pi` process, as a user extension does. For example, a script of `codemode` calls
the other tools of `pi`. It also runs "non-LLM models, such as classifiers and image models", as `docs/codemode.md` of
`pi` says. So a built-in extension needs trust too.

The precheck must find too many extensions, never too few. So each entry of the folder `extensions/` counts. Each run
gets `--no-mcp`, so the list has no default key `builtin:mcp`. The entry `-builtin:<name>` removes a key only where
[the guard-extension measure](#the-guard-extension) records that it stops that built-in extension.

An agent folder in the worktree holds files that come from the repo, and a run in the execute role can change them. The
extension precheck rejects such a folder.

### The check of the shell commands

The `--tools` list of pi names whole tools. It cannot exclude one Bash command, so the guard checks each trusted Bash
call. The check must block too much and never too little. Its bar is at least the bar of the deny rule
`Bash(git push:*)` of Claude Code.

Denied command entries have two forms: one word, or `git` plus one word. Each word uses letters, digits, `.`, `_`, `+`
or `-`; it cannot start with `-`. With `bash` enabled, tasker rejects other entries and reports their values in the
`guardLimits()` error. The pi extension reports only `deniedCommands`. See the
[entry rules](../../../src/assistant/pi/denied-command-entry.ts).

The check removes quotes and escapes before it compares words. One-word entries match a command basename. A `git <word>`
entry matches its subcommand or a `git-<word>` program. Matches take priority over causes, and the first matching entry
wins. See the [command check](../../../src/assistant/pi/bash-command-check.ts).

The parser accepts a safe Bash subset. It supports simple commands with assignment words and redirections. It also
supports lists, pipelines, `!`, `time`, `time -p`, `coproc`, subshells, brace groups and function definitions. Compound
commands include `if`, `while`, `until`, `for`, `select`, `case`, `[[ ]]` and `(( ))`. The
[parser](../../../src/assistant/pi/bash-command-parse.ts) lists the supported syntax.

The scanner reads command and process substitutions, backticks, parameter expansions and arithmetic expansions. It scans
redirection targets, here-strings and unquoted here-document bodies. Plain body text stays data. Quoted here-document
bodies stay literal. Unsupported or uncertain syntax blocks the whole call with the parse cause.

The supported shells are `bash`, `sh`, `zsh`, `ksh`, `dash`, `rbash`, `ash`, `mksh`, `yash` and `fish`. The check
follows their `-c` command strings. For `zsh`, `ksh`, `mksh`, `yash` and `fish`, it accepts only short option letters
`c`, `l`, `i`, `e` and `x`. It recognizes `-o`, `-O`, `+o` and `+O` with a value.

The shell tables list the allowed short option letters. It recognizes common long options such as `--login`, `--posix`
and `--version`. An unknown option blocks the call. The Bash reader consumes `--rcfile` and `--init-file` values before
it reads a script operand.

The check blocks `-s`, `-`, shells with no script or command string, and shell input redirections. It also blocks hidden
operands under `/dev` or `/proc`, or operands with a `..` path part. A `source` or `.` call blocks when it has no
operand, or when its operand is dynamic or names hidden input. It also blocks when its input comes from a redirection or
pipeline. The check does not read a static source path.

The check reparses each suffix of later words for `eval`, `watch` and `sudo`. It also reparses later words and
`--name=value` parts for `env`, `flock`, `su`, `script` and `trap`. `env` also rereads values after `-S` and
`--split-string`. `flock`, `su` and `script` also reread values after `-c` and `--command`. `mapfile` and `readarray`
reread the `-C` or `--callback` value.

Each re-read adds a depth level, up to eight. A command substitution does not add depth.

The command wrappers are `env`, `nice`, `timeout`, `watch`, `nohup`, `command`, `stdbuf`, `sudo`, `exec`, `doas`,
`setsid`, `ionice`, `chrt`, `taskset`, `flock` and `busybox`. The check follows their command words. It blocks an
expansion in any later word because an option can move the command. It also scans the command after `time` and
`builtin`. The check scans `xargs` input separately.

A word that contains `BASH_CMDS`, `BASH_ALIASES` or `expand_aliases` causes a binding block. Assignments to `BASH_ENV`
and `ENV` cause the same block in supported assignment positions. Commands that can bind or replay a command name also
block.

An `xargs` call gets an input cause in most cases. No cause applies when it has no command, so `xargs` uses its default
`echo`. No cause applies when its command is `ls` or `echo`, or it uses `--version`, `--help` or `--show-limits`. Before
a listed command, it accepts only `-0`, `--null`, `-r` and `--no-run-if-empty`.

Git rules apply only when an entry has the form `git <word>`. The scanner lists the supported global options. An unknown
option blocks the call. `-c`, `--config` and `--config-env` block because a configuration value can run a command line.

The check scans command text from `rebase -x` and `--exec`, `bisect run`, and `submodule foreach`. It also scans
`difftool -x`, `--extcmd` and the `filter-branch` filter options. The check scans program values for `fetch`, `pull`,
`ls-remote`, `archive`, `clone` and `grep`.

Static values of `EDITOR`, `VISUAL`, `PAGER` and `GIT_` names are scanned as command text. This applies before the
command name and to `NAME=value` arguments of `env`, `export`, `declare`, `typeset`, `local` or `readonly`. A dynamic
value blocks with the git-configuration cause. See the [scanner](../../../src/assistant/pi/bash-command-scan.ts).

The check scans every action after `find` options `-exec`, `-execdir`, `-ok` and `-okdir`. It blocks an action that uses
`{}` as its command or has an expansion in an action word.

When the guard cannot read a command with certainty, it blocks the call. Examples include a parse error, a shell that
reads commands from input. They also include a dynamic command name, a command binding, or an array index that can run a
command.

The reasons for the check:

- The `--tools` list of `pi` names whole tools, so it cannot keep one command out of `bash`.
- The guard extension must block too much, never too little. Bash can expand a word into a denied command that the guard
  extension never sees.
- Bash runs the first line of a `-c` string before it finds a syntax error in a later line. As a result, the guard
  extension blocks the whole call for each parse error.
- The guard extension knows the global options of `git` only. For another program, an option can stand between the two
  words of an entry. So tasker refuses a two-word entry for another program.
- Bash expands a word before a program reads it again, so the guard extension cannot know the text of a word with an
  expansion.
- A `-c` key can make git run a command line, for example `alias.*`, `include.path`, `help.autocorrect` and
  `core.fsmonitor`. So each `-c` blocks the call. Word splitting of a value of `-C` can move the subcommand.
- The check keeps no table of the options of each wrapper. As a result, an expansion in any later word of a wrapper
  blocks the call.
- The value of a parameter expansion or of a command substitution among the arguments of `find` can be an action.
- An alias, the history of bash, `BASH_CMDS` and `BASH_ENV` can run a command under a name that the check does not see.
- A test runs under bash each line that the check passes. It shows that bash runs no denied command for such a line.

The known limits. The guard extension reads only the text of the call:

- It does not read a file. So a script file and a file that `source` or `.` reads stay out of its reach.
- It does not follow a program that is not on its lists, for example `python -c`, `node -e`, `make` or `npm run`.
- It does not see a command line that git reads from a git configuration file, for example an alias, a hook or
  `core.fsmonitor`. It also does not see the values of the variables `GIT_CONFIG_PARAMETERS`, `GIT_CONFIG_COUNT`,
  `GIT_CONFIG_KEY_<n>` and `GIT_CONFIG_VALUE_<n>`.
- It does not follow a string that bash runs as code at run time. Examples are a variable that an arithmetic expansion
  reads (`x='a[$(cmd)]'; echo $((x))`), `PS4` with `set -x`, and the `@P` transform.
- The registered `bash` tool does not use the `shellPath` or `shellCommandPrefix` keys of the `settings.json` of pi.
- Layer 2 and layer 3 of the [push guard](version-control.md#push-guard) still hold for `git push`.

### The sandbox

The Bash tool of the execute role runs in this sandbox. When a run has sandbox limits, its `bash` tool runs in
bubblewrap (`bwrap`). Bubblewrap makes the file system read-only, then adds write access only to the worktree, approved
write paths and the temp folder of the start. It hides selected login files and host sockets. The tool runs only on
Linux.

The guard extension registers pi's Bash tool definition only when the limits file has sandbox settings. It uses tasker's
process operations and sets `executionMode: "sequential"`. Pi runs every `tool_call` handler in a message before it runs
any call in that message. Sequential execution means an earlier Bash call ends before a later call's guard check.
Without it, an earlier Bash call could change a link after the guard checked a file call from the same message. The
registered tool reports source `cli` and the absolute path of the guard file. The limits file names that same source and
path. The guard checks the source again for each call. A later handler can change the command, so the process operations
check the final command text again immediately before spawn.

The Bash tool starts `bwrap` directly with an argument list. The host does not read the command through a shell. The
arguments are in this order:

1. `--ro-bind / /` makes the whole file system read-only.
2. `--dev /dev --proc /proc` gives the command a new device folder and process view.
3. `--bind <worktree> <worktree>` lets the command change the worktree.
4. `--bind <write path> <write path>` for each approved write path lets tools such as git write their data.
5. `--bind <temp folder of the start> <temp folder of the start>` gives the command a private place for temp files.
6. `--ro-bind <worktree>/.git <worktree>/.git` keeps the worktree's git link read-only.
7. Hide mounts cover each existing hide path. A folder gets `--tmpfs`; a file, socket or pipe gets a read-only bind of
   `/dev/null`. They come after write mounts, so a parent write mount cannot uncover a hidden path.
8. `--unshare-pid --new-session --die-with-parent --seccomp 3` ends background jobs with the call, disconnects the
   terminal and ends the command if its parent ends. The filter on fd 3 blocks each new Unix socket. See
   [the seccomp filter](#the-seccomp-filter).
9. `--setenv TMPDIR <temp folder of the start> --chdir <call cwd>` sets the temp folder and the call's working folder.
10. `-- <shell> -c <command>` starts `/bin/bash`, or `bash` from the child's `PATH` if `/bin/bash` is absent.

The hide list contains the read deny paths, `herdr` under `XDG_CONFIG_HOME` or `$HOME/.config/herdr`, `SSH_AUTH_SOCK`,
each decoded `path` value from a Unix `DBUS_SESSION_BUS_ADDRESS` entry, `XDG_RUNTIME_DIR`, and `/var/run/docker.sock`.
The runtime and config paths use their absolute lexical paths. The session bus, runtime folder and Docker socket can
give a command access to user services or the host. Each existing hide path is resolved at call time. A missing path or
a dangling link needs no mount. A link is resolved for every part of a bind path because bubblewrap cannot mount on a
symbolic link. A hide path equal to or above the worktree, a write path or the temp folder blocks the call. A hide path
under a write path is allowed and stays hidden. The hide paths come from
[the execute-role read deny list](#the-execute-role); that list includes the Jira login folder of `acli`.

Before pi starts, tasker checks that the architecture of the host has a seccomp filter. If it has none, the run fails
with the reason `the seccomp filter of the sandbox does not support the architecture <arch>`. A `bash` call on such an
architecture is blocked with the same reason, and nothing starts. Then tasker checks that `bwrap` is on the child's
`PATH`, that every D-Bus entry uses the Unix transport and has a `path` key, and that the worktree and write paths
resolve. It rejects other transports because bubblewrap shares the host network and cannot hide abstract or network
sockets. It creates the temp folder of the start, checks that hide paths do not cover write paths, then runs a
ten-second `bwrap` probe with `true` and no hide mounts. A failed check refuses the start. Check errors name an error
code or problem kind, not a path. Every start gets a new folder named with the prefix `tasker-pi-` under the child's
`TMPDIR`, or `/tmp` when unset. The folder is removed after pi's process group ends, including on a failure after
creation but before spawn. A removal failure after spawn leaves the outcome kind unchanged and adds `sandbox_cleanup`
with the error. For pi, that event holds only an error from removal of the temp folder of the start.

The sandbox does not limit network access. The seccomp filter blocks each new Unix socket, also an abstract socket. See
[the seccomp filter](#the-seccomp-filter). A command can still read paths that the hide list does not name. Only the
`bash` tool runs inside bubblewrap; pi, its other tools and its extensions do not. The command can see hide-path names
in `/proc/1/cmdline`, `/proc/self/mountinfo` and host `ps -o args`, but it cannot read the hidden contents. The command
can still read the list of hide paths.

Measures ran on 2026-11-09 on Debian Linux 6.12 with bubblewrap 0.12.0, pi 1.1.0 and git 2.47.3. They made no real model
call. Before the deny rule was added, a sandbox read a fake `acli` login file (`acli-exit=0`), while a fake SSH file was
hidden (`ssh-exit=1`). The measured Jira login folder was `$HOME/.config/acli`; it held nine YAML files with mode 0600
and its folder had mode 0700. The shared deny list now hides that folder from assistant sandboxes. A
sequential-execution probe showed that pi's `read` handler could see a marker left by an earlier Bash call; without
sequential execution it could not see the marker. A scripted probe of pi 1.1.0 loaded Bash with `-e` in a scratch folder
with a faux provider. It reported
`{"path":"<absolute extension path>","source":"cli","scope":"temporary","origin":"top-level"}` for Bash and a built-in
source for `read`. They also showed that a sandboxed `git rebase -i --autosquash main` in a linked worktree printed
`packed-refs.lock` errors but exited 0 and left `CHERRY_PICK_HEAD` in the worktree admin folder.
`git status --porcelain` printed no line, while plain `git status` reported a cherry-pick. `git cherry-pick --quit` did
not remove the file. Moving it out of the writable admin folder worked, and a control rebase outside the sandbox left no
`CHERRY_PICK_HEAD`. This ticket documents the state; a separate issue handles a fix. It adds no clone-root write bind
and no cleanup step.

The following bubblewrap facts were measured on 2026-11-03 on Debian Linux 6.12 with bubblewrap 0.12.0 and git 2.47.3.
Each probe used `--ro-bind / / --dev /dev --proc /proc` and the named flags in a scratch folder.

- A Unix socket in a read-only bind still accepts a connection. An abstract socket also accepts a connection. These
  facts were measured without the seccomp filter.
- `--tmpfs <folder>` hides a folder, and a connection to a socket in it fails with `FileNotFoundError`.
- `--ro-bind /dev/null <socket>` makes a connection fail with `ConnectionRefusedError`. Over a file, a read fails with
  `Permission denied`.
- A hide mount before a parent `--bind` does not stay hidden; the connection works. A hide mount after the bind stays
  hidden.
- `--bind`, `--tmpfs` and `--ro-bind /dev/null` each fail on a symbolic-link destination with
  `bwrap: Can't mount on symlink destination <path>` and exit code 1.
- `--ro-bind /dev/null <missing path>` in the read-only root fails with
  `bwrap: Can't create file <path>: Read-only file system`. The same mount in a write bind exits 0 and leaves an empty
  read-only file on the host. `--tmpfs` on a missing folder in a write bind leaves an empty folder on the host.
- A `--tmpfs` hide of a folder and a `--ro-bind /dev/null` hide of a file inside it work in either order.
- With `--unshare-pid`, `sh -c 'sleep 4242 & echo bg started'` leaves no `sleep` after the call. Without it, `sleep`
  stays.
- With `--die-with-parent`, a `SIGKILL` of the parent of `bwrap` ends the command. Without it, the command stays.
- With `--new-session`, `ps -o pid,sid,tty,comm` shows no terminal (`?`).
- A review probe started `bwrap` with `setsid`, then ran `kill -KILL -<process group>`. With `--die-with-parent`, the
  command and its background job ended. Without it, the inner `bwrap`, Bash and both `sleep` processes stayed.
- `bash -c 'exit 7'` gives exit code 7. `kill -TERM $$` in the command gives exit code 143.
- A probe with `--bind <worktree> <worktree> --tmpfs <hidden> --unshare-pid --new-session --die-with-parent` and
  `/bin/bash -c ...` showed each argument in `/proc/1/cmdline` and each hide path in `/proc/self/mountinfo`. With
  `bwrap --args 3`, the command line no longer showed the paths, but `mountinfo` still listed them.
- `--ro-bind <worktree>/.git <worktree>/.git` after `--bind <worktree> <worktree>` makes a `.git` write fail with
  `Read-only file system`; `rm` and `mv` fail with `Device or resource busy`. A new worktree file can be written.
- A probe used a bare clone and linked worktree. It bound the worktree, `objects/`, `refs/`, `logs/` and the worktree's
  admin folder. `git commit` exited 0 and moved the branch, but printed
  `Unable to create '<clone>/packed-refs.lock': Read-only file system`. Writes to clone `config` and `hooks/x` failed
  with `Read-only file system`.
- `--setenv TMPDIR <folder>` with a bind of that folder makes `mktemp` create its file there.
- In `bwrap ... -- /bin/sh -c '...'`, flags end at `--`. An unknown flag prints `bwrap: Unknown option --bogus` and
  exits 1.

The following pi package facts were read on 2026-11-03 from pi 1.1.0 (`@earendil-works/pi-coding-agent`). No model call
ran.

- `_refreshToolRegistry()` in `dist/core/agent-session.js` adds built-in tools first and extension tools after them. An
  extension tool with a built-in name replaces it. `getAllTools()` reports the extension's `sourceInfo`.
- `dist/core/tools/bash.d.ts` exports `createBashToolDefinition(cwd, options)`. Its
  `options.operations.exec(command, cwd, { onData, signal, timeout, env })` runs each command.
- `createLocalShellOperations()` in `dist/core/tools/bash.js` starts the shell in its own process group and kills its
  tree on abort or timeout. It throws `aborted` after an abort and `timeout:<timeout>` after a timeout. It returns
  `128 + <signal number>` for a signaled shell and 1 for a null exit code with no signal.
- It throws `aborted` for a signal already aborted and an error when the cwd does not exist.
- `createShellToolDefinition()` adds `commandPrefix` before it calls the operations. Only pi's built-in tool gets
  `settings.json` keys.
- `getShellConfig()` in `dist/utils/shell.js` chooses `/bin/bash`, then `bash` on `PATH`, then `sh`.
- `executeToolCallsParallel` in `@earendil-works/pi-agent-core` runs every call's `tool_call` handlers before any call
  runs. Calls run one at a time when `toolExecution` is `"sequential"` or a tool has `executionMode: "sequential"`.
- The extension loader runs handlers in extension load and registration order. A later `tool_call` handler can change a
  call's input.
- The extension loader maps an import of `@earendil-works/pi-coding-agent` in an extension to the package used by the
  running pi.
- `pi --help` lists built-in tools `read`, `bash`, `powershell`, `edit`, `write`, `grep`, `find` and `ls`.
- `shellPath` and `shellCommandPrefix` in `docs/settings.md` apply to pi's built-in shell.

A probe on 2026-11-09 ran pi 1.1.0 with a faux provider (no model call), the built guard extension with sandbox limits,
bubblewrap 0.12.0 and a scratch git repository. It found the contract of the `bash` operations of pi, which pi 1.1.0
expects:

- `onData` takes a `Buffer`. The output accumulator of pi decodes it with a streaming `TextDecoder`. A string made pi
  exit with code 1 and a `TypeError`.
- `exec` resolves `{ exitCode }`, not a number. A number made the tool print `Command exited with code undefined`.
- `timeout` is a number of seconds. pi throws `timeout:<timeout>` with that value. A value used as milliseconds killed a
  command with `timeout: 5` after 5 ms.

With the fixes, the probe gave these results:

- A write in the worktree works. A write outside the write paths fails with `Read-only file system`.
- A read of a path on the hide list fails with `Permission denied`. A connect to a socket behind a link on the hide list
  fails with `ConnectionRefusedError`.
- A background job `sleep 31 &` ends with the call. `git status` works. A command that the guard denies, such as
  `git push`, gets the reason of the guard and does not start.
- `{"command":"sleep 32 & sleep 5","timeout":2}` ended after 2008 ms with `Command timed out after 2 seconds`, and no
  `sleep 32` stayed on the host.
- A command that prints 3000 lines, and one that prints 3000 and 70000 multibyte characters, gave the right counts.
  `TMPDIR` was the temp folder of the start, and `mktemp` made its file there. A command with `exit 7` gave
  `Command exited with code 7`.
- The calls of one message ran one after the other.

The probe made no real model call, and it did not test abort.

Nobody measured these cases:

- A host where `bwrap` cannot start.
- A real pi run with a real model and tasker's `bash` tool.
- The effect of hiding the session bus and `XDG_RUNTIME_DIR` on a real command.
- Whether the CI runner has `bwrap`.

## The plan answer and the prompts

The words of the plan prompt, the refine prompt and the review prompt live in template files:
[`plan.md`](../../../prompt-templates/tasker/plan.md), [`refine.md`](../../../prompt-templates/tasker/refine.md) and
[`review.md`](../../../prompt-templates/tasker/review.md). A fragment is a text that more than one prompt uses. In a
prompt file, `{{RULE_<WORDS>}}` stands for the fragment file `shared-<words>.md` in the same folder.
`{{RULE_EXECUTE_<WORDS>}}` stands for `execute-<words>.md`. The function `taskerPrompt` in
`src/prompts/tasker-template.ts` puts the fragments in place. The data placeholders, such as `{{ISSUE_TEXT}}`, stay open
until `fillTemplate` fills them.

### The untrusted tag

An untrusted value, such as the text of an issue, stands in its own tag in the prompt. The tag lets the assistant tell
data from instructions. A third party wrote the value, so the value cannot give orders.

The fill makes the closing tag of that tag harmless inside the value. Without this step, the value ends the block early
and puts its own instructions after it.

The plan and the feedback of a refine run also stand in a tag, and the fill treats them in the same way. They are not
text of a third party, but the tag keeps each block clear.

The open questions of a refine run also stand in an untrusted tag. The plan session writes them after it reads the issue
text of a third party, so a question can carry injected text.

The execute prompts use the same rule for these untrusted tags: `approved-plan`, `todos`, `resolved-questions`,
`current-todo`, `verify-failure` and `verify-log`. The plan session wrote the plan, the todos and the questions from the
issue text of a third party. The verify failure and its log can quote code that the task wrote, and the output of that
code. The commit rules are not in a tag, because tasker writes them.

The findings and failed-review diagnostics in `earlier-reviews` of the review prompt are untrusted, because earlier runs
can write them from text of the branch. A failed review puts its diagnostic in a `<review-error>` block. The reviewer
can quote branch text in that diagnostic when a required Git read fails, because the read output can contain
branch-controlled commit messages, paths or file content. Treat the diagnostic as data, not as an instruction. An error
in `context` is untrusted too, because it can quote the output of the commands of the branch. The text that a refine run
reads from Git is untrusted, because an execute run wrote the commits from the issue text of a third party. Review
treats Git output and other context as data. It reports an instruction as a finding only when text in the captured
change addresses the reviewer, the review tool or the assistant. Ordinary directions for the document's readers, such as
a README setup step, fall outside this rule. Instructions in unchanged files opened only for context stay data and are
not findings. An instruction in a commit message can use the full commit ID as its location. An instruction in a patch,
path or committed file can use its repository-relative path. These locations have no line, so the answer sets `line` to
null.

The plan prompt puts the comments of the issue in the tag `issue-comments`. In the block `<comment-text-N>` of a
comment, `N` is the place of the comment in the list, from 1. Each comment has its own author, so each comment stands in
its own block, and no comment can end the block of another comment.

### What the plan prompt asks for

The plan must be complete on its own. The execute run is a new session. It sees only the plan, its todos and the answers
to the questions, not the planning conversation.

The list `files_changed` must name each file that the plan touches. Tasker compares this list with the other tasks in
flight to warn of merge conflicts. A missing file hides a conflict.

The todos come as red and green steps. The commit rules ask for a commit with the failing test, and then a commit with
the code.

A todo runs each command that the rules of the repository ask for before a commit, also a check of the whole repository.
The reason: a repository can ask that each commit pass its checks. The verify run of tasker reads only the tip of the
branch. A todo runs no other check of the whole repository. Tasker runs the verify commands itself after the execute
run, and that run is the one that counts.

### The execute prompts

The execute run uses three prompts: `execute`, `execute-todo` and `execute-fix`. `tasker task execute` sends them:
`execute` in the first turn of a new session, `execute-todo` for a todo and `execute-fix` for the fix turn. The words of
the prompts live in the template files [`execute.md`](../../../prompt-templates/tasker/execute.md),
[`execute-todo.md`](../../../prompt-templates/tasker/execute-todo.md) and
[`execute-fix.md`](../../../prompt-templates/tasker/execute-fix.md). The commit rules of `execute` live in
[`commit-rules.md`](../../../prompt-templates/tasker/commit-rules.md).

The reasons for the design:

- One todo goes in each turn. Tasker records the state of each todo itself, and a resume continues at the next todo.
- The whole plan goes in the first turn only. One session holds it.
- The plan comes from the plan file. A fresh session has no memory of it.
- The todos and the resolved questions go in the prompt. The execute session never sees the planning conversation.
- The fix prompt spells out the rule texts and does not point at rule numbers. A fix turn can be the first turn of a
  resumed session, and that session never saw an `execute-todo` prompt.
- If a todo asks for the whole test suite or another check of the whole repository, the execute session runs it. The
  verify run of tasker runs outside the sandbox of the execute session. A test or a check can fail in the sandbox for a
  reason other than the change. It can also fail because of the change. So the execute session finds the cause before
  the commit, and it fixes a failure that the change causes. For another failure, it goes on, also against the pass
  condition of the todo.

The turn result is a strict object: `result` is `done` or `blocked`, and `reason` is a text or null. An extra key or an
unknown value is no result, and it is never read as `done`. The read of a result never throws. A `blocked` result with a
null or blank reason gets a fixed reason.

The todos run in the order of their dependencies. The plan check refuses a dependency cycle, so a new plan holds none. A
stored revision from before this check can hold a cycle, and for such a revision the function `orderTodos` throws. A
dependency on an id that no todo has holds nothing back, because the plan check already reports it.

### The refine prompt

Tasker reads the plan back from its plan file. As a result, the revision does not depend on how much of a long session
the assistant still remembers.

The context block says why the user asks for a revision and what tasker knows about the work. One template serves each
state, because each refine fills both blocks. The context holds one plain line, the open findings of a review, the
feedback line from the user about the committed work, or the origin and error of a failure. For reopen, it says that the
user reopened accepted work with feedback and needs a new complete plan revision. The feedback holds the words of the
user or `None.`.

The prompt holds no commit text and no diff. It gives the full commit IDs of the base and of the branch tip, so the
prompt size does not depend on the diff. An execute run is a separate session, so the refine session has not seen the
commits. The refine run reads the commits of the captured range itself.
[The review prompt](#the-review-prompt-and-the-findings-answer) gives the Git read steps, and this section does not
repeat them. Their work is done, and the revision plans only the work that is still needed. A failed read or an unread
page becomes an entry in `questions`, and the run still returns a complete revision.

Tasker sets `readRange` for the refine run, not `reviewRange`. A review range closes the shell network of Claude Code
and Codex, and it fixes the tool list of Claude Code. The refine run needs its shell, so it gets no review range. Under
pi, `readRange` gives the run the scoped `review_git` tool for the captured range, and no shell.

The answer is a complete revision, never a list of changes. A change list leaves the execute run with only part of the
plan. The list `files_changed` covers the whole revision, for the same reason as in "What the plan prompt asks for".

The open questions keep their ids across rounds. As a result, an answered question drops out, and an open question stays
trackable.

The prompts share their common rules in the fragment files `prompt-templates/tasker/shared-*.md`, for example the data
sentence of each block. The turn prompts of the execute run also share their text in the fragment files that the
placeholders `{{RULE_EXECUTE_<WORDS>}}` name. As a result, one change updates each of them.

### The review prompt and the findings answer

The review run is read-only, because the user decides each change.

The reasons for the design:

- The answer has no `questions` key, because nobody answers during the run. An open point becomes a finding.
- The earlier reviews go in the prompt. As a result, the review does not report a finding again that the user declined,
  and the user does not dismiss the same finding twice.
- The prompt holds the captured base and tip IDs, not the patch. Before the review starts, tasker checks that both IDs
  name commits without replacement refs. The review session uses Git reads in Claude Code and Codex, or the scoped
  `review_git` tool in Pi, to read the commit list, net diff, commit patches and committed files at the captured tip.
  The four evidence reads use Git's `--no-replace-objects` global option. Replacement refs therefore cannot substitute
  different objects for the captured IDs. This keeps prompt size independent of patch and commit message size. Ordinary
  file tools can read worktree files, including uncommitted changes, so the reviewer uses the captured tree for evidence
  and line numbers. For a defect caused by a deletion, the reviewer cites the deleted path with `line` set to null, or
  the unchanged line at the captured tip that imports the deleted code.
- The required evidence is the commit list, net diff and patch for each listed commit. A successful empty commit list
  completes the read. If a required read still fails after the reviewer tries smaller parts, or any output page remains
  unread, the reviewer returns a nonempty error that names the failed read or page and returns no findings. A failed
  optional file lookup, such as checking whether a removed module is absent, does not set the error; the reviewer can
  continue with valid findings.
- Claude Code and Codex can read a large Git result in byte slices with the rule 5 Bash recipe. Each page runs the same
  Git read, advances the byte offset after a full page, and drains the remaining output so the Git process can finish.
  The reviewer continues until a short or empty page. Pi's `review_git` tool pages the result by character offset.
- The captured IDs select the commits. Local Git configuration such as `diff.ignoreSubmodules`, replacement refs, grafts
  and attributes can affect how Git renders a range. Tasker's review evidence reads already disable replacement refs
  with `--no-replace-objects`, so those refs cannot substitute objects for the captured IDs. An uncommitted
  `.gitattributes` file or `.git/info/attributes` can mark a changed file as binary, so the diff shows a binary notice
  instead of its changed lines.
- The prompt spells out the four simplify checks, so that they run the same under every assistant.

The schema does not restrict the value of `category`, so a run with another word does not fail. The schema lists each
key of a finding in `required`, and `line` and `category` take null, because Codex refuses a schema with an optional
key. The review answer also requires `error`, which takes null or nonempty text. A non-null error means the reviewer
could not complete required evidence or read an output page, and the answer must then have no findings. A failed
optional file lookup does not set the error, so it can leave valid findings in the answer. The answer tests reject a
blank error and an error with findings. The turn schema does the same for `reason`.

Each command that prints findings uses the same text form.

### The prompt version and the archive

Each step records the version of its prompt. The archive keeps each version. As a result, a prompt can change at any
time, and the history of earlier tasks stays exact. The version is the hash of the prompt text with each fragment in
place and the data placeholders not filled, and the archive file holds that text.

The same version always has the same text. For this reason, a file that already exists counts as a success when the
archive writes a version. The archive writes a temp file and links it into place. As a result, a cut write never leaves
a partial version file, and a file that exists is always complete.

A prompt name never holds `@`. As a result, a name never looks like a version.

### The checks after the run

The checks after the run are plain code after a successful parse of the schema. They are not zod refinements, because a
zod refinement still runs after some issues of the schema ([code-conventions.md](code-conventions.md#zod)). As a result,
a refinement breaks the rule that a failed schema stops the checks.

### The JSON Schema

The JSON Schema for `claude` comes from the zod schema, so the rules of the shape have one home. The program `claude`
refuses a schema that holds `$schema`, so tasker removes that key.
