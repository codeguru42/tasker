---
name: allowed-commands
description: Load this document when you decide which commands an orchestration actor can run.
---

# The allowed commands

The reader of this page is each pane owner when it needs an actor list, and the plan session of a task that changes a
list. The main session of an ad hoc draft reads the lists of the issue subagents that it starts. The ticket planner
reads the planner subagent list before it starts one. An actor does not read this page.

For each actor of [the table](permissions.md#the-table), this page lists the commands. The orchestrator looks up and
passes the list when it starts an actor. A starter passes the list on to its helper. An example is the planner subagent,
which starts an issue subagent.

The ticket planner passes the planner subagent list only to its planner subagents. Its ticket list subagent and its
ticket list review subagent are no actors of the table. They receive no command list. The main session of an ad hoc
draft passes the issue-draft and issue-review lists. Planner pane owners are not actors in the table and receive no
command list.

The form of the send is open. A later ticket decides it. Until then, the lists are docs only, as
[the place of the rules](permissions.md#the-place-of-the-rules) says. A rule page of an actor gives no copy of a list.

## The rules for the lists

A call to a herdr script counts as each command that its function runs. The script path does not reduce the command
list.

- Each command comes from the rule text of the doc that the section names. No command is invented. If no doc names a
  command for a kind, the actor has no list for that kind. The cell of the table then says "never runs".
- The kinds K1 to K16 are the kinds of [the kinds of command](permissions.md#the-kinds-of-command).
- A command that runs only after a word of the user for that call carries the words "asks the user" in its list. The
  cell of the table says "asks the user" only when each command of the list for that kind asks.
- A command that a step of a source names, but that no kind names, goes in the list "Named other commands". This list is
  the K16 list of the actor, as [K16](permissions.md#the-kinds-of-command) says.
- A list names each Read call that a source names as a step. A list with no Read call bans no Read call.

The command rule has four parts. The user gave its reason: "the whole purpose for allowed-commands.md is to explicate
which commands each agent can perform. It should not restrict those commands in any other way."

1. This page states only which commands each actor can run. It sets no other limit.
2. A rule page of an actor never gives a list as the reason that the actor skips a step or a read. A row of
   [the table](permissions.md#the-table) counts as a list. A rule page can still state part 4.
3. If a job needs a read-only command, the list of each actor that does the job names that command. This also holds when
   another actor already runs that command. For this part, the rule text of the first bullet is the step of the doc that
   needs the read.

   A command that a list names with limit words counts as named for this part, also for a job outside its limit words.
   The reason: a limit word names the job that needs the command, or how that job runs it. So it is not a limit of
   another kind. This rule has a known limit. A limit word can still make a list narrower than a job needs, and no test
   finds that. Part 4 covers such a job as a gap.

4. A gap is a job of an actor that needs a command that the list of the actor does not name. A job outside the limit
   words of a command of the list is a gap too. Only an actor with a section on this page has a gap.
   - At a gap of a read-only command, the actor runs the read and reports the gap in its result, so that a ticket adds
     the command to its list. The reason: a gap does not stop a step that only reads, and the report lets a ticket add
     the command to the list.
   - At a gap of each other command, the list and its limit words win. The actor runs nothing that the list does not
     permit, and it reports the gap.
   - Each ban and each limit of a rule page wins over part 4. For example, a question session runs no `herdr` read (K8)
     at a gap, because [The question session](../question-pane/question-pane.md#the-question-session) gives it only the
     read-only commands other than `herdr` commands.
   - The orchestrator has no result, so it reports a gap to the user in its question pane, as
     [the report chain](permissions.md#the-report-chain) says.
   - A read at a gap keeps the failed-read case of its step. Part 4 adds no write.

These terms hold for the rule:

- A job is a step or a read that the rules of the actor give to it.
- A read-only command: a command of the kinds K1, K3, K5 or K8 of
  "[The kinds of command](permissions.md#the-kinds-of-command)" of docs/dev/orchestrator/permissions.md. A Read call
  that is not of the kind K15 is also a read-only command. A named other command that only reads is one too, for example
  `wc -l <path>`. A `git fetch` and a `git pull` are of the kind K4, so they are not read-only commands. This meaning is
  not the meaning of "read-only command" in
  [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule).
- Each other command is a command that is not a read-only command, for example a write, a `git fetch` or a read of the
  kind K15.
- A limit word is a word of a list that limits a command, for example "only", "asks the user", "for each doc that it
  reads" and "on its own three folders".
- A rule page of an actor is a page that the line "Sources:" or "Source:" of the section of the actor names. A prompt
  template is not a rule page.

## The orchestrator

Sources: [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule),
[the hold before an install](../code/release.md#the-hold-before-an-install),
[Install a pre-release](../code/release.md#install-a-pre-release),
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule),
[the re-read rule](../shared/doc-reads.md#the-re-read-rule), [Pick the tickets](pick-the-tickets.md),
[Land the work](land-the-work.md), [the CI wait](../task-subagent/ci-wait.md#the-ci-wait),
[The actor of each write action](../question-pane/question-pane.md#the-actor-of-each-write-action),
[The herdr path](../question-pane/question-pane.md#terms), [Start](../question-pane/question-pane.md#start),
[The question file](../question-pane/question-pane.md#the-question-file),
[The handoff file](../shared/handoff.md#the-handoff-file),
[The check of the handoff folder](../shared/handoff.md#the-check-of-the-handoff-folder),
[The steps of the old orchestrator](handoff-orchestrator.md#the-steps-of-the-old-orchestrator),
[The start of the new orchestrator](handoff-orchestrator.md#the-start-of-the-new-orchestrator),
[The steps for the open peer requests](handoff-orchestrator.md#the-steps-for-the-open-peer-requests),
[The proposal file](../planner-subagent/planner-subagent.md#the-proposal-file),
[The proposal state file](../planner-subagent/planner-subagent.md#the-proposal-state-file),
[Limits](../shared/limits.md#limits), [the own-worktree rule](../shared/limits.md#the-own-worktree-rule),
[The check of the pane owner](../question-pane/question-pane.md#the-check-of-the-pane-owner),
[The board watch job](../../orchestrator.md#the-board-watch-job), [Terms](quota.md#terms),
[Schedule a job when a task subagent starts](quota.md#schedule-a-job-when-a-task-subagent-starts),
[When the job fires](quota.md#when-the-job-fires), [A pi stop](quota.md#a-pi-stop),
[The role of a run](quota.md#the-role-of-a-run), [The pi wait](quota.md#the-pi-wait),
[The pi warning](quota.md#the-pi-warning), [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run) and
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder).

- K1: the read-only `tasker` commands of
  [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule). They are
  `tasker show-config`, `tasker show-config-schema`, `tasker show-quota`, `tasker task status`, `tasker doctor`,
  `tasker orchestrator report`, `tasker spec-planner report`, `tasker ticket-planner report`, the `tasker task show`
  commands for one task, `tasker model` with none of the
  [set options](../shared/tasker-commands.md#the-orchestrator-command-rule), `tasker --version`, `tasker --help`,
  `tasker help`, `tasker help <command>`, `tasker help task`, `tasker task --help` and `tasker task <name> --help`.
- K2: a set of `tasker model`, which is a run with one or more of the
  [set options](../shared/tasker-commands.md#the-orchestrator-command-rule). Asks the user, in a settled decision
  message of its question pane.
- K3: `git rev-parse`, `git merge-base`, `git merge-base --is-ancestor`, `git diff`, `git show`, `git grep`,
  `git cat-file`, `git status --porcelain`, `git status --porcelain --untracked-files=no`, `git branch --show-current`,
  `git worktree list` and `git ls-remote --exit-code`.
- K4: `git fetch origin`, `git fetch --multiple` and `git pull --ff-only`, in its local clone, and
  `git checkout <commit>` and `git checkout main` for the release steps.
- K5: `gh issue view`, `gh issue list`, `gh run list`, `gh run view`, `gh run watch`, `gh project item-list` and the
  read forms of `gh api`.
- K6: `gh issue create`, only for the issue of a failed CI run, as
  [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run) says.
- K7: `gh issue edit` for a milestone, a label or a blocked-by link, as [Pick the tickets](pick-the-tickets.md) says,
  and `gh project item-edit` for the field `Priority`, as [The project board](../shared/issues.md#the-project-board)
  says.
- K8: `herdr agent list`, `herdr agent get`, `herdr agent wait`, `herdr pane read`, `herdr pane get`,
  `herdr pane current` and `herdr tab get`.
- K9: `herdr agent start`, `herdr pane split`, `herdr pane send-text`, `herdr pane send-keys`, `herdr tab close`,
  `herdr pane close` and `herdr notification show`. Also `<scripts_dir>/send-pane-message.js` for
  [the ack of the start](../../orchestrator.md#the-ack-of-the-start). The orchestrator takes `<scripts_dir>` from the
  field `scripts_dir` of its start prompt. It does no lookup with `command -v tasker` for this script.
- K10: a message to a task subagent, a planner subagent or a question session, on the path that the orchestration pages
  give for that session.
- K11: the start of a task subagent, a planner subagent, a write subagent, an opener subagent and a reuse subagent.
- K12: these writes, in the folder of the orchestrator:
  - A write of the body file of an issue
  - A write of the file of a topic handoff in the shared handoff folder
  - A write of a file of its own three folders
  - A write of its state file `proposal-states.md`
  - A delete (`rm <file>`) of a question file in its own `questions/`
  - A write of a pane handoff file in its own handoff folder
  - `mkdir -p` on its own three folders
  - `mkdir -p <drafts>`, on `drafts/`

  The three folders, the state file and `drafts/` of the
  [orchestrator folder](../shared/limits.md#the-orchestrator-folder) count as the folder of the orchestrator for K12.
  The parent folders that `mkdir -p` makes for them also count.

- K13 to K15: no list.
- Named other commands: `npm run install:global` (an installing orchestrator only, as the hold before an install says),
  `tasker orchestrator handoff` (only in its own handoff, as
  [The start of the new orchestrator](handoff-orchestrator.md#the-start-of-the-new-orchestrator) says),
  `timeout 20 bash -c 'sleep 1'` (the wait of [the herdr path](../question-pane/question-pane.md#terms)), a Read call on
  a file of the local clone, `wc -l <path>`, `timeout 20 bash -c 'sleep 5'`, a Read call on the saved output of its own
  tool call, `ls` on its own three folders and on its own `decisions/`, and a Read call on its state file or on a file
  of its own three folders. It also runs the count read
  `ls <drafts> | sed -n -E 's/^plan-([0-9]+)-.*/\1/p' | sort -n | tail -n 1`, with the absolute path of `drafts/`. For
  the check of a check request, it also runs `ls` on the folder of the draft files and a Read call on a draft file
  there. The folder is `drafts/` or the old folder. It also has these reads, each named by its source:
  - The time read `date +%Y-%m-%d-%H%M`, for the name of the file of a topic handoff and of a pane handoff file
  - The time reads `date` and `date -d @<seconds>` of the quota jobs
  - The quota reads `tasker show-quota | jq -r '<filter>'` and `tasker show-quota | jq -c '<filter>'`, with the filters
    of [Terms](quota.md#terms)
  - The provider read `tasker show-config --repo <repo> | jq -r '.assistant.<role>.provider'` of the test of a pi stop
  - The role read
    `tasker show-config --repo <repo> | jq -r '.assistant | "plan \(.plan.provider)", "execute \(.execute.provider)", "review \(.review.provider)"'`
    of the pi gate and of the pi warning
  - The upstream read
    `tasker show-config --repo <repo> | jq -r '[.assistant[] | select(.provider == "pi") | .model | split("/")[0]] | unique | join(", ")'`
    of the report of the pi wait
  - The tool call `ListAgents`, for the session list
  - The tool call `CronList`, for the list of its jobs
  - The list `ls $HOME/Documents/tasker/handoff/` and a Read call on a handoff file there, for the check of the handoff
    folder
  - The card wait of [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run),
    `timeout 90 bash -c 'while :; do s=$(gh issue view <number> --json projectItems -q ".projectItems[].status.name") || exit 2; [ -n "$s" ] && exit 0; sleep 15; done'`
  - A read of the variables `HERDR_TAB_ID` and `HERDR_PANE_ID`, for the close of its tab or pane. The read of
    `HERDR_PANE_ID` is also for the ack of the start and for the option `--report-to` of `tasker orchestrator handoff`

This list gives the forms for an orchestrator with the provider `claude`.
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) gives the forms for the providers `pi` and
`codex`, and no one measured them. Only an orchestrator with the provider `codex` also runs `tasker name-codex-session`,
for [the name step](../../sessions.md#the-name-step-of-a-codex-session) at its start.

## A task subagent for a whole ticket

Sources: [Limits](../shared/limits.md#limits), [the own-worktree rule](../shared/limits.md#the-own-worktree-rule),
[the plain-form rule](../shared/tasker-commands.md#the-plain-form-rule),
[Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket),
[the CI wait](../task-subagent/ci-wait.md#the-ci-wait),
[The issue check](../task-subagent/plan-review.md#the-issue-check),
[The patch check](../task-subagent/rebase-conflicts.md#the-patch-check),
[Review findings](../task-subagent/review-findings.md#review-findings),
[The docs-only update](../task-subagent/review-findings.md#the-docs-only-update),
[The broken-commit steps](../task-subagent/verify-failures.md#the-broken-commit-steps),
[The commit check](../task-subagent/verify-failures.md#the-commit-check),
[The role of a run](quota.md#the-role-of-a-run), [A Codex limit](quota.md#a-codex-limit),
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) and the ask rules of [Claude Code](setup.md#claude-code).

- K1 covers `tasker show-config`, `tasker show-config-schema`, `tasker show-quota`, `tasker doctor`,
  `tasker task status`, and the views for one task. It also covers `tasker model` with none of the
  [set options](../shared/tasker-commands.md#the-orchestrator-command-rule), `tasker --version`, `tasker --help`, and
  `tasker help`. The help forms also include `tasker help <command>`, `tasker help task`, `tasker task --help`, and
  `tasker task <name> --help`. See
  [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule).
- K2: each task change of that rule, in the plain form, for example `tasker task start`, `tasker task plan`,
  `tasker task approve`, `tasker task execute`, `tasker task verify`, `tasker task review`, `tasker task accept`,
  `tasker task merge` and `tasker task finish`. It never runs `tasker task approve-credits`. `tasker task abort` and
  `tasker task update-branch` with `--undo` ask the user. The K2 cell says "runs", because most task changes run with no
  word of the user. A cell says "asks the user" only when each command of the list asks. A task change has no override
  option. [The plain-form rule](../shared/tasker-commands.md#the-plain-form-rule) lists these options.
- K3: `git log`, `git show` and `git diff` on `tasker/<task branch>`, `git show origin/main:<path>`, and the other `git`
  reads of [Limits](../shared/limits.md#limits). It also has these reads, each named by its source:
  - The base check `git cat-file -e <base commit>^{commit}`
  - The merge-base reads `git merge-base tasker/<task branch> origin/<base branch>`,
    `git merge-base tasker/<task branch> tasker/<parent branch>` and `git merge-base HEAD origin/<base branch>`
  - The base reads `git -C <local clone> merge-base origin/<base branch> tasker/<task branch>` and
    `git -C <local clone> merge-base origin/<base branch> <task hash>` of the docs-only update
  - The base reads `git ls-tree -r --name-only <merge base>` and `git grep <pattern> <merge base>` of the issue check
  - The branch read `git ls-remote --exit-code --heads origin refs/heads/<task branch>`
  - The patch check `git cherry <base> <tip>`
  - The tip read `git rev-parse tasker/<task branch>` of the CI wait
  - The patch-id read `set -o pipefail; git diff origin/<base branch>...tasker/<task branch> | git patch-id --stable`
  - The text id read
    `set -o pipefail; git diff -U0 origin/<base branch>...tasker/<task branch> | grep -v -e '^index ' -e '^@@' | git hash-object --stdin`
  - The state read `git -C <path> status` after a failed `git rebase --abort` of the commit check
- K4: `git fetch tasker`, `git fetch origin`, `git worktree add`, `git worktree remove` and `git reset --keep`, as the
  own-worktree rule and [Limits](../shared/limits.md#limits) say.
- K5: `gh run list`, `gh run view`, `gh run watch` and `gh issue view`.
- K6: the comment of step 11 of "Run one ticket". It is the only write of the text of an issue.
- K12 and K14: files of its own task worktree.
- Named other commands: `npm ci` before a direct npm script, `npm run check` and the other direct npm scripts of the
  task worktree, `gh run rerun <run id> --failed` (the only write on GitHub Actions), a Read call on a saved output of
  its own tool call, and `timeout 20 bash -c 'sleep 5'`. It also has these reads, each named by its source:
  - The count `git diff <commit>~1 <commit> -- <mechanical files> | wc -l` of a split diff read
  - The version read `node --version` of the local run of a failed CI test
  - A read of whole files of the task in its task worktree, for the diff read and for the test of a dismiss reason
  - A search of each test file of the diff for a helper name that is defined two times
  - A read of its own feedback file before a refine or a review with feedback text from a file
  - The provider read `tasker show-config --repo <repo> | jq -r '.assistant.<role>.provider'` of the test of a possible
    Codex limit
- K7 to K11, K13 and K15: no list.

## A task subagent for one task change

Sources: [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule),
[The prompt of a task subagent](pick-the-tickets.md#the-prompt-of-a-task-subagent) and
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule).

- K2: the one `tasker` command that the orchestrator sent, in the plain form. The command has no override option.
  [The plain-form rule](../shared/tasker-commands.md#the-plain-form-rule) gives the form and lists these options.
- K3: `git show origin/main:<path>`.
- K4: `git fetch origin`.
- Named other commands: a Read call on a saved output of its own tool call, and `timeout 20 bash -c 'sleep 5'`.
- Each other kind: no list.

## The planner subagent

Sources: [Sessions](../../config.md#sessions), [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule),
[The result](../planner-subagent/planner-subagent.md#the-result),
[The record file](../planner-subagent/planner-subagent.md#the-record-file),
[No metadata](../planner-subagent/planner-subagent.md#no-metadata),
[The milestone of an outside proposal](../planner-subagent/planner-subagent.md#the-milestone-of-an-outside-proposal),
[The reads before the write](../shared/issues.md#the-reads-before-the-write),
[The project board](../shared/issues.md#the-project-board),
[The blocked-by links](../shared/issues.md#the-blocked-by-links),
[The post of a draft](../planner.md#the-post-of-a-draft),
[The body of an issue](../issue-subagents.md#the-body-of-an-issue),
[The blocked-by links](../issue-subagents.md#the-blocked-by-links), [Docs](../shared/rules.md#docs) and
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder). The section Sessions says that the planner
subagent starts the draft, review and post subagents. The planner subagent keeps the record of the findings of each
draft in the record file.

- K1: `tasker task status`, before a question of its result about a write that the reads before the write can skip.
- K3: `git -C <local clone> show origin/main:<path>`, for each doc that it reads. Also
  `git -C <local clone> grep -n -E '<pattern>' origin/main -- <paths>` for a search of doc words, and
  `git -C <local clone> log origin/main` and `git -C <local clone> show <commit>` for what a closed issue of a match
  landed. Also `git -C <local clone> grep -n -A1 -E '<pattern>' origin/main -- <paths>`, for the end of a line in a
  search of doc words, as [the doc-search rule](../shared/rules.md#docs) says.
- K4: `git -C <local clone> fetch origin`, before its first doc read.
- K5: these reads:
  - The state read `gh issue view <number> --json state -q .state`
  - The read of a closed issue of a match, `gh issue view <number> -R <repo> --json title,body,state`
  - `gh issue list --milestone "<milestone>" --state open --limit 1000 --json number` and
    `gh api repos/<owner>/<repo>/issues/<number>/dependencies/blocked_by`, for the blocked-by links of both milestones,
    except a list read with the milestone `none`
  - `gh api --paginate 'repos/codeguru42/tasker/milestones?state=open&per_page=100'`, for the milestone of an outside
    proposal
  - The reads of [The project board](../shared/issues.md#the-project-board):
    `gh project item-list 3 --owner codeguru42 --limit 1000 --format json` with its `--jq` filter, and
    `gh issue view <number> --json projectItems`
  - For a recurrence preview only when the issue is in `codeguru42/tasker`,
    `gh api --paginate --slurp 'repos/codeguru42/tasker/issues/<number>/comments?per_page=100'` and the full-URL
    priority read of [A recurrence](../shared/issues.md#marked-comment-count-and-priority)
- K12: the record file `<file>.findings.md` of each draft, next to its draft file, in `drafts/` or in the old folder.
- Named other commands: a Read call on a saved output of its own tool call, a Read call on the record file,
  `timeout 20 bash -c 'sleep 5'`, the join form
  `git -C <local clone> show origin/main:<path> | tr '\n' ' ' | grep -o -E '<pattern>'`, a Read call on a draft file and
  a Read call on the report file of an issue-draft subagent, next to its draft file, in `drafts/` or in the old folder.
- K10: `SendMessage` to `main` only, after a refused `SubagentHandback` call.
- K11: the start of an issue-draft subagent, an issue-review subagent and an issue-post subagent.
- Each other kind: no list.

## The issue-draft subagent

Sources: [The draft file](../issue-draft.md#the-draft-file),
[The size of a draft](../issue-draft.md#the-size-of-a-draft),
[The bans of a subagent](../issue-subagents.md#the-bans-of-a-subagent),
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule), [The self-check](../issue-draft.md#the-self-check),
[The steps before a post](../issue-draft.md#the-steps-before-a-post),
[The findings and the edge cases](../issue-draft.md#the-findings-and-the-edge-cases),
[A change of an open issue](../issue-draft.md#a-change-of-an-open-issue),
[Before a post](../shared/issues.md#before-a-post), [The blocked-by links](../shared/issues.md#the-blocked-by-links),
[The body of an issue](../issue-subagents.md#the-body-of-an-issue),
[The blocked-by links](../issue-subagents.md#the-blocked-by-links), [Docs](../shared/rules.md#docs) and
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder).

- K3: `git branch --show-current`, `git status --porcelain --untracked-files=no`, `git rev-parse --verify`,
  `git merge-base --is-ancestor`, `git show origin/main:<path>`, `git grep -n -E '<pattern>' -- <paths>` in the local
  clone, and `git grep -n -E '<pattern>' origin/main -- <paths>` after the old read. Also
  `git grep -n -A1 -E '<pattern>' -- <paths>` in the local clone and
  `git grep -n -A1 -E '<pattern>' origin/main -- <paths>` after the old read, for the end of a line in a search of doc
  words, as [the doc-search rule](../shared/rules.md#docs) says.
- K4: `git pull --ff-only origin main` and `git fetch origin`, in the local clone. The pull is no write of a file, as
  [The bans of a subagent](../issue-subagents.md#the-bans-of-a-subagent) says.
- K5: the start read `gh issue view <number> --json title,body`, `gh issue list` and `gh issue view` of the open issues,
  the links read `gh api repos/<owner>/<repo>/issues/<number>/dependencies/blocked_by` and the label read
  `gh issue view <blocker> -R <repo> --json labels -q '.labels[].name'`.
- K12: its draft file, its report file and the files of a scratch folder under `/tmp`. Its report file stands next to
  its draft file, in `drafts/` or in the old folder.
- Named other commands: a Read call on a file of the local clone, `wc -l <path>`, `wc -m <draft file>`,
  `timeout 20 bash -c 'sleep 5'`, a Read call on the saved output of its own tool call, `printf '%s\n' "$json"`,
  `sha256sum` and `jq -r '.title, .body'` in the start read, the join form
  `tr '\n' ' ' < <path> | grep -o -E '<pattern>'` or
  `git show origin/main:<path> | tr '\n' ' ' | grep -o -E '<pattern>'` after the old read, and a Read call on its draft
  file.
- Each other kind: no list.

## The issue-review subagent

Sources: [The bans of an issue-review subagent](../issue-review.md#the-bans-of-an-issue-review-subagent),
[The bans of a subagent](../issue-subagents.md#the-bans-of-a-subagent),
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule),
[The context of a review](../issue-review.md#the-context-of-a-review),
[The tests of a draft](../issue-review.md#the-tests-of-a-draft),
[The body of an issue](../issue-subagents.md#the-body-of-an-issue), [Docs](../shared/rules.md#docs) and
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder).

- K3: `git branch --show-current`, `git status --porcelain --untracked-files=no`, `git rev-parse --verify`,
  `git merge-base --is-ancestor`, `git show origin/main:<path>`, `git grep -n -E '<pattern>' -- <paths>` in the local
  clone, and `git grep -n -E '<pattern>' origin/main -- <paths>` after the old read. Also
  `git grep -n -A1 -E '<pattern>' -- <paths>` in the local clone and
  `git grep -n -A1 -E '<pattern>' origin/main -- <paths>` after the old read, for the end of a line in a search of doc
  words, as [the doc-search rule](../shared/rules.md#docs) says.
- K4: `git pull --ff-only origin main` and `git fetch origin`, in the local clone. The pull is no write of a file, as
  [The bans of a subagent](../issue-subagents.md#the-bans-of-a-subagent) says.
- K5: `gh issue list ... | jq ...` and the other `gh` reads of the open and closed issues. It writes no file.
  [The bans of a subagent](../issue-subagents.md#the-bans-of-a-subagent) gives the one case of the pull.
- Named other commands: a Read call on a file of the local clone, `wc -l <path>`, `timeout 20 bash -c 'sleep 5'`, a Read
  call on the saved output of its own tool call, the join forms `tr '\n' ' ' < <path> | grep -o -E '<pattern>'` and
  `git show origin/main:<path> | tr '\n' ' ' | grep -o -E '<pattern>'`, and a Read call on the draft file of its review,
  in `drafts/` or in the old folder.
- Each other kind: no list.

## The issue-post subagent

Sources: [The writes of an issue-post subagent](../issue-post.md#the-writes-of-an-issue-post-subagent),
[The count of the body](../issue-post.md#the-count-of-the-body), [A comment post](../issue-post.md#a-comment-post),
[The close of a dropped ticket](../issue-post.md#the-close-of-a-dropped-ticket),
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule),
[The steps of a post](../issue-post.md#the-steps-of-a-post), [Before a post](../shared/issues.md#before-a-post),
[The reads before the write](../shared/issues.md#the-reads-before-the-write),
[The blocked-by links](../shared/issues.md#the-blocked-by-links),
[The blocked-by links](../issue-subagents.md#the-blocked-by-links),
[The last steps of a post](../issue-post.md#the-last-steps-of-a-post),
[The result of an issue-post subagent](../issue-post.md#the-result-of-an-issue-post-subagent),
[the defer rule](pick-the-tickets.md#the-defer-rule) and
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder).

- K1: `tasker task status`, in the reads before the write and in the in-flight check.
- K3: `git branch --show-current`, `git status --porcelain --untracked-files=no`, `git rev-parse --verify`,
  `git merge-base --is-ancestor` and `git show origin/main:<path>`.
- K4: `git pull --ff-only origin main` and `git fetch origin`, in the local clone. The pull is no write of a file, as
  [The bans of a subagent](../issue-subagents.md#the-bans-of-a-subagent) says.
- K5: the `gh` reads of [Before a post](../shared/issues.md#before-a-post), and
  `gh issue view <number> -R <repo> --json comments`, the read of the comments of the target issue for the search and
  the compare of a comment post. It also has these reads, each named by its source:
  - For the close of a dropped ticket, the same read of the comments and the state read
    `gh issue view <number> -R <repo> --json state -q .state`
  - The duplicate search `gh issue list --state all --search "<words> in:title,body" --limit 1000`
  - The state read `gh issue view <number> --json state -q .state`
  - The hash read `gh issue view <number> --json title,body`
  - The body read `gh issue view <number> --json body -q .body`, for the compare after a post and for the compare of
    each match
  - The walk with `--paginate` and the links read `gh api repos/<owner>/<repo>/issues/<number>/dependencies/blocked_by`
  - The label read of a blocker, `gh issue view <blocker> -R <repo> --json labels -q '.labels[].name'`
  - The read of the links of both milestones after the post,
    `gh issue list --milestone "<milestone>" --state open --limit 1000 --json number` and the links read, except a list
    read with the milestone `none`
  - The column read of the defer rule, `gh issue view <number> --json projectItems -q '.projectItems[].status.name'`
  - For a recurrence priority step only for a confirmed comment on an issue in `codeguru42/tasker`,
    `gh api --paginate --slurp 'repos/codeguru42/tasker/issues/<number>/comments?per_page=100'`,
    `gh issue view <number> -R codeguru42/tasker --json state -q .state` and the full-URL priority read of
    [A recurrence](../shared/issues.md#marked-comment-count-and-priority)
- K6: `gh issue create` and `gh issue edit` of the title and the body, and
  `gh issue comment <number> -R <repo> --body-file <absolute path of the body file>`, which asks the user. For the close
  of a dropped ticket only, `gh issue comment <number> -R <repo> --body '<comment>'`, which asks no user.
- K7: the `gh issue edit` calls that add or remove a blocked-by link, with the labels of the draft, and with its
  milestone if it has one, in `gh issue create`. For a confirmed recurrence comment on an issue in `codeguru42/tasker`
  only,
  `gh project item-edit 3 --owner codeguru42 --url https://github.com/codeguru42/tasker/issues/<number> --field Priority --value <option>`
  under [A recurrence](../shared/issues.md#marked-comment-count-and-priority). This is an automatic raise or the
  priority the user approved for this issue and post round, as that section says. For the close of a dropped ticket
  only, `gh issue close <number> -R <repo> --reason 'not planned'`.
- K12: the body file of the post, next to its draft file, in `drafts/` or in the old folder: the absolute path of the
  draft file, with `.body.md` in place of the `.md` at its end.
- Named other commands: a Read call on a file of the local clone, a Read call on the body file of a comment post,
  `wc -l <path>`, `wc -m <absolute path of the body file>`, `timeout 20 bash -c 'sleep 5'`, a Read call on the saved
  output of its own tool call, `printf '%s\n' "$json"` and `sha256sum` in the hash read, `diff` in the compare after a
  post and in the compare of a match, `timeout 60 tail -f /dev/null`, and a Read call on the draft file of its post.
- Each other kind: no list.

The main session's ad hoc post subagent uses the recurrence count, state and priority reads in K5 and the single
priority write in K7 under [A recurrence](../shared/issues.md#marked-comment-count-and-priority). The write can apply an
automatic raise or the priority the user approved for this issue and post round. The subagent uses these rules only for
a confirmed recurrence comment on an issue in `codeguru42/tasker`, after the same approval and confirmation gates. The
session with no role uses this path. A planner subagent uses its issue-post subagent for the same work. This follows the
user's decision on 2026-11-30.

## The write subagent of the orchestrator

Sources: [The actor of each write action](../question-pane/question-pane.md#the-actor-of-each-write-action),
[The reads before the write](../shared/issues.md#the-reads-before-the-write),
[Terms](../question-pane/question-pane.md#terms) and
[Send a decision](../question-pane/question-pane.md#send-a-decision).

- K5: the reads before the write, for example `gh issue view`.
- K7: a change of the metadata of an issue with `gh issue edit`, and the link-removal commands of step 7 of
  [the defer rule](pick-the-tickets.md#the-defer-rule). K7 also names
  `gh issue edit <blocked number> -R <repo> --remove-blocked-by <blocker number>`, for each removal of a link-removal
  request, with no read before it.
- K12: each input file, at the path that the message gives.
- K13: a write of a user-level file, only the text that the user approved, after the hash check.
- Named other commands: `sha256sum <path>`.
- Each other kind: no list. It runs no `tasker` command, no `herdr` command and no `git` write.

## The opener subagent

Source: the opener prompt in
[`prompt-templates/question-pane/opener.md`](../../../prompt-templates/question-pane/opener.md), as
[The prompts](../question-pane/question-pane.md#the-prompts) gives it. The prompt gives each command word for word.

- K1: `tasker show-config --repo <repo key>`.
- K3: `git -C <local clone> show origin/main:prompt-templates/question-pane/session.md`.
- K4: `git -C <local clone> fetch origin`.
- K8: `herdr pane read`, and `herdr agent get` only after a known start error of a question session with the provider
  `codex`, as [Start](../question-pane/question-pane.md#start) says.
- K9: `herdr pane split` and `herdr agent start`.
- Named other commands: `timeout 20 bash -c 'sleep 10'`.
- Each other kind: no list.

The prompt also gives the value `writer_folder`. The opener subagent makes no call on this folder.

The planner calls `<scripts_dir>/open-question-pane.js` for its own opener workflow. A spec planner and a ticket planner
take `<scripts_dir>` from the field `scripts_dir` of their start prompt.

Run the script once as a background shell tool call through the normal permission flow, with one JSON argument and a
fresh private decision directory. Read each numbered observation and write the matching decision file atomically. The
script's herdr commands count as K8 and K9 commands above; the screen decision exchange is part of the caller's script
call.

## The reuse subagent

Source: the reuse prompt in
[`prompt-templates/question-pane/reuse.md`](../../../prompt-templates/question-pane/reuse.md), as
[The prompts](../question-pane/question-pane.md#the-prompts) gives it. The prompt gives each command word for word.

- K3: `git -C <local clone> show origin/main:prompt-templates/question-pane/session.md`.
- K4: `git -C <local clone> fetch origin`.
- K8: `herdr agent wait`, `herdr agent get` and `herdr pane read`.
- K9: `herdr pane send-text` and `herdr pane send-keys`.
- Named other commands: `timeout 20 bash -c 'sleep 10'` and `timeout 20 bash -c 'sleep 1'`.
- Each other kind: no list.

The prompt also gives the value `writer_folder`. The reuse subagent makes no call on this folder.

The planner calls `<scripts_dir>/reuse-question-pane.js` for its own reuse workflow. It finds the script folder in the
same way as for the opener workflow. It runs the script once as a background shell tool call through the normal
permission flow. The call has one JSON argument and a fresh private decision directory. The planner reads each numbered
observation and writes the matching decision file atomically. The function commands count as the corresponding K8 and K9
commands above.

## A question session

Sources: [The question session](../question-pane/question-pane.md#the-question-session),
[The herdr path](../question-pane/question-pane.md#terms),
[Send a decision](../question-pane/question-pane.md#send-a-decision),
[The check of the pane owner](../question-pane/question-pane.md#the-check-of-the-pane-owner),
[The name step of a Codex session](../../sessions.md#the-name-step-of-a-codex-session),
[the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) and
[The orchestrator folder](../shared/limits.md#the-orchestrator-folder).

- K1, K3 and K5: the read-only commands, other than `herdr` commands.
- K4: `git fetch origin` and `git pull --ff-only origin main`, in its local clone.
- K9 and K10: The question session sends K9 and K10 messages to its pane owner. In a planner pane, it sends decisions
  and reports with `send-pane-message.js` and the owner's pane ID. In an orchestrator pane, it sends decision messages
  and the check request by the direct herdr path. The question session sends text, waits one second and presses Enter.
  The orchestrator sends the ack and check answer on its return path. The planner script takes one JSON argument with
  `paneId` and `text`; resolve it with `command -v tasker`, `realpath` and the installed `herdr-scripts/` folder. Each
  message uses the full one-line header and body, with `LINE-BREAK` for body newlines. Both header forms and both ack
  forms stay as [Terms](../question-pane/question-pane.md#terms) defines them. A planner pane sends no check request.
- Named other commands: `timeout 20 bash -c 'sleep 1'`, a Read call on a file of the local clone, `wc -l <path>`,
  `timeout 20 bash -c 'sleep 5'` and a Read call on the saved output of its own tool call. With the provider `codex`
  only, it also runs `tasker name-codex-session`, for its name step. It also has these reads, each named by its source:
  - A Read call on a draft file or a report file that the question names, in `drafts/` or in the old folder
  - The start hash `sha256sum <path>` of a user-level file
  - A Read call on the whole configuration file of tasker, before a write of that user-level file
  - The JSON test `printf '%s' '<new text>' | jq -s -e 'length == 1 and (.[0] | type == "object")'`
  - The start read of [Before a post](../shared/issues.md#before-a-post),
    `json=$(gh issue view <number> --json title,body) && printf '%s\n' "$json" | sha256sum && printf '%s\n' "$json" | jq -r '.title, .body'`
- Each other kind: no list. It sends each write action back to its pane owner.

The session prompt also gives the writer folder. The question session makes no call on this folder.
