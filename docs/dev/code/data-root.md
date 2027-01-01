---
name: data-root
description: Load this document when you work on tasker data paths, folder setup, the task store, or the store of the role database.
---

# Data root and stores

tasker keeps all of its data under one folder, the `dataRoot` of the configuration.

## Folders

Provision makes each missing folder that the repo clone needs under `clones/`. If `bare-repo.incomplete` marks a clone,
provision deletes that clone folder before it tries to make it again. Provision does not make an orchestrator folder,
the milestone tree, or the approved-spec link.

| Path                                                                                                        | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<dataRoot>/clones/`                                                                                        | The folders of each repo: the bare clone, the publish tokens and the worktrees.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `<dataRoot>/clones/<slug>/bare-repo`                                                                        | The bare clone of one repo. The name must not end in `.git`. [version-control.md](version-control.md#sandbox-write-paths) gives the reason.                                                                                                                                                                                                                                                                                                                                                                                                       |
| `<dataRoot>/clones/<slug>/bare-repo.incomplete`                                                             | The marker of a clone that is not complete. Provision writes it before `git init` and removes it after the first fetch of a fresh clone. If a later step fails before that fetch succeeds, the marker stays.                                                                                                                                                                                                                                                                                                                                      |
| `<dataRoot>/clones/<slug>/bare-repo/tasker-ssh.config`                                                      | The include file with the ssh command (`core.sshCommand`). Provision writes it, and `include.path` links it. See [docs/dev/code/version-control.md](version-control.md#provision).                                                                                                                                                                                                                                                                                                                                                                |
| `<dataRoot>/clones/<slug>/publish-tokens/`                                                                  | The publish tokens of one repo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `<dataRoot>/clones/<slug>/worktrees/`                                                                       | The worktrees of the tasks of one repo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `<dataRoot>/clones/<slug>/worktrees/<shortRef>/`                                                            | The worktree of one task.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `<dataRoot>/artifacts/`                                                                                     | The files that tasks produce.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/`                                                            | The files of one attempt of a task. The issue slug comes from the issue key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/plans/`                                                      | The plan files of one attempt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/plans/v<N>.md`                                               | The plan text of revision N, a copy of the plan for people.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/sessions/`                                                   | The folder of the assistant sessions of one attempt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/transcripts/`                                                | The transcripts of one attempt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/transcripts/plan-v<N>.jsonl`                                 | The transcript of the planning run of plan version N. It has one JSON event on each line, and tasker opens it for append. `tasker task plan` and `tasker task refine` write it.                                                                                                                                                                                                                                                                                                                                                                   |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/transcripts/execute-v<N>.jsonl`                              | The transcript of the execute runs of plan version N. It has one JSON event on each line, and tasker opens it for append. `tasker task execute` writes it, and the runs of one revision share it.                                                                                                                                                                                                                                                                                                                                                 |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/transcripts/review-<N>.jsonl`                                | The transcript of review N. It has one JSON event on each line, and tasker opens it for append. `tasker task review` writes it.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/logs/verify-run-<number>/`                                   | The logs of verify run `<number>` of one attempt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `<dataRoot>/artifacts/<issue slug>/attempt-<N>/logs/verify-run-<number>/verify-<position>.log`              | The log of the verify command at position `<position>` of the configured list, from 1. `tasker task verify` writes it, and `tasker task show-verify` reads it.                                                                                                                                                                                                                                                                                                                                                                                    |
| `<dataRoot>/prompts/`                                                                                       | The prompt archive. It is outside `artifacts/` because one prompt version serves many tasks.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `<dataRoot>/prompts/<version>.md`                                                                           | One file for each prompt version.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `<dataRoot>/tasker.db`                                                                                      | The SQLite database of the task store.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `<dataRoot>/roles.db`                                                                                       | The role database, a SQLite file. If it is missing, `tasker spec-planner start`, `tasker spec-planner end`, `tasker ticket-planner start` with an initial name, `tasker ticket-planner handoff`, `tasker ticket-planner name`, `tasker orchestrator start` and `tasker orchestrator handoff` make it and its parent folders.                                                                                                                                                                                                                      |
| `<dataRoot>/<repo slug>/<milestone slug>/`                                                                  | The milestone folder for one planned work item.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/`                                                    | The folder for spec planners of the milestone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/final`                                               | `tasker spec-planner approve` makes the link to the latest approved spec in its planner's `final/` folder. It stays after the first approval. Its relative target path works after a data root move. Callers need no planner number. Path helpers give the path and make no folders or links.                                                                                                                                                                                                                                                     |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/`                                                | The folder of spec planner number `<n>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/spec/`                                           | The folder of the working spec. A start can copy the approved spec and the handoff note into it.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/spec/spec.md`                                    | The working spec. `tasker spec-planner write` writes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/drafts/`                                         | The draft files, with the orchestrator layout. See [planner-subagent.md](../planner-subagent/planner-subagent.md#the-prompt).                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/drafts/spec.md`                                  | The draft of the working spec. The spec planner writes it for `tasker spec-planner write`.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/proposals/`                                      | The queue of the spec planner for its pane proposal files and its work records. It holds the outside folder. See [pane-proposals.md](../shared/pane-proposals.md#the-kind-of-a-file).                                                                                                                                                                                                                                                                                                                                                             |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/proposals/outside-spec/`                         | The outside folder of the spec planner, with one file for each outside proposal. Only the spec planner writes there.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/questions/`                                      | The retained question files of the spec planner's queue.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/questions/question-states.md`                    | The retained question queue table for this spec planner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/decisions/`                                      | The decision artifacts of the spec planner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/decisions/<question id>-<decision reference>.md` | One exact spec planner decision and its source. Pane decisions use `pane-d<n>`; tab decisions use `tab-<n>`, as [the question file rule](../question-pane/question-pane.md#the-question-file) assigns them.                                                                                                                                                                                                                                                                                                                                       |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/writer/`                                         | The input files of the approved write actions of the spec planner. See [question-pane.md](../question-pane/question-pane.md#write-input-file).                                                                                                                                                                                                                                                                                                                                                                                                    |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/final/`                                          | A reserved path for the spec planner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/final/spec.md`                                   | The complete spec revision that the spec planner approved. The spec planner writes it before `tasker spec-planner approve`.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `<dataRoot>/<repo slug>/<milestone slug>/spec-planners/<n>/final/handoff.md`                                | The handoff note made from the latest approved spec. The spec planner writes it after its review rounds.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/`                                                   | The folder of the milestone planner. It has one folder for each run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/`                                               | The folder of run `<n>` of the ticket planner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/decisions/`                                     | The decision artifacts of the ticket planner. [The question file rule](../question-pane/question-pane.md#the-question-file) gives the file names.                                                                                                                                                                                                                                                                                                                                                                                                 |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/writer/`                                        | The input files of the approved write actions of the ticket planner. See [question-pane.md](../question-pane/question-pane.md#write-input-file).                                                                                                                                                                                                                                                                                                                                                                                                  |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/outside-spec/<n>`                                   | The outside link of spec planner number `<n>`. The spec planner makes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/request.md`                                     | The worked-out request of a ticket set planner. The session writes it. See [planner.md](../planner.md#the-request).                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/ticket-list.md`                                 | The ticket list of the milestone or of the request. A ticket list subagent writes it. See [planner.md](../planner.md#the-ticket-list).                                                                                                                                                                                                                                                                                                                                                                                                            |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/list-yes.md`                                    | The record of the yes of the user to the ticket list. The ticket planner writes it. See [planner.md](../planner.md#the-record-of-the-yes).                                                                                                                                                                                                                                                                                                                                                                                                        |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/points-<number>.md`                             | The points that a follow up spec planner must add to the spec. The ticket planner writes the file. See [planner.md](../planner.md#the-hold-of-the-planned-tickets).                                                                                                                                                                                                                                                                                                                                                                               |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/questions/`                                     | The ticket planner's own questions folder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/questions/question-states.md`                   | The ticket planner's question queue. `tasker ticket-planner start` or `tasker ticket-planner name` makes the state table with no question row. The ticket planner then writes its rows.                                                                                                                                                                                                                                                                                                                                                           |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/drafts/`                                        | The draft files and reports of the ticket planner's planner subagents.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/proposals/`                                     | The queue of the ticket planner with its pane proposal files and its work records. See [pane-proposals.md](../shared/pane-proposals.md#the-folder-and-the-name).                                                                                                                                                                                                                                                                                                                                                                                  |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/proposals/<number>.md`                          | One pane proposal file or one work record. The field `File kind` gives the kind. See [pane-proposals.md](../shared/pane-proposals.md#the-kind-of-a-file).                                                                                                                                                                                                                                                                                                                                                                                         |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/proposal-states.md`                             | The states of the work records, the pane proposal files and the outside proposals of the ticket planner. See [planner-subagent.md](../planner-subagent/planner-subagent.md#the-proposal-state-file).                                                                                                                                                                                                                                                                                                                                              |
| `<dataRoot>/<repo slug>/<milestone slug>/ticket-planner/<n>/handoffs/`                                      | The handoff files of the ticket planner. The old session of a handoff makes the folder. No tasker command makes it. See [handoff.md](../shared/handoff.md#the-handoff-file).                                                                                                                                                                                                                                                                                                                                                                      |
| `<dataRoot>/<repo slug>/<folder name>/orchestrator/`                                                        | The orchestrator folder of one orchestrator. `tasker orchestrator start` makes its missing folders and its question state file. The orchestrator makes a missing `questions/`, `proposals/`, `handoffs/` or `drafts/` and writes the files. Its planner subagents, their issue-draft and issue-post subagents write only in `drafts/`. [The layout migration](#layout-migration) can move the files of this folder. Apart from that, tasker makes, reads and changes nothing there. See [limits.md](../shared/limits.md#the-orchestrator-folder). |
| `<dataRoot>/<repo slug>/<folder name>/orchestrator/questions/`                                              | One question file for each open question of the orchestrator. See [question-pane/question-pane.md](../question-pane/question-pane.md#the-question-file).                                                                                                                                                                                                                                                                                                                                                                                          |
| `<dataRoot>/<repo slug>/<folder name>/orchestrator/questions/question-states.md`                            | The question state file of the orchestrator. `tasker orchestrator start` makes it. See [The question file](../question-pane/question-pane.md#the-question-file).                                                                                                                                                                                                                                                                                                                                                                                  |
| `<dataRoot>/<repo slug>/<folder name>/orchestrator/decisions/`                                              | The folder of the decision artifacts of the orchestrator. `tasker orchestrator start` makes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `<dataRoot>/<repo slug>/<folder name>/orchestrator/proposals/`                                              | One proposal file for each item of planning work. The folder also holds the files of ended items. See [planner-subagent/planner-subagent.md](../planner-subagent/planner-subagent.md#the-proposal-file).                                                                                                                                                                                                                                                                                                                                          |
| `<dataRoot>/<repo slug>/<folder name>/orchestrator/proposal-states.md`                                      | The states of the proposal files of the orchestrator. See [planner-subagent/planner-subagent.md](../planner-subagent/planner-subagent.md#the-proposal-state-file).                                                                                                                                                                                                                                                                                                                                                                                |
| `<dataRoot>/<repo slug>/<folder name>/orchestrator/drafts/`                                                 | The files of each new draft of the planner subagents of the orchestrator. See [planner-subagent/planner-subagent.md](../planner-subagent/planner-subagent.md#the-prompt).                                                                                                                                                                                                                                                                                                                                                                         |
| `<dataRoot>/<repo slug>/<folder name>/orchestrator/handoffs/`                                               | The handoff files `<number>.md` of the orchestrator. Older files have a dated name. See [handoff.md](../shared/handoff.md#the-handoff-file).                                                                                                                                                                                                                                                                                                                                                                                                      |
| `<dataRoot>/<repo slug>/<folder name>/orchestrator/writer/`                                                 | A reserved path for the orchestrator. `tasker orchestrator start` makes the folder, and nothing writes in it yet.                                                                                                                                                                                                                                                                                                                                                                                                                                 |

[The orchestrator folder](../shared/limits.md#the-orchestrator-folder) defines `<folder name>`. For a milestone scope,
the orchestrator folder is in the milestone folder of its milestone.

`<slug>` and `<repo slug>` come from the repo key, and they are the same path slug.
[version-control.md](version-control.md) describes the repo slug.

The milestone slug is the path slug of the full name of a milestone, in lower case. For example, `M32 — Initial Planner`
gives `m32-initial-planner`. `pathSlug` itself keeps the case, because other code uses it too. The text `m32` is the
slug of a milestone, as [the glossary](../shared/GLOSSARY.md) says, and it is another value.

A path helper accepts a repo slug only when `pathSlug` gives it back with no change. It accepts a milestone slug only
when the slug is also in lower case. The same rule holds for a folder name. For each other value, it gives an error and
no path. A helper that takes the full name makes the slug.

The spec planner builds the spec with the user. The ticket planner delegates ticket drafts from the approved spec to
planner subagents. The shared path helper gives the milestone paths without making folders or links. The setup of the
data root does not make the repo clone folders under `clones/`. Provision makes those folders. tasker never changes or
deletes a file in `prompts/`.

`tasker spec-planner start` creates the milestone folder and the numbered spec-planner folder. In that folder, it makes
the four common folders of a role folder and `spec/`, `decisions/` and `final/`. Each start makes the folder of a new
number. The command also makes `questions/question-states.md` with the table header and no question row. If the state
file or decision artifacts exist, a start keeps them. `tasker spec-planner start` does not create `ticket-planner/` or
`spec-planners/final`. If `ticket-planner/<n>/proposals/` is missing, the ticket planner makes it, as
[pane-proposals.md](../shared/pane-proposals.md#the-folder-and-the-name) says. `tasker spec-planner approve` makes
`spec-planners/final`. See the [start procedure](../../../skills/tasker/references/spec-planner.md#tasker-spec-planner)
and the [approval command](../../../skills/tasker/references/spec-planner.md#tasker-spec-planner-approve).

With an initial name, `tasker ticket-planner start` makes the run folder `ticket-planner/<n>/`. Here, `<n>` is the
number of the new run. In that folder, it makes the four common folders of a role folder and `decisions/`. It also makes
`questions/question-states.md` with the table header and no question row. It keeps each folder and file that exists. It
changes nothing in the folder of another run. It makes no `ticket-list.md` and no outside link.
`tasker ticket-planner handoff` makes no folder and no file here. The start of the run or `tasker ticket-planner name`
made them. See the [start of a ticket planner](../../../skills/tasker/references/ticket-planner.md#what-a-start-does).

If the tab does not open, for example, a start makes the run folder and then stores no row. The next start then gets the
same run number. It uses this folder and keeps its files.

Without an initial name, `tasker ticket-planner start` makes no folder. `tasker ticket-planner name` then makes the
folder `<dataRoot>/<repo slug>/<name slug>/` and the run folder `ticket-planner/1/` in it. The run folder gets the same
folders and the same question state file. If an entry exists at the path of the first folder, the command stops and
changes nothing there. If the command cannot store its rows, it removes the folder that it made.

`tasker orchestrator start` makes the orchestrator folder. In that folder, it makes the four common folders of a role
folder and `decisions/`. It also makes `questions/question-states.md` with the table header and no question row. It
keeps each folder and file that exists. It makes no `handoffs/`, because the orchestrator makes that folder before its
first use. See the [start of an orchestrator](../../../skills/tasker/references/orchestrator.md#what-a-start-does).

A role folder is `spec-planners/<n>/`, `ticket-planner/<n>/` or `orchestrator/`. Each role folder has the common folders
`drafts/`, `questions/`, `proposals/` and `writer/`. It also has `decisions/` and the question state file. The start
commands make all of them. For a ticket set planner, `tasker ticket-planner name` makes them. A role folder on disk can
lack some of them, for example when its orchestrator started without the command.

`proposals/` is the one queue of the planning work of the role. It is the place of the pane proposal files and the work
records of the role. [The kind of a file](../shared/pane-proposals.md#the-kind-of-a-file) gives the field that names the
kind of each file.

Each run of the ticket planner has its own number, and its folder is `ticket-planner/<n>/`. The first run of a milestone
slug has the number 1. A start after a forced end makes a new run with the next number. A handoff is no new run, so it
keeps the number and the folder. A ticket set planner uses the same layout with run 1.

The ticket planner works in the folder of its own run. The run number of the question ids of the ticket planner is the
same number. [Terms](../question-pane/question-pane.md#terms) gives the form of the ids.
[A new run after a forced end](../planner.md#a-new-run-after-a-forced-end) says how a new run continues the work of the
older runs.

An outside link is `ticket-planner/outside-spec/<n>`, next to the run folders. Here, `<n>` is the number of the spec
planner. The link leads to `proposals/outside-spec` in the folder of that spec planner. The spec planner makes its
outside folder and its outside link, as
[The outside folder and the outside link](../shared/pane-proposals.md#the-outside-folder-and-the-outside-link) says.

`writer/` of a spec planner or a ticket planner holds the input files of the approved write actions of that role.
[The input-file definition](../question-pane/question-pane.md#write-input-file) gives the place of each file. If the
folder is missing, the write subagent makes it. The file stays there after the action, as
[The artifact rule](../shared/limits.md#the-artifact-rule) says, and no session moves it. `tasker orchestrator start`
makes `writer/` of an orchestrator, but nothing writes in it yet. It stays a reserved path.

No `tasker` command makes a `proposal-states.md`.
[The proposal state file](../planner-subagent/planner-subagent.md#the-proposal-state-file) says which session makes it.

SQLite runs in WAL mode (write-ahead log). It also makes `tasker.db-wal` and `tasker.db-shm` next to the database file.
The store of the role database also uses WAL and makes `roles.db-wal` and `roles.db-shm` next to its database file. Do
not delete these files while a tasker process runs.

The task store and the store of the role database use separate database files and separate schema versions. The task
store never makes `roles.db`. The store of the role database never changes `tasker.db`.

## The role database

The role database is `<dataRoot>/roles.db`. It has the tables `roles`, `role_sessions`, `spec_planner_approvals` and
`layout_steps`. [Database schemas](database-schema.md) gives the rule for the names of its tables and columns. Each time
in it is ISO 8601 text in UTC with milliseconds. Only tasker commands write to it.

The table `roles` has one row for each role. The column `role_type` holds the type of the role, for example
`spec-planner`. The row of a spec planner also has its repo key, its milestone slug, its initial name and its planner
number. The column `ended` holds the mark that the work of the role ended.

Each start makes a new spec planner, with one row in `roles` and one row in `role_sessions`. If the newest spec planner
of the milestone is open, `tasker spec-planner start` stops with an error. It adds no row to the open spec planner and
does not use its folder again. The number of a new spec planner is 1 more than the highest number for the repo key and
the milestone slug, or 1 if there is none. A spec planner that an older tasker stored can have more than one start. The
row in `role_sessions` holds the start values of the session. With `--no-session`, `tasker spec-planner start` stores
only `subagents`, and the other six columns are NULL. The current session goes on with its own values, and tasker does
not know them.

The column `ticket_planner_run` is for a ticket planner. It holds its run number, which counts the ticket planners of
one repo key and one milestone slug from 1. The column `end_kind` holds `normal` or `forced` for an ended spec planner
or ticket planner.

With an initial name, `tasker ticket-planner start` stores the number of the new run. This number is 1 more than the
highest run number for the repo key and the milestone slug. If there is no run, the number is 1. The row of a ticket set
planner also counts, because its folder is `ticket-planner/1/`. `tasker ticket-planner name` stores the run number 1. No
other command writes a value to `ticket_planner_run`. This column is NULL in each row of a spec planner. One milestone
can have several ticket planner rows, so the table does not refuse a second one.

The column `ticket_planner_no_milestone` says that a ticket planner has no milestone. `tasker ticket-planner name`
stores 1 in `ticket_planner_no_milestone`. Each other row holds 0. A row that an older schema version stored also
holds 0. `tasker ticket-planner handoff` reads this column. For the value 1, its start prompt gives no data of a
milestone. The start prompt for a milestone gives the folder of each older run, and it leaves out each run with the
value 1.

`tasker spec-planner end` writes `end_kind` for a spec planner, and `tasker ticket-planner end` writes it for a ticket
planner. `end_kind` is NULL for an open role. It is also NULL for a spec planner that an older tasker ended.

The end mark and the kind of end are one value. One step writes them, and one step removes them. The first end counts,
so a later end does not change the kind. If a tab close fails, only the run that wrote them removes them.

The row of a ticket planner in `roles` has the type `ticket-planner`, its repo key, its milestone slug, its initial name
and its run number. Its planner number is NULL. After a start, its row in `role_sessions` has the IDs of the new tab and
its pane. For a ticket set planner, the column `milestone_slug` holds its name slug.

Without an initial name, `tasker ticket-planner start` does not open the role database and stores no row.
`tasker ticket-planner name` stores both rows. The row in `role_sessions` has the values of `HERDR_TAB_ID` and
`HERDR_PANE_ID` of the session, and its report pane is NULL. `tasker ticket-planner name` stores the values of its
option `--start-values`. The start prompt gives them to the session. A resume of the session changes no row.

With an initial name, `tasker ticket-planner start` looks for a ticket planner with the same repo key and milestone
slug. The lookup takes an open row before an ended row, and then the row with the highest ID. It also gives the kind of
end. For `tasker spec-planner start` and `tasker spec-planner end`, a ticket planner with a forced end does not count as
a started ticket planner.

`tasker ticket-planner start` stops for an open row and for a row with a normal end. An ended row with no kind also
stops it. A row with a forced end does not stop the command. The command then makes a new run with a new row in `roles`
and a new row in `role_sessions`. It changes no old row. `tasker ticket-planner handoff` needs an open row. If it finds
none, it stops.

With an initial name, `tasker ticket-planner start` stores both rows after it opens the tab and before it starts the
session. If tasker stops during the session start, the rows already name the tab. So no session of such a start runs
without a row. If the session start fails with the code `agent_name_taken`, no session runs, and the command removes
both rows. After each other start error, a session can run, so the rows stay.

A handoff of a ticket planner keeps the row in `roles` and adds one row to `role_sessions`.
`tasker ticket-planner handoff` stores this row at the same point of the start. After the code `agent_name_taken`, the
command removes only the new row. After each other start error, the new row stays. `tasker ticket-planner handoff` and
`tasker orchestrator handoff` store the values of the new session, and not those of the old session.

A later session of a ticket planner gets no row if it starts without the command.
[The start of a herdr session](../../sessions.md#the-start-of-a-herdr-session) gives that start, for example after a
crash. The newest row then names the tab, the pane and the start values of an older session. A later handoff uses these
start values.

`tasker ticket-planner close-tab` finds the old session by its pane ID and records no end. If the newest row of the
ticket planner has this pane, the command stops. The command makes no role database and changes no row of a ticket
planner.

`tasker ticket-planner end` stores the mark in `ended` and the kind in `end_kind` in one write. The kind is `normal`, or
`forced` with `--force`. After this write, the command closes the tab of the newest row in `role_sessions`. If the close
of the tab fails, the command removes the mark and the kind that it stored. If the ticket planner already ended, the
first end stays. This also holds after a failed close. The command makes no role database.

`tasker ticket-planner show` reads the rows of a ticket planner in `roles` and `role_sessions`.
`tasker ticket-planner show-proposals` reads the row of a ticket planner in `roles` and its queue `proposals/`. It also
reads the outside proposals behind each outside link and the file `proposal-states.md` of the run folder. The two
commands change none of them and make no role database.

Only `tasker ticket-planner start`, `tasker ticket-planner name` and `tasker ticket-planner end` change the state of a
ticket planner in the role database. `tasker name-codex-session` changes only a row in `role_sessions`.

The row of an orchestrator in `roles` has the type `orchestrator`, its repo key, its name slug and its initial name. The
name slug is the initial name by the rule of the milestone slug. The column `milestone_slug` holds it, also for a ticket
set. The planner number, the run number and the kind of end are NULL. No command ends an orchestrator, so its row stays
open.

One orchestrator is all starts of `tasker orchestrator start` with the same repo key and the same name slug. A second
start uses the open row in `roles` and keeps its first initial name. It adds one row to `role_sessions`, with the start
values of the new session. The function `findOrchestrator` gives the open row with the IDs and the own name of its
newest session.

`tasker orchestrator start` stores the rows after it opens the tab and before it starts the session. If the session
start fails with the code `agent_name_taken`, the command removes its row in `role_sessions`. If the orchestrator has no
other row there, the command also removes the row in `roles`. After each other start error, a session can run, so the
rows stay.

`tasker orchestrator handoff` needs an open row. If it finds none, it stops. A handoff of an orchestrator keeps the row
in `roles` and adds one row to `role_sessions`. The command stores this row at the same point of the start. After the
code `agent_name_taken`, `tasker orchestrator handoff` removes only the new row. After each other start error, the new
row stays. The command makes no folder.

The column `orchestrator_own_name` holds the own name of the session of an orchestrator. It is NULL for each other role
and for a row that an older schema version stored. `tasker orchestrator handoff` gives the new session the own name of
the newest row. If this name is NULL, the command finds the name as
[The own name of the new session](../../../skills/tasker/references/orchestrator.md#the-own-name-of-the-new-session)
says.

A row of an orchestrator proves a start with one of the two commands. It does not prove that a session runs. A session
that starts without a command gets no row. The newest row then names the tab, the pane and the start values of an older
session.

The table `role_sessions` has one row for each start of a role, with a link to the row of the role. The row has the tab
ID, the pane ID, the report pane and the start time. The report pane is the value of `--report-to`, or NULL without this
option. The row with the highest ID is the current session of the role. If the migration moved a start from an older
schema version, its start time is NULL, because the old row had none.

The row also has seven columns for the start values of the session. The start values of a session are its base values
with the overrides of the start on top. The base values are the values of the role entry. For
`tasker ticket-planner handoff` and `tasker orchestrator handoff`, they are the start values of the newest row of the
role, if none of the five values is NULL. The five values are `provider`, `model`, `effort`, `config` and `subagents`.
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) defines an override.

| Column                | What it holds                                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session_id`          | The random UUID that tasker made for the session. `claude` and `pi` get it with `--session-id`.                                                                                           |
| `provider_session_id` | The session ID that the provider made. NULL for `claude` and for `pi`, because both use the session ID of tasker. For `codex`, it is the Codex ID, or NULL until the name step stores it. |
| `provider`            | The provider of the session.                                                                                                                                                              |
| `model`               | The model of the session.                                                                                                                                                                 |
| `effort`              | The effort of the session.                                                                                                                                                                |
| `config`              | The `config` of the session as JSON text, with no default filled in. `{}` if there is none.                                                                                               |
| `subagents`           | The model and the effort of each subagent of both levels as JSON text.                                                                                                                    |

Two rows cannot have the same session ID. A row that an older schema version stored has NULL in each of these columns.

The Codex ID is the ID that Codex makes for a session. A new Codex session stores it in its row with
`tasker name-codex-session` and the option `--session-id`. This is a part of
[the name step](../../sessions.md#the-name-step-of-a-codex-session). If the command cannot get or store the ID, the
column stays NULL. The name step says what the session then does. `tasker ticket-planner name` stores the ID together
with the new row. If it cannot get the ID, it stops and stores no row.

The row holds one set of subagent values, as they were at the start. The row is a history of the start, so a later
change of the configuration does not change it. A subagent start reads the configuration again, so a subagent can run
with other values. tasker stores no row for a subagent. No table holds the runs of subagents.

Each start of a spec planner stores a tab ID and a pane ID. A start that opens a new tab stores the IDs of this tab. A
start in the current terminal and a start with `--no-session` store `HERDR_TAB_ID` and `HERDR_PANE_ID` of the shell that
runs the command. This also holds for `--new-tab` together with `--no-session`. If `HERDR_TAB_ID` is missing or blank,
the stored tab ID is NULL.

The table `spec_planner_approvals` has one row for each approval, with a link to a row of `roles` and the time of the
approval. The approvals and the end mark belong to the spec planner, not to one start. tasker reads the approvals in the
order of their times. For equal times, the approval ID sets the order.

For a repo key and a milestone slug, `approve`, `end`, `show-spec`, `write` and `show-handoff` use the spec planner with
the newest start. If no such spec planner exists, each of these commands stops with an error. If its work ended,
`approve` stops, and `end` does all its steps again. `start` uses the same spec planner to find out whether an open one
exists.

The question files and the question state file of a spec planner or of a ticket planner own its question queue. The role
database stores no question state.

The table `layout_steps` has one row for each layout step that ran, with its number and the time of the row.
[Layout migration](#layout-migration) describes the steps.

Schema version 2 adds the table `layout_steps` and puts each stored milestone slug in lower case. Schema version 3 moves
the rows of `spec_planner_records` into `roles` and `role_sessions`, links each approval to `roles` and removes the old
table. The end mark of a moved spec planner is the mark of its newest start. Schema version 4 gives the column
`ticket_planner_end_kind` the name `end_kind`. Schema version 5 adds the column `ticket_planner_no_milestone`. Schema
version 6 adds the seven columns of the start values to `role_sessions`. It also adds the index that refuses a second
row with the same session ID. Schema version 7 adds the column `orchestrator_own_name` to `role_sessions`.

### The change from `planner.db`

Each command that opens the role database first makes the change from `planner.db`. If `planner.db` exists and
`roles.db` does not, tasker renames `planner.db` to `roles.db`. This change comes before the schema migrations and the
layout steps. Each committed row stays, also a row that is only in `planner.db-wal`. After the change, `planner.db`,
`planner.db-wal` and `planner.db-shm` do not exist. The change never replaces a `roles.db` that exists.

If tasker cannot open or rename `planner.db`, the command prints the error on stderr and exits with code 1. The rows
then stay in `planner.db`, and tasker makes no `roles.db`.

This change is no layout step. The reason: the table of the layout steps is in this same file. So
[the rule for an issue that moves a file](../issue-subagents.md#the-scope-of-a-ticket) does not cover it.

Two commands must not make this change at the same time. After the change, two processes can use the role database at
once.

## `tasks` table

The table has one row for each task. All times are ISO 8601 text in UTC, for example `2026-01-01T00:00:00.000Z`.

A task is active when its state is not terminal (`finished` and `cancelled`). The store allows one active task for each
pair of repo and issue. A partial unique index on the active rows keeps this rule, so it holds for raw SQL too.

An issue can have many tasks over time, one for each attempt. The attempt count covers all repos.

The column `synced_base_tip` holds the commit id of the base tip that the task branch was last built on. Schema version
13 adds it. The rows that exist then hold NULL.

The column `parent_task_id` holds the id of the parent of a stacked task, or NULL for a task that is not stacked. The
column has no foreign key. Schema version 14 adds it. `tasker task update-branch` changes the column after the parent
landed: it sets the parent of the end task of the walk, or NULL.

The migration fills it for each row that exists. In a row with the base `refs/heads/<x>`, the value is the highest id of
a task of the repo whose branch is `<x>`. That task can be in any state. A task whose parent already finished keeps its
link, so that `tasker task update-branch` can still move it onto the base that the walk ends on. In each other row, or
with no such task, the value is NULL.

The column `accepted_revision` holds the revision that the last `tasker task accept` of the task stored, or NULL for a
task with no accept. `tasker task accept` writes it in the same transaction as the `accepted` event, so the two agree.
Nothing clears it. `tasker task merge` compares the tip of the task branch with it. Schema version 15 adds it. The
migration fills it once for each row that exists, from the revision of the newest `accepted` event of the task. Code
reads the column and never the event, as the rule of the `events` table says.

The columns `undo_before_head`, `undo_after_head` and `undo_synced_base_tip` hold values that
`tasker task update-branch --undo` reads. A run that moves the head writes these columns. A run with `--base` also
writes them when the head does not move. `undo_before_head` is the head before the sync step, and `undo_after_head` is
the head after the run. `undo_synced_base_tip` is the synced base tip before the run, or NULL. Schema version 16 adds
them. The migration writes no value, so the rows that exist hold NULL.

The columns `undo_before_base`, `undo_before_parent_task_id`, `undo_after_base` and `undo_after_parent_task_id` hold
base and parent values for an undo record from `--base`. A run with `--base` writes them even when the head does not
move. Undo restores the before values and stores the reverse values. Schema version 24 adds these columns. Existing rows
hold NULL, which keeps the undo behavior they had before.

The column `tracker_marked` is 1 when the task marked the issue in progress on the tracker, and 0 if not. A passed
`in_progress` write sets it in the same transaction as its `tracker_update` event. A passed `clear_in_progress` write
sets it to 0 in the same transaction as its event. A failed clear keeps it at 1. For a GitHub issue, `tasker task abort`
reads this column to decide whether to remove the in-progress label. After a passed clear, a later abort leaves the
label alone because another task can add it. For a Jira issue, abort reads the column to decide whether to move the
issue to `issueTracker.abortStatus`. Schema version 17 adds it. The migration fills it once for each row that exists: it
is 1 when the task has a `tracker_update` event with the action `in_progress` and the result `ok`. Code reads the column
and never the event, as the rule of the `events` table says.

The column `card_marked` is 1 after a successful start move of the card to the in-progress option, and 0 if not. Schema
version 25 adds it with default 0. The migration does not backfill existing task rows. A successful `board_in_progress`
write sets it in the same transaction as its `tracker_update` event. No write clears it. The reason for a separate
column: `tracker_marked` means that the task added the label or moved the Jira status.

The column `published_revision` holds the last task branch revision that tasker recorded on `origin`, or NULL before the
first recorded publication. Schema version 19 adds it. Existing task rows get NULL. Later pushes read this column
instead of the event. Publication writes the revision, the state `pushed`, the `published` event and the run-marker
removal in one transaction. This keeps the stored revision and task state in sync.

The column `reopen_start_head` holds the worktree HEAD from the start of a reopen that has not recorded its resync yet.
Schema version 20 adds it. Existing task rows get NULL. `startReopen` writes the head with the move into `refining`, its
feedback transition event and the run marker in one transaction. After resync, `completeReopen` records
`synced_base_tip` and clears `reopen_start_head` and all update-branch undo columns in one write. It keeps
`accepted_revision`, `published_revision`, `pr_number` and `pr_url`.

If the process stops before `completeReopen`, `resume` or eligible `approve-credits` restores the saved head under the
repo lock before returning the task to its origin. The move and the `resume` event clear `reopen_start_head` in one
transaction. A retry of a failed reopen also restores the saved head under the repo lock before returning the task to
its origin, which can be `accepted`, `pushed` or `in_peer_review`. The retry event, state move and clear of
`reopen_start_head` share one transaction. A failed restore keeps the task state and recovery head. If the column is
NULL, the resync was recorded, so recovery keeps the current worktree state.

The nullable integer column `pr_number` holds the number of the pull request tasker recorded for the task, or NULL when
there is no record. Schema version 21 adds it. Existing task rows get NULL. `tasker task open-pr` writes the number, the
`pr_opened` event, the move from `opening_pr` to `in_peer_review` and the run-marker removal in one transaction.
`tasker task push` writes the same data in one transaction when it moves the task from `pushed`. This keeps the PR
number, link, event, state and marker in sync. Later code reads `pr_number`, not the event, because events are an audit
log and not data.

The nullable text column `pr_url` holds the link of that pull request. When there is no record, the column holds NULL.
Schema version 28 adds it. The migration fills it once from the newest `pr_opened` event of each task that has a PR
number. tasker writes it in the same transaction as `pr_number`. `tasker task show` reads the column, not the event.

The nullable text column `merge_origin` holds the state that a merge started from: `accepted` for a trunk merge, or
`in_peer_review` for a PR merge. Schema version 22 adds it. The migration backfills only tasks still in `merging`, and
tasks in `failed` or `interrupted` whose latest move into that state came from `merging`. For each task, it reads the
latest transition into `merging` and copies its `from` value only when it is `accepted` or `in_peer_review`. If the
latest transition is missing or has another `from` value, the column stays NULL, even when an earlier merge start had a
valid origin. Other tasks keep NULL.

Merge start writes `merge_origin`, the move into `merging`, its `transition` event and the run marker in one
transaction. If the run fails or is interrupted, later state changes keep `merge_origin`, so retry and resume can read
the saved source from this column. Merge completion writes `landed`, clears `merge_origin`, removes the run marker and
appends its completion event in one transaction. A trunk merge writes `landed`; a completed PR merge writes `merged`.
The PR completion event records the forge's confirmed result for audit. Code reads `merge_origin` from the task row, not
from the event log.

If a database of version 3 holds two active rows for one pair, the upgrade to version 4 fails and the file stays at
version 3.

## `events` table

The table is an append-only log. Each event belongs to one task. See
[Writes from more than one process](#writes-from-more-than-one-process).

- Events are for troubleshooting and audit. Except in the last two cases of this list, code reads no event to decide
  what to do or to get a value.
- Each value that code reads back lives in a column of a table. A write of such a value can also copy it into its event,
  for audit.
- The migration that adds such a column can fill it once from the events. The tasks that exist then keep their values.
- A command that prints events for troubleshooting can read them, for example the `last event` line of
  `tasker task show`.

These reads of today break the rule. The issue of each read removes it:

- The [origin](tasks.md#retry) of a state and the error of a [failure](../../statemachine.md#failure-and-retry), from
  the last move into a state (#604).
- The feedback of a [refine](tasks.md#refine), the start head of an [update](tasks.md#update-branch) and the facts of a
  [pause](../../statemachine.md#pauses), from the last move into a state (#604).
- The verify run of a failure, from the `verify_run` event right before the last move into `failed` (#604).
- The reset time of the last [credits approval](tasks.md#approve-credits) (#605).
- The check "the plan is older than the last move" of [`tasker task approve`](tasks.md#approve) (#608).

Two triggers make the table append-only. An `UPDATE` or a `DELETE` on `events` fails. This holds for raw SQL too, not
only for the store functions. A later cleanup of old events (`retentionDays`) must drop or replace these triggers in a
new schema version.

## `plan_revisions` table

The table has one row for each plan that the assistant returned for a task. A revision is one such plan. A later
revision comes from the feedback of the user on an earlier one, or, with the source `review`, from the open findings of
a review, with the feedback of the user or none. With the source `review-feedback`, a revision comes from the feedback
of the user on the committed work of a task in `awaiting_work_review`. With the source `reopen`, it comes from the
feedback for a task in `accepted`, `pushed` or `in_peer_review`, after the task branch resyncs to its stored base.

These rules hold:

- No store function deletes a row. After the insert, only the approval of a row changes.
- The newest revision is the revision with the highest version.
- A task can have many approved revisions over its life. The pinned revision is the approved revision with the highest
  version.
- Only the newest revision can be approved. Only the pinned revision can lose its approval. The approve and the clear of
  an approval share one transaction with the state move and the event, so a refused move leaves no approval behind.
- The insert of a revision shares one transaction with its `plan_revision` event and the state move, so a refused move
  leaves no row behind.
- A question is resolved when the next revision has no question with the same id. The answer is the feedback of that
  next revision. A question that a `review` revision leaves out without feedback has no answer text. A question of the
  newest revision is open.

The table has no check on the source of a revision, because later tickets add sources.

### Plan files

Each revision keeps its own file, so a later revision never overwrites an earlier plan. The row is the record. The file
is a copy of the plan text for people to open in an editor.

tasker writes the file before it adds the row. As a result, each row has its file. A file with no row comes only from a
run that stopped between the two writes. The next run replaces that file. This is safe because the caller holds the task
lock, and the next version is always one more than the highest row.

tasker never changes or deletes the file of a revision that has a row.

## `sessions` table

The table has one row for each assistant session of a task. A session is one conversation of the assistant. A session
has the role plan, the role execute or the role review.

tasker writes the record before the run. [assistants.md](assistants.md#the-session-id) gives the reason. A continued
session reads its provider, model, effort and trust list (the trusted extensions of pi) from the record.
[assistants.md](assistants.md#new-and-continued-sessions) gives the reason.

A continued `pi` session also reads its reported model, and it runs on that model if the column holds one.

These rules hold:

- The record is written once. A second record with the same id writes nothing, also when the model, the effort or the
  trust list differ. A second record with another id is an error that names both ids. A second id hides the conversation
  that the task must continue.
- The column `provider` holds the id of the provider that ran the session. Schema version 29 changes the stored value
  `claude-code` to `claude` in this table and in `quota_events`. It changes no other value and no row of another
  provider. A stored error text of an old run can still hold `claude-code`.
- The column `provider_session_id` holds the id that a provider gives to a session. It is NULL until a provider gives an
  id. tasker stores no such id for `claude`, so the column stays NULL in each of its rows. A run sets this column once,
  after the record. The rule of the record covers the columns of the record. Schema version 18 adds it, and the
  migration fills no row.
- The `usage_total_` columns hold the last usage total of a session, in the four counters of `TokenUsage`. They are NULL
  until a provider gives a total. tasker stores no total for `claude` and `pi`, so they stay NULL in each of their rows.
  Each new total replaces them. Schema version 18 adds them, and the migration fills no row.
- The `trusted_extensions` column holds the trust list that the session recorded at its start. NULL reads as an empty
  list. Schema version 23 adds the column. The column stores each key as written, with no mask;
  [The precheck of extensions](assistants.md#the-precheck-of-extensions) gives this known limit.
- The `reported_model` column holds the reported model of a session. It is NULL until the first reported model of a run
  sets it, and a later run does not change it. A failed write does not stop the run. Each provider that gives
  `reportedModel` fills it, because the code that stores the column has no case for one provider. Today these are
  `claude` and `pi`. The migration that adds the column fills no row.
- A task has one plan session at most.
- A task has one execute session at most for each version of its plan. The execute runs of the pinned revision work in
  that session.
- The version is the key of an execute session. A refine after an approval gives a new version, so a new plan never
  continues the session of an old plan.
- The limit of this key: when the user runs `tasker task unapprove` and then approves the same version again, the
  execute runs continue the session of that version.
- A task has one review session for each review number. A review session is never continued.
- A review session is recorded for the rule of [assistants.md](assistants.md#the-session-id) that each session is
  recorded before its run. So the record can exist before the review row.
- `tasker task retry` deletes the plan or execute session that the next run must replace. It keeps review sessions,
  because a failed review has its own row and the next review uses the next number. Resume or eligible credits approval
  deletes the session of a paused review before it starts a new session under the same number. For plan and execute, a
  run that failed before its first turn recorded an id that no conversation holds. The next run must not continue that
  id, so retry deletes the row. A run of `tasker task execute` with no turn records no session.

## `execute_todos` table

The table holds the state of each todo of a plan revision. A todo is one step of the plan. `tasker task execute` works
on one todo in each turn of the execute session.

The states are in a table, as [the rule of the `events` table](#events-table) says. A todo is in progress or done. A
todo with no row is not started, so the table stores only the two other states. Only `tasker task execute` writes a
state, one turn at a time.

## `execute_fix_turns` table

The table holds the fix turn of a plan revision. A fix turn is one more turn of the execute session after each todo is
done. It gives the assistant the error of a failed verify run. `tasker task retry --resume-execute` queues it, and
`tasker task execute` runs it.

These rules hold:

- A revision has one fix turn at most. A new fix turn replaces the old one, also when the old one is done.
- A row with no done time is a queued fix turn. Only a queued fix turn can be marked done. A second done mark on a done
  fix turn is an error, and the first done time stays.
- The row holds the last lines of the log of the failed verify command. The sandbox of the run cannot read the data
  root, so the lines must travel in the row.

## `verify_runs` table

The table has one row for each verify run of a task. [phases.md](phases.md#the-verify-phase) defines a verify run and
the failing command of a run.

These rules hold:

- The runs of a task are numbered from 1. The number of a new run is the highest number of the task plus one. Another
  number is an error.
- The insert of a run shares one transaction with its `verify_run` event and the state move, so a refused move leaves no
  row behind.
- The row holds the commands that the run started, in order. A run that started no command holds an empty list.
- The row holds the position of the failing command of the run, from 1. A run with no failing command holds none. The
  position can be one more than the number of started commands. This happens when the deadline came before the failing
  command started. Then that command is not in the list of started commands, and it has no log.
  [phases.md](phases.md#the-verify-phase) gives the deadline rule.

The result of a run is one of these values:

| Result         | Meaning                                                                           |
| -------------- | --------------------------------------------------------------------------------- |
| `passed`       | Every command exited with 0, and the worktree was clean before and after.         |
| `failed`       | A command exited with another code, stopped by a signal, or failed to start.      |
| `timed_out`    | The deadline came.                                                                |
| `dirty_before` | The worktree had uncommitted changes before the first command, so no command ran. |
| `dirty_after`  | The commands passed but left uncommitted changes.                                 |

`tasker task verify` decides which result a run gets. The store only keeps it. The table refuses a result outside this
list.

The table does not store the paths of the logs. The paths derive from the run number and the position of a command, so
the store does not hold them.

## `reviews` table

The table has one row for each recorded review attempt. A row has the outcome `completed` or `failed`. Schema version 27
adds the `outcome` and `error` columns. Existing writers that insert only the original six columns create a completed
row with a NULL error, because those are the column defaults.

These rules hold:

- The reviews of a task are numbered from 1. The number of a new review is the highest number of the task plus one.
  Another number is an error.
- A completed row has a NULL error and findings in `review_findings`. Its row, findings, `review` event and state move
  share one transaction, so a refused move leaves no row behind.
- A failed row has a nonempty error and no findings. A failed attempt writes no `review` event. Its row, move to
  `failed`, run marker delete and transition event share one transaction. The transition event records the same error.
  An entry failure after the session write records only the failed row, and leaves the task in `awaiting_work_review`.
- A completed review stores the captured tip of the task branch, because its findings describe one tree. It uses the
  time just before transcript setup as `started_at`. A failed live review also stores that tip and the archived prompt
  version. The caller gives both times. The store does not take them from its clock. A failed live run uses its first
  assistant spawn time as `started_at`, or its failure time if the assistant never starts. Entry failure uses one time
  for both columns.
- The migration backfills a failed row for a review session without a matching row, except when the task is `reviewing`
  or when its current state is a review pause. A pause is skipped only when its last transition into that state came
  from `reviewing`. The row uses the session number and creation time for both review times. It uses empty strings for
  `revision` and `prompt`, and the error `the migration recorded a failed review for a session with no review row`.
- Before a review prompt is built, tasker checks for a session of the next number with no row. The failed row keeps that
  recovered session's number. It uses the session creation time for both review times, empty strings for `revision` and
  `prompt`, and the error `tasker recorded a failed review for a session with no review row`. The row joins that
  prompt's history. It has no `review` event. The new session for this run gets the next review number.
- The migration and each live write use a transaction. The migration changes the columns, backfilled rows and schema
  version as one unit. A failed write leaves the task state and review row unchanged.

## `review_findings` table

The table has one row for each finding of a review.

These rules hold:

- The position of a finding, from 1, is the id that the user types in `tasker task dismiss-review`.
- A finding is open until its dismissal.
- A dismissal is written once and needs a reason, because the next review reads it. After that the row does not change,
  and no store write deletes a row.
- A dismissal that names a missing finding or a dismissed finding writes nothing. The same holds when the dismissal
  names other findings that are open.
- A dismissal that names no finding is an error, and it writes nothing.
- An open finding still needs a decision of the user: a dismissal or a fix in a later plan. So the task stays in
  `reviewed` until no finding of the review is open, or until a refine promotes the findings to a plan.

## `default_base_branches` table

The table holds the learned default base branch of each repo.

A forget deletes the row only when it still holds the branch that tasker found missing. A value that another process
saved in the meantime stays.

[workspaces.md](workspaces.md#learned-default) says when tasker writes or deletes the row.

## `quota_events` table

The table holds one row for each repo. The row holds the last quota event of the repo as it came, the provider and the
time when tasker got the event. The rule for the column `provider` in [the `sessions` table](#sessions-table) also
covers the provider of this table.

A new quota event of the repo replaces the row. No task owns the row. As a result, the end of a session, the stop of a
task and the finish of a task do not delete it. No store function deletes a row.

The migration that adds the table follows [Schema versions](#schema-versions). Each write follows
[Writes from more than one process](#writes-from-more-than-one-process).

[assistants.md](assistants.md#quota) says when tasker writes the row.

## `locks` table

The table holds the named locks. A named lock stops two tasker processes from changing the same thing at the same time.
For example, two `tasker task start` runs in one repo both write the configuration of the bare clone, and git then fails
with a held `config.lock`.

There are two kinds of lock: one lock for the bare clone of a repo, and one lock for a task. Each change to the bare
clone of a repo (provision, fetch, push, worktree add and remove, branch delete) must hold the lock of that clone. Each
command that changes a task must hold the lock of that task. The two kinds are separate, so two tasks of one repo wait
for each other only while one of them changes the clone.

One process never takes the same lock two times. A second try is an error, not a wait.

A crash leaves the row of the lock. The next try finds that the process of the row is dead, and it takes the lock.

The check of the process works only on one machine. A `dataRoot` on a network drive that two machines share is not
supported.

## `run_markers` table

The table holds the run marker of a task in a spawning state. A spawning state is a state in which tasker runs a process
for the task. The marker records the tasker process that runs the task, so that tasker can find a run that died. A task
has one marker at most.

The tasker process decides if a run is alive, not the child. Tasker owns the run and records its end. A child with no
tasker has no one to record its end. So a run is dead when tasker is gone, also when the child still runs. The marker
keeps the pid of the child, so that a later command can stop a child that still runs.

The move into a spawning state and the write of the marker happen in one transaction. With two separate writes, a crash
between them leaves a spawning state with no marker, or a marker of a state that the task left. The move out of a
spawning state and the delete of the marker share a transaction for the same reason. The read of the run status holds
the write lock too. So the end of a run in another process cannot come between the read and the check of the process,
and a run that ended in the correct way never looks dead.

A command finds a dead run. The shared task lookup of the task commands does it before it gives the task to a command,
so `tasker task show` and `tasker task abort` find a dead run too. `tasker task status` does it for each task in a
spawning state before it lists the tasks. The step moves the task to `interrupted` and deletes the marker. If the child
of the run still runs, the step sends SIGTERM to the process group of the child. If the group still runs five seconds
later, the step sends SIGKILL. Then the step waits until the group is gone. [A dead run](tasks.md#a-dead-run) gives the
reasons and the limits.

These rules hold:

- A move into a spawning state is an error when the task has a marker. This holds also when the process of the marker is
  dead.
- When the child starts, the caller must add the pid of the child to the marker. Only the process that wrote the marker
  can add it.
- Each move to a state that is not spawning deletes the marker of any process, also a move to failed and an abort. A
  missing marker is not an error.

The marker uses the same check of a process as the [locks](#locks-table), so the limit of the locks applies.

## Schema versions

Version N means that the first N migrations ran. SQLite keeps N in `PRAGMA user_version`.

Each store runs the migrations that are missing from its database in one transaction. If one fails, the transaction
rolls back and that database's version does not change.

If a database has a newer version than tasker knows, tasker refuses it and does not change the file. The task database
and the role database keep independent versions.

To add a task schema version, append one migration to the task migration array. To add a schema version of the role
database, append one migration to the planner migration array. Never edit a migration that exists, because databases
that already ran it do not run it again.

For a conflict in the migration array in a rebase, see
[step 7 of the procedure](../task-subagent/rebase-conflicts.md#procedure).

## Layout migration

The layout migration moves existing files to their new paths after a change of the folder layout. It is apart from the
[schema versions](#schema-versions).

`layoutSteps` in `src/store/layout-steps.ts` is the list of the layout steps. The number of a step is its place in the
list, from 1. A new step goes at the end. No change edits, moves or removes an earlier step. A step moves files only
from a path that no current layout uses. A missing folder gives no move, so a fresh data root runs the same steps. Each
other read error stops the command.

A step can use the loaded configuration, and it can wait for a `gh` call. A failed `gh` call also stops the command.

[The scope of a ticket](../issue-subagents.md#the-scope-of-a-ticket) says which issue adds a step. For a conflict in the
list in a rebase, see [step 7 of the procedure](../task-subagent/rebase-conflicts.md#procedure).

### The run

Each command that opens the role database runs the missing steps after the schema migrations. A step with a row does not
run again. A run that passes prints nothing. After an error, the command prints the error on stderr, exits with code 1
and does no work of its own. The steps that finished before stay done, and the next command starts at the first missing
step.

A step is safe to run twice. The reason: SQLite cannot undo a move of files. So a stop can leave moved files and no row
for the step. No one tested this reason.

A known limit: a session that started before the change can write a file at an old path after the step ran. No later run
moves that file, because the step has its row. The user moves it by hand. No one tested this limit.

### A move

A move has an old path, a new path and an optional link target. Both paths are absolute. They differ, and neither path
is in the other. The old paths of two moves do not overlap, and no new path overlaps the old path of another move.
Otherwise, one file belongs to two moves, or the result depends on the order of the moves. Two new paths can overlap.

A link moves as a link and keeps its text. If the move gives a link target, the new link holds that text. The run
follows no link, and it does not move or change the file that a link names.

### The check

The check comes before the moves of a step and changes nothing. Each file has one of these cases:

- The source is missing: the run does nothing.
- The source and the target are one file: the run does not copy or delete it.
- The target is missing: the run moves the file.
- The target has the same content: the run deletes the source.
- The file has a conflict: the run stops.

A conflict has one or more of these reasons:

- The target differs.
- A path above the target is a file.
- Two sources have this target.
- The source is not a regular file or a link.

A conflict, a bad path, a failed read or an error of the step stops the run before a move of that step. The step gets no
row, and no later step runs. The error gives each problem of the check.

### Whole files

The run never writes over a file at a target. It deletes a source only after the target holds the same content. A target
path holds no file or the whole file. After a stop, each file is whole at its source, at its target or at both. The next
run moves the files that are left. A failed move stops the run at once.

A copy between file systems uses a temporary file in the folder of its target. A link that gets a new target text uses a
temporary link there in the same way. The name starts with `.tasker-layout-`. A stop can leave one. Before a new copy to
the same target, the run deletes it. A temporary file is no conflict.

The run makes each missing folder above a target. After a move with a file, it removes the empty folders at and under
the old path of that move. It removes no folder above the old path. If an old path holds only empty folders, they all
stay.

### One file with two paths

`lstat` can give the same device number and the same inode number for two paths. Then the two paths are one file or one
folder. This occurs, for example, on a file system that ignores the difference between upper and lower case. There,
`M32-Initial-Planner` and `m32-initial-planner` are one folder, and each file in it is its own target. For such a move,
the run renames the old path to the new path in one call. It copies nothing and deletes nothing.

Two hard links of one file also have the same two numbers. So the layout migration makes no hard link. With a hard link,
a stop can leave a source that no later run deletes. No one tested the rules of this section.

### The steps

Step 1 gives each milestone folder its lower case name. It never moves a folder in `clones/`, `artifacts/` or
`prompts/`, and it never renames `orchestrators/`. It changes no text of a file, so an absolute path of an old milestone
folder in a file stops working. A milestone folder can hold an old ad hoc folder, for example
`ticket-set-0123456789ab/`. Step 1 also moves the files of that folder.

Step 2 moves the files of `ticket-planner/` into `ticket-planner/1/` and each outside link to its new path. The target
of an outside link is relative, because an absolute target breaks when the milestone folder gets a new name. An empty
folder can stay at its old path. For example, a `ticket-planner/proposals/` that held an outside link can stay with its
empty folder `outside-spec/`, because step 2 moves each entry of `proposals/` on its own. The user can delete it.

Step 3 moves each old orchestrator folder `orchestrators/<name>/` of a configured GitHub repo to its new path. It reads
the milestone titles of the repo with `gh`, and only when such a folder exists. If the first word of a title is
`<name>`, the folder goes into the folder of that milestone. This compare ignores the case of the letters, and the first
matching title counts. If no title matches, the folder goes to `<name>/orchestrator/`, with the name in lower case.

A folder with a name that is no path slug stays in `orchestrators/`. Each folder of a Jira repo stays too. The same
holds for a repo that the configuration does not name. The user moves such a folder by hand. A file directly in
`orchestrators/` belongs to no orchestrator folder, so it stays. An empty `orchestrators/` can stay, and the user can
delete it.

If a read of the milestones fails, step 3 moves nothing for any repo. The step then has no row. The next command that
opens the role database tries again.

The new paths of the docs hold before the old files move. The files move at the first command that opens the role
database after the install of the new version. An orchestrator that starts between these two points does not find its
old files in the new folder. If it writes a file with the name of an old file and other content, the step later stops
with a conflict.

An orchestrator that runs during step 3 still uses its old path. A file that it writes there after the step stays there.
The user moves that file by hand. An absolute old path in a file or in a session stops working. No one tested the limits
of step 3.

Step 4 moves the input files of approved write actions of spec planners and ticket planners from `/tmp/tasker/` into
`writer/` of their role folders. The system can delete the files under `/tmp/tasker/`, for example at a restart. The
path of an old file names no data root. So the step starts at the question files and the decision artifacts of its own
data root. It moves a file only if a settled question of one role folder names the file in a command.

The file must also be newer than the text that names it. The write subagent writes an input file after the approval, so
the file is newer than its question. A question file also shows commands that the user did not approve. If such a
command names a draft, the draft is older than the question and stays.

Each other file stays with no change. Examples are a report, a file that no settled question names and a file that two
role folders name. A file also stays if its role folder is not in this data root.

The step has limits. If a draft changed after a settled question named it, the step can move the draft. If only the talk
with a ticket planner gave a command, the step does not find its file. If a copy of a data root keeps the file times,
step 4 in that copy can move the files of the user. An absolute old path in a question file or in a session stops
working. No one tested the limits of step 4.

The variable `TASKER_OLD_TEMP_DIR` names another folder in place of `/tmp/tasker/`. Only the tests set it, so no test
reads the real folder.

Step 5 moves the old pane proposal files of each ticket planner into the queue `proposals/` of the same run folder. The
old folder is `pane-proposals/` in `ticket-planner/<n>/`. The step moves each regular file with a name `<number>.md`.
Each other entry stays, for example a link, a folder or a file with another name. An empty old folder can stay, and the
user can delete it.

If no entry of the queue has the name of a file, the file keeps its name. If the name is taken, the file gets the next
free number. That number is 1 more than the highest number of both folders and of the numbers that the step already
gave. The step takes the old files in the order of their numbers. It changes no file of the queue.

If a file of the queue has the same bytes as an old file, it counts as the moved file. The step then removes the old
file. So the step can run again after a stop. If two old files have the same bytes as one file of the queue, the step
stops with a conflict. The reason of the conflict is that two sources have this target. Then each command that opens the
role database stops with this conflict. The user removes one of the two old files by hand.

A stop can come after the move of one of two old files with the same bytes. Then the next run removes the second one,
and the queue holds these bytes one time.

Step 5 changes no text of a file and no row of a state file. A moved file has no field for its kind, and
[A file with no field](../shared/pane-proposals.md#a-file-with-no-field) gives its handling.
[A row with an old path](../planner-subagent/planner-subagent.md#a-row-with-an-old-path) gives the rule for a row that
names an old path. A session that runs during the step can still write a file to the old folder. That file stays there.
The user moves it by hand to a free number in the queue.

## Writes from more than one process

Two tasker processes can use either database at once. Each connection uses a busy timeout, so a process that finds its
database locked waits instead of failing at once. SQLite has one case that does not use it. On a new file, the switch to
WAL upgrades a read lock to a write lock, and SQLite does not wait for that upgrade. As a result, each store tries the
switch again until the busy timeout ends. WAL lets readers work while the writer writes.

[The change from `planner.db`](#the-change-from-plannerdb) has its own limit for more than one process.

Task database writes, the starts, approvals and ends of spec planners, the starts and ends of ticket planners, the
starts of orchestrators, layout steps, and migrations for either database use `BEGIN IMMEDIATE`. This takes the write
lock before a read that guides a write, so another process cannot change the row between that read and its write. Two
processes that open a new database at the same time do not both run the same migration.

Task writes use `BEGIN IMMEDIATE` and keep each task event in the same transaction as its row change: the `created`
event with the new task row, and the `transition` event with the state change. Some commands write their own event with
`from` and `to` in place of the `transition` event, in the same transaction. The PR completion event `merged` follows
this rule. [tasks.md](tasks.md) gives each event and its data in the section for its command. The state machine checks
each edge in the same transaction as the write. An illegal edge writes no state change and no event.

An approval of a spec planner first takes the write lock. Then it reads the spec planner with the newest start and
stores the approval in the same transaction. An approval reads the clock after this read, immediately before it stores
the approval time. A process can wait for the write lock long enough for another start to become the newest. So the
approval time follows the read. These writes make no task event.

A start of a spec planner stores its rows in `roles` and `role_sessions` in one `BEGIN IMMEDIATE` transaction. It reads
the clock for the start time in this transaction. A start of a ticket planner stores its two rows in the same way.
`tasker ticket-planner name` also stores its two rows in this way. `tasker ticket-planner handoff` and
`tasker orchestrator handoff` each store their one row in the same way. The removal of these rows is also one
`BEGIN IMMEDIATE` transaction. A start of an orchestrator reads its open row and stores the start in one
`BEGIN IMMEDIATE` transaction. The removal of this start is also one such transaction.

The end of a spec planner and the end of a ticket planner each store the mark and the kind in one `BEGIN IMMEDIATE`
transaction. The removal of both after a failed close is also one such transaction. The lookup of the planner and the
checks of the end are not in these transactions. The write of the mark changes only a row that has no mark. So if two
end commands run at the same time, the second write stores nothing.

The lookup of a ticket planner is not in the transaction that stores its rows. So two starts for one milestone at the
same time can both find no ticket planner. Each start then stores its own ticket planner. Two runs of
`tasker ticket-planner handoff` at the same time can both find the open ticket planner. Each of them can then add a row.
The same holds for two runs of `tasker orchestrator handoff` and the open orchestrator.

`tasker ticket-planner name` does not look for a ticket planner with the name slug. Its guard is the make of its folder,
because only one of two commands at the same time can make it. The command looks for a session with the session ID of
`--start-values`, and this lookup is not in the transaction. If one session runs the command two times at the same time
with two names, the unique index refuses the second row.

The lookup of a spec planner is also not in the transaction that stores its rows. So two starts for one milestone at the
same time can both find no open spec planner. Both starts then have the same number and the same folder. If both use the
same initial name, the database refuses the rows of the second start.

One `BEGIN IMMEDIATE` is the guard of a layout step. It holds the write lock from the read of `layout_steps` to the new
row, so at most one process at a time runs layout steps. Step 3 also holds this lock while it waits for `gh`. This wait
has no time limit. Another process waits for at most the busy timeout, and then its command stops with an error. A later
command tries again. The lock of a process that died stops no later command.
