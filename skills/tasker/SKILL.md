---
name: tasker
description: Use when you run tasker, the command-line tool that drives an AI coding assistant through an issue. An index of the tasker commands. `tasker task <name> --help` gives task options, and one reference file for each phase gives output and errors.
argument-hint: <command> [arguments]
---

# tasker

tasker takes an issue from an issue tracker and drives an AI coding assistant through plan, build, verify, review, and
merge.

## Run a command

The command line of the user: `tasker $ARGUMENTS`

If this line still shows the `$` sign and the word `ARGUMENTS` after `tasker`, it is an unfilled command line. The
assistant did not fill in the command line. Then follow these rules:

1. Do not run the line as it is.
2. Take the command line of the user from the request of the user. It is the text that follows the name of the skill.
   The list "The command line in each assistant" gives the form of the request.
3. If the request holds no text after the name of the skill, the skill is a reference only. Then the rest of the skill
   applies.
4. If the command line of the user is not empty, the other rules of this section apply.

The command line in each assistant:

- Claude Code: the request is `/tasker <command line>`. The folder of `skillsDirs` is `$HOME/.claude/skills`. Claude
  Code fills in the placeholder.
- Codex: the request is `$tasker <command line>`. The folder of `skillsDirs` is `$HOME/.agents/skills`.
- pi: the request is `/skill:tasker <command line>`. The folder of `skillsDirs` is `$HOME/.agents/skills`.

### Start a spec planner

Before the ordinary command rules below, check whether the first whitespace-delimited word of the command line is
exactly `planner`. Use this route for `/tasker <command line>`, `$tasker <command line>`, and
`/skill:tasker <command line>`. For every other command line, use the ordinary rules below.

Apply the session's existing authority before you run a command:

- An orchestrator does not run the command. It reports the command rule.
- A question session does not run the command. It sends the request to its pane owner.
- A listed subagent does not run the command. It reports that the command is missing from its allowed list.
- In tasker's plan, execute and review sessions, follow the limits for the current assistant provider. Claude Code
  cannot read tasker's configuration from its shell. Codex and pi follow their own limits.
- A role-free session that works with the user can take the request.

For an allowed request, read no file and run no command before the one command below. Do not run a herdr command,
`tasker task show`, or another command first.

Build the command from the words after `planner`:

1. Split the text at the first whitespace-delimited word that starts with `--`. The text before that word is the initial
   name. Trim spaces from both ends. If the name has more than one character and starts and ends with the same single
   quote or double quote, remove one pair of quotes. Keep the text inside the quotes unchanged. If the resulting name is
   empty, leave out the name argument.
2. Split the remaining text into whitespace-delimited words. Keep their order. This includes `--`, unknown flags,
   repeated flags and flags with missing values. Supported options include `--repo <key>`, `--repo=<key>`,
   `--report-to <pane id>`, `--report-to=<pane id>`, `--points <file>`, `--points=<file>`, `--subagents <json>` and
   `--subagents=<json>`.

   The JSON of `--subagents` is an exception to the split. The JSON of `--subagents` is one argument, from the first `{`
   to the matching `}`, also with spaces in it. A brace inside a JSON string does not count. If one pair of single
   quotes or double quotes stands around the JSON, remove this pair. Do not change the text of the JSON. If there is no
   matching `}`, split the text at white space as usual. In the form `--subagents=<json>`, the option and its JSON are
   one argument.

3. Run one shell command. Start it with `tasker spec-planner start --no-session`. Add the initial name as one argument
   when it is present. Then add each remaining word and the JSON of `--subagents` as one argument each.
4. Quote every argument as literal shell text. Do not use shell substitution, variables or extra tasker flags. For a
   literal apostrophe, use adjacent quoted parts, for example `'Say '"'"'hi'"'"''.

Accept the result as a real start only when the exit code is 0 and stdout contains exactly one fenced `json` block. The
block must parse as a JSON object with `repo_key` and `milestone_slug`. For every other result, report the exit code,
stdout and stderr as printed. Keep the current role.

After a real start, report the exit code and stderr. Use all of stdout as the start prompt. Follow that prompt for role
work. At each subagent start, follow the field `subagent_overrides` of the prompt, as
[The overrides of a start](../../docs/sessions.md#the-overrides-of-a-start) says. Do not run an ordinary next command,
including `tasker task show`, even when the prompt has a `next:` line or the user opted in to chaining. Keep the actual
session's name, provider, model and effort. Use `repo_key` and `milestone_slug` from the prompt for the spec planner
identity. The [session identity rules](../../docs/sessions.md#the-read-of-the-own-name) and
[question file rules](../../docs/dev/question-pane/question-pane.md#the-question-file) give the derived name and paths.

Examples of the argument handling:

- `planner M32 — Initial Planner --repo codeguru42/tasker` passes the full name as one argument, then the repo option.
- `planner "M32 — Initial Planner"` and `planner 'M32 — Initial Planner'` pass the name without one outer quote pair.
- `planner Say "hi" \ now` passes the whole name as one argument. A dollar sign or apostrophe in a name stays literal.
- `planner M33 — Next --report-to=w11:pG` passes the name and the equals-form option as separate arguments.
- `planner M33 — Next --subagents {"write": {"model": "opus", "effort": "high"}} --report-to w11:pG` passes the name,
  `--subagents`, the whole JSON object as one argument, and then the option `--report-to` with its value.
- `planner` and `planner --repo codeguru42/tasker` omit the name and let Commander report its missing-argument error.
- `planner --help` and `planner -h` pass the help flag. Help prints and the current role stays the same.
- `planner --` passes the delimiter. `planner M33 — Next -- --new-tab` keeps the delimiter and extra word for Commander.
- A final `--report-to`, an unknown `--bogus` and repeated `--repo` options pass through unchanged. Commander reports
  errors or uses the last repo value.
- `planner M33 — Next --new-tab` still puts `--no-session` first. The prompt-only option prevents a session launch.

### Run an ordinary command

If the command line of the user is not empty, follow these rules:

1. Run `tasker` with the command line exactly as the user typed it, in one shell call. Do not add, remove, quote or
   change a word.
2. Run no other command and read no file before the run. Examples: no `tasker task status`, no `tasker doctor`, no
   `tasker task <name> --help`, no `git` command. The reason: the user gives the exact command, and a read before the
   run can change what the assistant runs.
3. A command can run longer than the time limit of the shell tool. If so, run it in the background. Then wait for its
   end. Do not poll its output.
4. After the run, give the user the exit code, and stdout and stderr as tasker printed them. Do not shorten an error.
5. Do not run a next command. The output can name one, for example in a `next:` line. Give that command to the user.

   The user can opt in to the next commands. The opt-in is an explicit word of the user. It can be in the current
   request or in a standing instruction, for example a memory note or `CLAUDE.md`. With the opt-in, run the next tasker
   command. After the first command succeeds, run `tasker task show <issue>` in a separate shell call. Read its `next:`
   line, then run that command in another shell call. After each successful task command, repeat the `tasker task show`
   call. Rule 2 applies before the user's first command. Each later task call has the form
   `tasker task <command> <issue key>`. In Codex, [quote a GitHub issue key](#quote-a-github-issue-key-in-codex) in each
   such call. The first command of the user can have the option `--repo`, as `--repo <key>` or as `--repo=<key>`. Keep
   that option and its value in every later call, also in `tasker task show`. Add no other option. Never choose from
   `also:`.

   Stop if any of these conditions apply:

   - Stop when a command exits with a code other than 0, including a `tasker task show` call.
   - Stop when the user's command takes no issue key or is a read-only show command.
   - Stop when `tasker task show` prints no `next:` line.
   - Stop when the next command is `tasker task approve-credits`.
   - Stop when the next step needs the user's own content.

   A `commands:` line gives choices and has no `next:` line. At each stop, report the `next:` or `commands:` line if
   tasker printed one. Report each call's exit code, stdout, and stderr, including each `tasker task show` call.

For the command line of the user, these rules win over the rule "Use only the commands that this skill lists" of
[Rules](#rules). tasker itself reports an unknown command.

If the command line of the user is empty, the skill is a reference only. Then the rest of the skill applies.

## Rules

- Use only the commands that this skill lists, and the options that help prints. If a command or an option is in neither
  source, do not run it.
- Run `tasker help <command>` or `tasker <command> --help` for root command options.
- Run `tasker help task`, `tasker task --help`, or `tasker task <name> --help` for task command options.

## Global options

- `tasker --help` (`-h`): prints the usage, the options, and the commands.
- `tasker --version` (`-V`): prints the version.

A global option counts only before the command name. `--version` prints the version only when it comes before a command.
After a command, it is an option of that command.

## Configuration

tasker reads one configuration file. It reads `$TASKER_CONFIG`. If that is not set, it reads
`$XDG_CONFIG_HOME/tasker/config.json`. If that is not set, it reads `$HOME/.config/tasker/config.json`.

Run `tasker show-config-schema` to find configuration keys, types, accepted values, defaults and descriptions. Do not
read `docs/config.md` or installed tasker package code to find these details.

## Issue keys

An issue key names one issue in an issue tracker. The provider of the repo (`issueTracker.provider`) selects the form of
the key. tasker does not guess the provider from the shape of a key.

- GitHub: `owner/repo#N`, for example `codeguru42/tasker#8`.
- Jira: `PROJ-N`, for example `PROJ-123`.
- Jira with a site: `<site>/browse/PROJ-N`, for example `example.atlassian.net/browse/PROJ-123`.

N is a positive whole number. The Jira project key (`PROJ`) is in upper case, and it can hold `_`, for example `A_B-3`.
The site is a bare host name, with no `https://` in front, and it can have any case. tasker stores the bare key
`PROJ-N`, also for a key with a site.

A key that does not match the form of its provider is an error. The error names the key.

### Quote a GitHub issue key in Codex

In Codex, put single quotes around the full GitHub issue key in each `tasker` shell command that you build. The quotes
mark the `#` as part of the key. The rule covers a key after the command name and a key in an option value:

- `tasker task show 'codeguru42/tasker#81'`
- `tasker task status --issue='codeguru42/tasker#81'`

If the user opted in to follow-up commands, the rule also covers each follow-up command. Run an exact command line of
the user as typed, as rule 1 of [Run an ordinary command](#run-an-ordinary-command) says. Also follow the plain-form
rules and the approval rules for the commands and sessions that they cover.

## Shared errors

For each of these errors, the command exits with code 1 and prints the error on stderr, unless the item says stdout. A
reference file names a shared error only when the command handles it in a different way.

- The issue key does not resolve.
- The task is in a state that the command does not accept. The error is
  `the task of <issue key> is in <state>; tasker task <command> needs <states>`. For a state with a primary command, a
  sentence follows: `next: tasker task <primary> <issue key> (also: tasker task <other> <issue key>, ...)`. For a state
  with no primary command, this sentence follows:
  `commands: tasker task <a> <issue key>, tasker task <b> <issue key>, ...`. For `finished` and `cancelled`, no sentence
  follows. [The commands of each state](../../docs/statemachine.md#the-commands-of-each-state) gives the table.
- The issue has no task. The error names the issue and the repo.
- The configuration is missing or invalid.
- Another command holds the task lock of the issue. The error says that the lock is busy. Wait until it ends.
- Another command holds the clone for more than 5 minutes. The error says that the lock is busy. Run the command again.
- The prompt cannot be archived. Fix the cause, then run the command again. The task keeps its state.
- A quota limit stops the run. The task goes to the state `quota_blocked`. The command prints the reset time on stdout.
  Run `tasker task resume <issue>` to continue the task, or `tasker task abort <issue>` to leave the state. If the stop
  is at the overage boundary and names a quota window, you can also run `tasker task approve-credits <issue>` (see
  [the reference](references/recovery.md#tasker-task-approve-credits)).
- A signal that tasker passes to the run of the assistant (for example a Ctrl-C) stops the run. The task goes to the
  state `interrupted`. The command prints
  `<phase> interrupted by <signal>; run tasker task resume <issue key> to continue` on stdout. Run
  `tasker task resume <issue>` to continue the task. A quota stop that the events show wins over the signal.
- The quota pause: under `overagePolicy: "ask"`, the use of the quota window reaches `quotaApprovalThreshold`. The run
  ends first (for `tasker task execute`, the turn ends first). Then the task goes to the state
  `awaiting_quota_approval`. The command prints the use of the quota window and its reset time on stdout, or says that
  the reset time is unknown. Run `tasker task approve-credits <issue>` to approve paid usage in that window and continue
  the task (see [the reference](references/recovery.md#tasker-task-approve-credits)), or run `tasker task abort <issue>`
  to leave the state.
- An unexpected error occurs after the run has started. The task goes to the state `failed`. The error is
  `<step> failed: <error>`. The step is `planning`, `refining`, `executing`, `verifying` or `reviewing`.

### A dead run

A run is dead when the task is in a spawning state and its tasker process is gone. The next command that reads the task
moves it to `interrupted`. `tasker task status` does this for each task in a spawning state. The command prints this
line on stderr before its own output: `note: the run of <issue key> died in <state>; the task is now interrupted`. If
the child of the run still ran, a second line follows: `note: stopped the process group <pid> of the dead run`, or
`note: cannot stop the process group <pid> of the dead run: <error>`. After a failed stop, the task stays in
`interrupted`. Then the command goes on with the task in `interrupted`. A command that does not accept `interrupted`
prints the error of the item [The task is in a state that the command does not accept](#shared-errors).

### Override options

The options `--provider`, `--model`, `--effort` and `--config` change the values of the new assistant session of one
run. The commands `plan`, `execute`, `review`, `retry`, `resume` and `approve-credits` of `tasker task` take them. The
options apply only to a run that starts a new session. They do not change the configuration file. A later new session
uses the values of the configuration again, unless you give the options again. The reference of each command says which
of its runs start a new session.

The commands `tasker orchestrator start`, `tasker orchestrator handoff`, `tasker ticket-planner start`,
`tasker ticket-planner handoff` and `tasker spec-planner start` take `--provider`, `--model`, `--effort`, `--config` and
`--subagents`. These options change the values of the new session of a role.
[The override options](references/ticket-planner.md#the-override-options) gives their rules and their errors, and it
says how long a value holds. The reference of each command gives its own rules. The rest of this section is about
`tasker task`.

The values are `claude`, `pi` or `codex` for `--provider`, and `low`, `medium` or `high` for `--effort`. The value of
`--config` is a JSON object with keys of the `config` of the role:

- If the provider stays the same, the keys go on top of the `config` of the role. A key with the value `null` goes away.
- If the provider changes, the keys are the whole new `config`. If the role has a `config` that the new provider does
  not accept, give `--config '{}'` to start with no keys.
- If the provider changes to `pi`, give the whole list of extensions as `trustedExtensions` in `--config`.

Each of these errors stops the command with exit code 1:

- `--config` holds no JSON: `--config is not valid JSON: <error>`.
- `--config` holds JSON that is not an object: `--config must be a JSON object`.
- The values do not fit together:
  `tasker task <command> cannot use <options>: the resulting values of the role <role> are not valid:`. One line for
  each problem follows, in the form `  - <problem>`.
- The run continues a session:
  `tasker task <command> cannot use <options>: the run continues the <plan or execute> session of <issue key>`. Run the
  command again without the options.
- The next command runs no assistant:
  `tasker task <command> cannot use <options>: the next command, tasker task <next>, runs no assistant session`. Run the
  command again without the options.
- No command runs after the move of the task:
  `tasker task <command> cannot use <options>: the run starts no assistant session`. Run the command again without the
  options.

`<options>` lists each option that you gave, for example `--model, --effort`. After each of these errors, the task keeps
its state and its sessions. The one exception is [a dead run](#a-dead-run): the task moves to `interrupted` first. An
error of the first two items comes before that move, so the task then keeps its state too.

### The number rule

The value of `--version`, `--run`, `--command` and `--review` must be a whole number of 1 or more, with no sign and no
leading zero. Without `--version`, `--run` or `--review`, the command uses the newest item. A bad value gives the error
`--<option> must be a whole number of 1 or more: <value>`.

### The task of a show command

The commands `show`, `show-bootstrap`, `show-events`, `show-plan`, `show-questions`, `show-verify` and `show-review` use
the active task of the issue. If the issue has no active task, they use the newest task.

## States

Task commands use a task state. Each task command entry names the state that it needs.
[docs/statemachine.md](../../docs/statemachine.md) gives the states and the edges. `tasker task show` and
`tasker task status` print the commands of the state of a task.
[The commands of each state](../../docs/statemachine.md#the-commands-of-each-state) gives the table.

## Commands

### `tasker task`

Lists the task commands and views. See [the reference](references/inspect.md#tasker-task).

### `tasker show-config`

Prints the configuration as JSON, with the defaults filled in, and needs no task. See
[the reference](references/setup.md#tasker-show-config).

### `tasker show-config-schema`

Prints the configuration schema as JSON and needs no task. See
[the reference](references/setup.md#tasker-show-config-schema).

### `tasker show-quota`

Prints the last quota event of each repo as JSON, and needs no task. See
[the reference](references/inspect.md#tasker-show-quota).

### `tasker doctor`

Makes sure that the configuration, the data root, git, `gh`, `acli`, `claude`, `codex`, `pi` and the accounts work, and
needs no task. The command also prints the version of tasker. See [the reference](references/setup.md#tasker-doctor).

### `tasker install-skills`

Copies the skills of the installed tasker into each folder of `skillsDirs`, and needs no task. See
[the reference](references/setup.md#tasker-install-skills).

### `tasker spec-planner`

Start a new spec planner with `tasker spec-planner start`. End its work with `tasker spec-planner end`. The end makes
sure that the handoff is complete, records the end and closes the tab. For a spec planner that the user gave up,
`--force` skips the checks. [Override options](#override-options) change the values of one start. See
[the reference](references/spec-planner.md#tasker-spec-planner).

### `tasker spec-planner approve`

Records approval for a running spec planner. See
[the reference](references/spec-planner.md#tasker-spec-planner-approve).

### `tasker spec-planner show-spec`

Prints the approved spec of a milestone, or the working spec of its newest spec planner. See
[the reference](references/spec-planner.md#tasker-spec-planner-show-spec).

### `tasker spec-planner write`

Replaces the working spec of the newest spec planner of a milestone with the text of a file. See
[the reference](references/spec-planner.md#tasker-spec-planner-write).

### `tasker spec-planner show-handoff`

Prints the handoff note of the approved spec of a milestone. See
[the reference](references/spec-planner.md#tasker-spec-planner-show-handoff).

### `tasker spec-planner report`

Prints the report of a spec planner from the values in its options, and needs no task. See
[the reference](references/report.md#tasker-spec-planner-report).

### `tasker ticket-planner`

Start a milestone planner with `tasker ticket-planner start`. The milestone needs an approved spec. After a forced end,
the start makes a new run. After a normal end, it stops with an error. In a handoff, start the new session with
[`tasker ticket-planner handoff`](#tasker-ticket-planner-handoff). Without an initial name, the command starts a ticket
set planner for one request with no milestone. [Override options](#override-options) change the values of the new
session. See [the reference](references/ticket-planner.md#tasker-ticket-planner).

### `tasker ticket-planner handoff`

Starts a new session of an open ticket planner from a handoff file. The new session gets the stored start values of the
old session. See [the reference](references/ticket-planner.md#tasker-ticket-planner-handoff).

### `tasker ticket-planner name`

Gives a ticket set planner its name and its run folder. The session runs the command in its own pane. The option
`--start-values` is required, and the start prompt of the session gives its value. See
[the reference](references/ticket-planner.md#tasker-ticket-planner-name).

### `tasker ticket-planner close-tab`

Closes the tab of the old session of a ticket planner after a handoff. See
[the reference](references/ticket-planner.md#tasker-ticket-planner-close-tab).

### `tasker ticket-planner end`

Makes sure that a ticket planner has no open work, marks it as ended and closes its tab. With `--force`, it skips the
first of these steps. See [the reference](references/ticket-planner.md#tasker-ticket-planner-end).

### `tasker ticket-planner show`

Prints the data of a ticket planner and of each of its sessions. It only reads. If no ticket planner matches the initial
name, it stops with an error. See [the reference](references/ticket-planner.md#tasker-ticket-planner-show).

### `tasker ticket-planner show-proposals`

Prints each proposal file of a ticket planner with its path, its state and its text. It only reads. If no ticket planner
matches the initial name, it stops with an error. See
[the reference](references/ticket-planner.md#tasker-ticket-planner-show-proposals).

### `tasker ticket-planner report`

Prints the report of a ticket planner from the values in its options, and needs no task. See
[the reference](references/report.md#tasker-ticket-planner-report).

### `tasker orchestrator`

Start an orchestrator in a new herdr tab with `tasker orchestrator start`. It runs the tickets of a milestone or of a
ticket set. In a handoff, start the new session with [`tasker orchestrator handoff`](#tasker-orchestrator-handoff).
[Override options](#override-options) change the values of the new session. See
[the reference](references/orchestrator.md#tasker-orchestrator).

### `tasker orchestrator handoff`

Starts a new session of an open orchestrator from a handoff file. The new session gets the stored start values of the
old session. See [the reference](references/orchestrator.md#tasker-orchestrator-handoff).

### `tasker orchestrator report`

Prints the report of an orchestrator from the values in its options, and needs no task. See
[the reference](references/report.md#tasker-orchestrator-report).

### `tasker name-codex-session`

Gives a new Codex session its own name and proves the name. With `--session-id`, it also stores the Codex ID of the
session. The new session runs the command in its own shell. See
[the reference](references/name-codex-session.md#tasker-name-codex-session).

### `tasker model`

Prints the assistant roles and the session roles of a repo as JSON, or sets one role. It sets the provider, the model,
the effort and the `config` of a role. For a session role, it also sets the subagents and the limits. It needs no task
and changes no task. See [the reference](references/setup.md#tasker-model).

### `tasker task start`

Makes a task for an issue and takes it to `workspace_ready`, or changes nothing when the active task of the issue is
already past `workspace_ready`. See [the reference](references/start.md#tasker-task-start).

### `tasker task plan`

Runs the assistant in plan mode for a task in `workspace_ready`, and records the first plan revision. See
[the reference](references/plan.md#tasker-task-plan).

### `tasker task refine`

Continues the plan session of a task in `awaiting_plan_review`, `reviewed` or `failed`, and records the next plan
revision. See [the reference](references/plan.md#tasker-task-refine).

### `tasker task approve`

Approves the newest plan revision of a task in `awaiting_plan_review`. See
[the reference](references/plan.md#tasker-task-approve).

### `tasker task unapprove`

Takes back the approval of the pinned plan revision of a task in `approved`. See
[the reference](references/plan.md#tasker-task-unapprove).

### `tasker task show-plan`

Prints one plan revision of the task of an issue, in any state. See
[the reference](references/plan.md#tasker-task-show-plan).

### `tasker task show-questions`

Prints the questions of one plan revision, each with its state, in any state. See
[the reference](references/plan.md#tasker-task-show-questions).

### `tasker task execute`

Carries out the pinned plan revision of a task in `approved`, one turn for each todo. See
[the reference](references/build.md#tasker-task-execute).

### `tasker task verify`

Runs the verify commands of the repo for a task in `executed`, and records the run. See
[the reference](references/build.md#tasker-task-verify).

### `tasker task show-verify`

Prints one verify run and the log of each command, in any state. See
[the reference](references/build.md#tasker-task-show-verify).

### `tasker task review`

Reviews the committed work of a task in `awaiting_work_review`, and records a completed or failed outcome. With your
feedback, it continues the plan session instead and records the next plan revision. See
[the reference](references/work-review.md#tasker-task-review).

### `tasker task dismiss-review`

Dismisses open findings of the latest review of a task in `reviewed`, with one reason. See
[the reference](references/work-review.md#tasker-task-dismiss-review).

### `tasker task show-review`

Prints one review and its findings or failure text, in any state. See
[the reference](references/work-review.md#tasker-task-show-review).

### `tasker task accept`

Accepts the work of a task in `awaiting_work_review`. See [the reference](references/work-review.md#tasker-task-accept).

### `tasker task reopen`

Resyncs accepted, pushed or peer-reviewed work to its stored base, then continues the plan session with feedback. See
[the reference](references/landing.md#tasker-task-reopen).

### `tasker task merge`

For a task in `accepted`, lands its work on the base branch of `origin`. For a task in `in_peer_review`, merges its
recorded PR. See [the reference](references/landing.md#tasker-task-merge).

### `tasker task push`

Publishes the task branch of a task in `accepted` to `origin`. See
[the reference](references/landing.md#tasker-task-push).

### `tasker task open-pr`

Opens or adopts a pull request against the stored base of a task in `pushed`. With `--draft` or the key `forge.draftPr`,
it creates a new PR as a draft. See [the reference](references/landing.md#tasker-task-open-pr).

### `tasker task mark-landed`

Moves a task in `accepted`, `pushed` or `in_peer_review` to `landed`. Before the move, the command uses Git to make sure
that the work is on the base branch. Use it for work that landed outside tasker. An option skips the Git tests.

The command also accepts a task in `failed` whose last failure came from `opening_pr`. Only `tasker task show` lists
`mark-landed` for this failure origin. See [the reference](references/landing.md#tasker-task-mark-landed).

### `tasker task update-branch`

Brings the worktree of a task up to date with its base branch, and can change the base with `--base`. If the task
records a PR, `--base` also changes the base of that PR on the forge. After the parent of a stacked task landed, the
move onto the new base also changes the base of a recorded PR. See
[the reference](references/keeping-current.md#tasker-task-update-branch).

### `tasker task finish`

Cleans up a task in `landed` or `cleanup_failed`. See [the reference](references/landing.md#tasker-task-finish).

### `tasker task retry`

Moves a task in `failed` back to the state before the step that failed, and runs that step again. See
[the reference](references/recovery.md#tasker-task-retry).

### `tasker task resume`

Moves a task in `quota_blocked` or `interrupted` back to the state before the run that stopped, and runs the same
command again. A resume from `updating_branch` runs nothing. See
[the reference](references/recovery.md#tasker-task-resume).

### `tasker task approve-credits`

Continues a task in `awaiting_quota_approval`, or in `quota_blocked` at the overage boundary, approves paid usage in its
quota window, and runs the same command again. See [the reference](references/recovery.md#tasker-task-approve-credits).

### `tasker task abort`

Cancels an active task and removes its worktree and local branch. It deletes the published branch on origin first. Pass
`--keep-remote` to keep the remote branch. It accepts any state except `finished` and `cancelled`. See
[the reference](references/recovery.md#tasker-task-abort).

### `tasker task status`

Lists the tasks by issue key and state, and needs no task. See
[the reference](references/inspect.md#tasker-task-status).

### `tasker task show`

Prints the details of the task of an issue, in any state, with the facts of a pause for a paused task. See
[the reference](references/inspect.md#tasker-task-show).

### `tasker task show-events`

Prints each event of the task of an issue, oldest first, in any state. See
[the reference](references/inspect.md#tasker-task-show-events).

### `tasker task show-bootstrap`

Prints the bootstrap log of the task of an issue, in any state. See
[the reference](references/inspect.md#tasker-task-show-bootstrap).
