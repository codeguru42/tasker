---
name: statemachine
description: Load this document when you need to understand task states and transitions.
---

# Task state machine

Each task is in one state. An edge is a permitted change from one state to another.

## States

| State                     | Meaning                                                               |
| ------------------------- | --------------------------------------------------------------------- |
| `provisioning`            | tasker clones the repo, makes the worktree and runs bootstrap.        |
| `workspace_ready`         | The worktree exists. The task waits for `plan`.                       |
| `planning`                | An assistant writes the plan.                                         |
| `awaiting_plan_review`    | The plan waits for you to read it.                                    |
| `refining`                | An assistant revises the plan with feedback.                          |
| `approved`                | You approved the plan. The task waits for `execute`.                  |
| `executing`               | An assistant does the work in the worktree.                           |
| `executed`                | The work is done. The task waits for `verify`.                        |
| `verifying`               | tasker runs the verify commands.                                      |
| `awaiting_work_review`    | The work passed verification and waits for you.                       |
| `reviewing`               | An assistant reviews the work.                                        |
| `reviewed`                | The review found findings. They wait for you.                         |
| `accepted`                | You accepted the work. The task waits to land.                        |
| `pushing`                 | tasker pushes the task branch to `origin`.                            |
| `pushed`                  | The task branch is on `origin`.                                       |
| `opening_pr`              | tasker opens a pull request.                                          |
| `in_peer_review`          | The pull request is open for review.                                  |
| `merging`                 | tasker merges the work into the base branch.                          |
| `landed`                  | The work is on the base branch.                                       |
| `finishing`               | tasker removes the worktree and the task branch.                      |
| `cleanup_failed`          | `finish` stopped before the cleanup ended.                            |
| `finished`                | Terminal. The task is done.                                           |
| `updating_branch`         | tasker moves the worktree onto a newer base.                          |
| `quota_blocked`           | A subscription limit or a used-up budget stopped a run.               |
| `awaiting_quota_approval` | The quota use passed the threshold. The task waits for your approval. |
| `interrupted`             | The process of a run died, or tasker passed it a signal.              |
| `failed`                  | An operation failed.                                                  |
| `cancelled`               | Terminal. You aborted the task.                                       |

## Rules

- `finished` and `cancelled` are terminal. No edge leaves them.
- A self-transition (an edge from a state to the same state) is never legal.
- Each non-terminal state has an edge to `failed` and an edge to `cancelled`. `failed` has no edge to itself, because
  the self-transition rule wins.
- `failed` has an edge to `landed`. Only `tasker task mark-landed` uses it, and only for a task whose last failure came
  from `opening_pr`.

## Main lifecycle

The overview. Each box with a double border is a section below.

```mermaid
flowchart LR
  S((start)) --> P[provisioning]
  P -->|bootstrap ok| W[workspace_ready]
  W -->|plan| PL[["Plan"]]
  PL -->|execute| B[["Build"]]
  B -->|pass| WR[["Work review"]]
  WR -->|accept| LA[["Landing"]]
  LA -->|finish| F([finished])

  classDef terminal fill:#b91c1c,color:#fff,stroke:#7f1d1d;
  classDef section fill:#f3f4f6,color:#111827,stroke:#6b7280,stroke-width:2px;
  class F terminal;
  class PL,B,WR,LA section;
```

`tasker task start` creates the task in `provisioning`, then clones, makes the worktree and runs bootstrap. Success
moves it to `workspace_ready`.

Two loops go back to Plan, and the overview does not draw them: `refine` from Work review, and `reopen` from Landing.
Each one writes a new plan revision, which goes through `approve`, Build and Work review again.

In every diagram, an edge label names the command that will take this edge. "done" means that the spawned run finished.
Blue states spawn a process: an assistant, the verify commands, git or the CLI of the forge (`pushing`, `opening_pr`,
`merging`, `finishing`, `updating_branch`). These are the "spawning states".
[A run marker](dev/code/data-root.md#run_markers-table) covers them, so tasker can find a crash in them. Grey "back to"
boxes show a state a second time, so that a loop does not stretch the layout.

Two things that the diagrams do not show:

- `failed` and `cancelled` can be reached from every non-terminal state. `tasker task abort` goes to `cancelled`, and an
  operation that fails goes to `failed`. See "Failure and retry".
- `tasker task update-branch` can run from 11 states. See "Update branch".

There is no `awaiting_input` state, because `tasker task start` asks about an ambiguous base branch while it runs.

## Plan

```mermaid
flowchart LR
  W[workspace_ready] -->|plan| PL[planning]
  PL -->|done| R[awaiting_plan_review]
  R -->|refine| RF[refining]
  RF -->|done| R
  R -->|approve| A[approved]
  A -->|unapprove| R

  classDef spawn fill:#2563eb,color:#fff,stroke:#1e3a8a;
  class PL,RF spawn;
```

## Build

```mermaid
flowchart LR
  A[approved] -->|execute| E[executing]
  E -->|done| EX[executed]
  EX -->|verify| V[verifying]
  V -->|pass| WR[awaiting_work_review]

  classDef spawn fill:#2563eb,color:#fff,stroke:#1e3a8a;
  class E,V spawn;
```

## Work review

```mermaid
flowchart LR
  WR[awaiting_work_review] -->|review| RV[reviewing]
  RV -->|no findings| WR2[back to awaiting_work_review]
  RV -->|findings| RD[reviewed]
  RD -->|dismiss-review| WR2
  RD -->|refine| RF[back to refining]
  WR -->|review FEEDBACK| RF
  WR -->|accept| AC[accepted]

  classDef spawn fill:#2563eb,color:#fff,stroke:#1e3a8a;
  classDef exit fill:#f3f4f6,color:#111827,stroke:#6b7280;
  class RV spawn;
  class WR2,RF exit;
```

`refine` from `reviewed` promotes the findings. `review FEEDBACK` sends your own feedback. Both go to `refining` in
Plan. `dismiss-review` can decline only some findings, with `--finding`. The task goes back to `awaiting_work_review`
only when no finding is left unhandled.

## Landing

`accept` goes to `accepted`. From `accepted`, `merge` lands the work on the trunk branch. For the pull request path,
`push` and `open-pr` take the task to `in_peer_review`, where `merge` merges the recorded PR.

`mark-landed` moves work in `accepted`, `pushed` or `in_peer_review` that landed outside tasker to `landed`. It first
uses Git to make sure that the work is on the base branch, unless the operator gives `--skip-landing-tests`. It makes no
forge query. It also moves a task in `failed` whose last failure came from `opening_pr` to `landed`.

### Trunk path

```mermaid
flowchart LR
  AC[accepted] -->|merge| MG[merging]
  MG -->|done| L[landed]
  AC -->|mark-landed| L
  L -->|finish| FN[finishing]
  FN -->|done| F([finished])
  FN -->|a step failed| CF[cleanup_failed]
  CF -->|finish| FN2[back to finishing]

  classDef terminal fill:#b91c1c,color:#fff,stroke:#7f1d1d;
  classDef spawn fill:#2563eb,color:#fff,stroke:#1e3a8a;
  classDef exit fill:#f3f4f6,color:#111827,stroke:#6b7280;
  class F terminal;
  class MG,FN spawn;
  class FN2 exit;
```

- `merge` from `accepted` fast-forwards the base branch on `origin` to the task sha, with one push. If the push is not a
  fast-forward, the task fails from `merging`. `merge` refuses a stacked task until each parent in its chain landed and
  the task moved (see [the stacked-task guards](dev/code/workspaces.md#stacked-task)). `merge` also refuses a base that
  is a local branch of the tasker clone.
- tasker does not wait for CI. The CI wait is a step of the landing process of each project, outside the state machine.
  There is no `waiting_for_ci` or `ci_failed` state.
- `finish` runs under `finishing`. It cleans up the task, then marks the issue done when `updateOnFinish` is set.
- A moved remote branch stops `finish` in `cleanup_failed` and skips the tracker write. Resolve or remove the branch,
  then run `finish` again. [The Finish section](dev/code/tasks.md#finish) explains the cleanup order and error reasons.
- Other remote deletion errors record a `remote_cleanup_warning` and allow the tracker write and completion to continue.
  The task can finish while its remote branch remains on `origin`. A crash in `finishing` goes to `interrupted`, and
  `resume` runs cleanup again. The repeated cleanup skips resources that are already gone.

### Pull request path

```mermaid
flowchart LR
  AC[accepted] -->|push| PG[pushing]
  PG -->|done| PU[pushed]
  PU -->|open-pr| OP[opening_pr]
  PU -->|push, open PR| PR
  OP -->|done| PR[in_peer_review]
  PR -->|merge| MG[back to merging]
  PR -->|reopen FEEDBACK| RF[refining]
  MG -->|forge confirms merged| L[back to landed]
  PU -->|mark-landed| L[back to landed]
  PR -->|mark-landed| L

  classDef spawn fill:#2563eb,color:#fff,stroke:#1e3a8a;
  classDef exit fill:#f3f4f6,color:#111827,stroke:#6b7280;
  class PG,OP spawn;
  class MG,L,RF exit;
```

- `push` publishes the task branch only. It never pushes the base branch.
- `open-pr` does not push. It needs `forge`. It checks for an open pull request from the task branch and adopts a
  matching one before it creates a PR. If tasker creates a PR but cannot store its record, retry or resume runs
  `open-pr` again. The lookup then adopts that PR before tasker can create another one.
- `push` can also move the task straight to `in_peer_review`. This needs a recorded PR number and `forge`. The forge
  must report that PR as open, from the same repository, with the task branch as head and the stored base of the task as
  base. The base rule of `open-pr` must pass too. If one condition fails, the task stays in `pushed`.
- `merge` from `in_peer_review` merges the recorded PR through the configured forge with `forge.mergeMethod`, only at
  the revision that `push` published. It first asks whether the PR is merged. If not, it takes a draft PR out of draft,
  then asks the forge to merge only if the PR still has that revision as its head, then asks again. It lands the task
  only after the forge confirms the merge. If the first query finds a completed PR, it records that result without
  sending another request. It does not wait for CI or a forge queue.

  See [the landing reference](../skills/tasker/references/landing.md#tasker-task-merge) for guards, errors and output.

- After `landed`, the path is the same as the trunk path. `finish` refuses a task in `in_peer_review`.
- `reopen`, from `accepted`, `pushed` or `in_peer_review`, sends feedback back to `refining` in Plan. It resyncs the
  worktree onto the stored base tip first. The new plan revision must be approved and then go through execution,
  verification and acceptance before another publication. Reopen keeps the published revision.
- To update an open PR, run `update-branch` from `in_peer_review`. It demotes the task to `executed`. Then run `verify`,
  `accept` and `push`. While the PR stays open, `push` returns the task to `in_peer_review`.

## Pauses

```mermaid
flowchart LR
  subgraph Assistant["States that run an assistant"]
    PL[planning]
    RF[refining]
    E[executing]
    RV[reviewing]
  end

  subgraph NoAssistant["Other spawning states"]
    V[verifying]
    PG[pushing]
    OP[opening_pr]
    MG[merging]
    FN[finishing]
    UB[updating_branch]
  end

  Assistant -->|subscription limit hit| Q[quota_blocked]
  Assistant -->|under ask: run ends with utilization ≥ quotaApprovalThreshold| QA[awaiting_quota_approval]
  Assistant -->|run died: detected, or tasker interrupted, or a signal that tasker passed| X[interrupted]
  NoAssistant -->|run died: detected, or tasker interrupted| X

  Q -->|tasker task resume| T{{resume target}}
  Q -->|tasker task approve-credits: only a stop with the cause overage and a known window| T
  X -->|tasker task resume| T
  QA -->|tasker task approve-credits| T

  classDef pause fill:#d97706,color:#fff,stroke:#92400e;
  class Q,QA,X pause;
```

- `run died: detected` means that a command found a dead run and moved the task to `interrupted`.
  [The `run_markers` table](dev/code/data-root.md#run_markers-table) says which commands find a dead run.
- Here is what each part of the label of the edge from the states that run an assistant means. `run died: detected` has
  the meaning of the bullet before this one. `tasker interrupted` names the command `tasker interrupted`. A later
  milestone adds this command, and it marks a dead run that the dead-run step cannot see. `a signal that tasker passed`
  means that tasker passed SIGINT or SIGTERM to the assistant run, and the run ended as an interruption (see
  [The result of an assistant run](dev/code/tasks.md#the-result-of-an-assistant-run)).
- `verifying`, `pushing`, `opening_pr`, `merging`, `finishing` and `updating_branch` spawn no assistant. Of the pauses,
  the state machine allows only `interrupted` from these states.
- `overagePolicy` picks the quota pause. Under `decline` (the default), a run stops at the overage boundary into
  `quota_blocked`, and `approve-credits` can continue it there when the stop named a window. Under `ask`, a run whose
  use of the quota window reaches `quotaApprovalThreshold` pauses into `awaiting_quota_approval` when the run ends,
  unless the user approved that window with `approve-credits`.
- A resume moves the task to the state before the spawn, then runs the same command again, except for `updating_branch`,
  which runs nothing. So the task goes straight back into a spawning state, except after `updating_branch`.

| Paused from                                     | Resumes to                                                 | Then runs                                                                                                                    |
| ----------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `planning`                                      | `workspace_ready`                                          | `plan` (continues the session)                                                                                               |
| `refining` (plain refine, or from `failed`)     | `awaiting_plan_review`                                     | `refine`, with the recorded feedback                                                                                         |
| `refining` (reopen from `accepted`)             | `accepted`                                                 | `reopen`, with the recorded feedback                                                                                         |
| `refining` (reopen from `pushed`)               | `pushed`                                                   | `reopen`, with the recorded feedback                                                                                         |
| `refining` (reopen from `in_peer_review`)       | `in_peer_review`                                           | `reopen`, with the recorded feedback                                                                                         |
| `refining` (promoted from `reviewed`)           | `reviewed`                                                 | `refine`, with the recorded feedback or none                                                                                 |
| `refining` (from `tasker task review FEEDBACK`) | `awaiting_work_review`                                     | `review`, with the recorded feedback                                                                                         |
| `executing`                                     | `approved`                                                 | `execute` (continues the session)                                                                                            |
| `verifying` (interrupted only)                  | `executed`                                                 | `verify`                                                                                                                     |
| `reviewing`                                     | `awaiting_work_review`                                     | `review` (in a new session)                                                                                                  |
| `pushing` (interrupted only)                    | `accepted`                                                 | `push`. No second push if `origin` already has the sha.                                                                      |
| `opening_pr` (interrupted only)                 | `pushed`                                                   | `open-pr`. It adopts a matching PR from an earlier create.                                                                   |
| `merging` (interrupted only)                    | the recorded merge origin (`accepted` or `in_peer_review`) | `merge`. It checks for a completed PR before another request. The trunk path checks whether the work is already on the base. |
| `finishing` (interrupted only)                  | `landed`                                                   | `finish`. Each cleanup step skips what is already done.                                                                      |
| `updating_branch` (interrupted only)            | its origin state                                           | nothing. Run `update-branch` again.                                                                                          |

Merge start stores the origin. It stays stored if the task fails or is interrupted. Resume returns the task to
`accepted` or `in_peer_review` from that value, then runs `merge`. For a PR, the first forge query detects a merge that
completed before the stop, so tasker records it without another merge request. A missing or unsupported stored origin
makes resume refuse the recovery move and point to `mark-landed`.

## Failure and retry

```mermaid
flowchart LR
  ANY[any non-terminal state] -->|operation fails| FAIL[failed]
  ANY -->|tasker task abort| C([cancelled])

  FAIL -->|tasker task retry| T{{retry target}}
  FAIL -->|tasker task refine FEEDBACK| RF[refining]

  classDef terminal fill:#b91c1c,color:#fff,stroke:#7f1d1d;
  class C terminal;
```

`tasker task retry` picks the target from the state that the task failed in, then runs the command again. See
[Code](#code).

| Failed in                                                   | Retries to                                                                                                                | Then runs                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `provisioning`                                              | `provisioning`. Retry does not move the task. `start` moves it from `failed`.                                             | `start`                                                                                                                      |
| `planning`                                                  | `workspace_ready`                                                                                                         | `plan` (new session)                                                                                                         |
| `refining` (refine from `awaiting_plan_review` or `failed`) | `awaiting_plan_review`                                                                                                    | nothing runs. Retry prints a hint, and you give the next feedback to `refine`.                                               |
| `refining` (promoted from `reviewed`)                       | `reviewed`                                                                                                                | nothing runs. Retry prints a hint: refine again to act on the findings, or dismiss-review.                                   |
| `refining` (from `tasker task review FEEDBACK`)             | `awaiting_work_review`                                                                                                    | nothing runs. Retry prints a hint, and you give the next feedback to `review`.                                               |
| `refining` (reopen from `accepted`)                         | `accepted`                                                                                                                | nothing runs. Retry prints the reopen hint. No assistant runs.                                                               |
| `refining` (reopen from `pushed`)                           | `pushed`                                                                                                                  | nothing runs. Retry prints the reopen hint. No assistant runs.                                                               |
| `refining` (reopen from `in_peer_review`)                   | `in_peer_review`                                                                                                          | nothing runs. Retry prints the reopen hint. No assistant runs.                                                               |
| `approved`                                                  | `approved`                                                                                                                | `execute`                                                                                                                    |
| `executing`                                                 | `approved`                                                                                                                | `execute` (new session). A done todo gets no turn.                                                                           |
| `verifying`                                                 | `executed`                                                                                                                | `verify`. With `--resume-execute`: `approved`, every todo done, then `execute` continues the session with one fix turn.      |
| `reviewing`                                                 | `awaiting_work_review`                                                                                                    | `review` (new session). Retry keeps the failed review and uses the next number (see [Review](dev/code/tasks.md#review)).     |
| `accepted` (a failed `tasker task push`)                    | `accepted`                                                                                                                | `push`                                                                                                                       |
| `pushing` (a failed `tasker task push`)                     | `accepted`                                                                                                                | `push`. No second push if `origin` already has the sha.                                                                      |
| `opening_pr`                                                | `pushed`                                                                                                                  | `open-pr`. It adopts a matching PR from an earlier create.                                                                   |
| `merging`                                                   | the recorded merge origin (`accepted` or `in_peer_review`)                                                                | `merge`. It checks for a completed PR before another request. The trunk path checks whether the work is already on the base. |
| `quota_blocked`, `awaiting_quota_approval` or `interrupted` | after `planning`, `executing`, `verifying` or `reviewing`: the target of that row. After each other state, retry refuses. | the command of that row. Nothing runs after a refusal.                                                                       |

For a failed merge, retry returns the task to `accepted` or `in_peer_review` from the stored merge origin, then runs
`merge`. The value stays in the task record through failure and interruption. If it is NULL or is not one of those two
states, retry refuses without a move and points to `mark-landed`. Resume uses the same checks for an interrupted merge.
After either recovery, the PR path checks its status first, so it does not request a second merge for a completed PR.

- If git refuses a merge because the base moved, the task also fails from `merging`. Do not retry it. Run
  `update-branch`, which demotes the task to `executed` (see "Update branch").
- A stopped `finish` does not go to `failed`. It rests in `cleanup_failed`, and `finish` runs again from there.
- `tasker task refine FEEDBACK` from `failed` gives the assistant an instruction for a failed task. That sends the task
  through the plan-revision loop. `retry` never takes this edge.
- `tasker task abort` has no failure state. If teardown fails, the task stays where it was. Run `abort` again, with
  `--force` if the worktree is dirty.

## Update branch

With `--base`, `tasker task update-branch` resolves the explicit branch before it enters `updating_branch`. A failed
resolve writes no state, base, parent or event. After a successful resolve, it stores the new base, parent and undo
record before sync. Without `--base`, the command enters `updating_branch` before sync. It then always leaves that
state.

If a task failed in `pushing`, `tasker task update-branch` refuses before it enters `updating_branch`. Run
`tasker task retry` first.

```mermaid
flowchart LR
  O[origin state] -->|tasker task update-branch| UB[updating_branch]
  UB -->|no demotion| O
  UB -->|worktree moved or head not accepted: demote| D{{demotion target}}
  UB -->|run died| X[interrupted]
  X -->|tasker task resume| O
```

- The 11 origin states: `workspace_ready`, `awaiting_plan_review`, `approved`, `executed`, `awaiting_work_review`,
  `reviewed`, `accepted`, `pushed`, `in_peer_review`, `failed`, `cleanup_failed`.
- A task stacked on a parent moves onto the tip of the branch of the parent while the parent is in flight. After the
  parent landed, it moves onto the base that the walk ends on. The task is no longer stacked, or it stays stacked on the
  parent of the end task.

  If the parent changed and the strategy is `rebase`, a task with a synced base tip replays only the commits after that
  tip. This holds while the parent is in flight and after it landed. The commands of the moved-base guard refuse the
  task until `update-branch` moves it (see [the stacked-task guards](dev/code/workspaces.md#stacked-task)). If the merge
  base is newer than the synced base tip, the replay starts after the merge base.

- If the worktree moved, the old plan approval or verify result no longer describes the tree. So the task is demoted:

| Origin                                                                     | Demoted to             | Why                                                                                                          |
| -------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| `approved`                                                                 | `awaiting_plan_review` | The approval is cleared. The plan was written against the old tree.                                          |
| `awaiting_work_review`, `reviewed`, `accepted`, `pushed`, `in_peer_review` | `executed`             | Landing goes back behind a real `verify` run.                                                                |
| `failed`, from a failed `merge`, `open-pr` or `review`                     | `executed`             | The same reason. Without the demotion, a retry can merge, open a PR or review the moved tree with no verify. |
| any other                                                                  | its origin             | Nothing to demote.                                                                                           |

- A task in `accepted`, or a task that failed from `merging`, whose head is not the accepted revision goes to
  `executed`, also when the command moved nothing. A task with no accepted revision counts the same way. A commit after
  `tasker task accept` has no review, and `tasker task merge` refuses its tip.
- A failure after the move to `updating_branch` restores the worktree. If the head is the head of the start, the
  worktree is on the task branch and the worktree is clean, the task goes back to its origin state. Otherwise the task
  goes to `failed`.
- `tasker task approve` refuses a plan that is older than the last move of the worktree. The plan was written against
  the old tree, so the user runs `tasker task refine` first.

## The commands of each state

`tasker task show`, `tasker task status` and the wrong-state error name the commands that are valid from the state of a
task. They read one table. The table lives in `src/state/commands.ts`.

| State                                                                                                                                                                    | Primary command   | Commands, in order                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | ------------------------------------------------------------------ |
| `provisioning`                                                                                                                                                           | `start`           | `start`, `abort`                                                   |
| `workspace_ready`                                                                                                                                                        | `plan`            | `plan`, `update-branch`, `abort`                                   |
| `awaiting_plan_review`                                                                                                                                                   | none              | `refine`, `approve`, `update-branch`, `abort`                      |
| `approved`                                                                                                                                                               | `execute`         | `execute`, `unapprove`, `update-branch`, `abort`                   |
| `executed`                                                                                                                                                               | `verify`          | `verify`, `update-branch`, `abort`                                 |
| `awaiting_work_review`                                                                                                                                                   | none              | `review`, `accept`, `update-branch`, `abort`                       |
| `reviewed`                                                                                                                                                               | none              | `refine`, `dismiss-review`, `update-branch`, `abort`               |
| `accepted`                                                                                                                                                               | none              | `merge`, `push`, `mark-landed`, `update-branch`, `reopen`, `abort` |
| `pushed`                                                                                                                                                                 | none              | `open-pr`, `mark-landed`, `update-branch`, `reopen`, `abort`       |
| `in_peer_review`                                                                                                                                                         | none              | `merge`, `mark-landed`, `update-branch`, `reopen`, `abort`         |
| `landed`                                                                                                                                                                 | `finish`          | `finish`, `abort`                                                  |
| `cleanup_failed`                                                                                                                                                         | `finish`          | `finish`, `update-branch`, `abort`                                 |
| `failed`                                                                                                                                                                 | `retry`           | `retry`, `refine`, `update-branch`, `abort`                        |
| `quota_blocked`                                                                                                                                                          | `resume`          | `resume`, `approve-credits`, `abort`                               |
| `awaiting_quota_approval`                                                                                                                                                | `approve-credits` | `approve-credits`, `abort`                                         |
| `interrupted`                                                                                                                                                            | `resume`          | `resume`, `abort`                                                  |
| each other state that is not terminal: `planning`, `refining`, `executing`, `verifying`, `reviewing`, `pushing`, `opening_pr`, `merging`, `finishing`, `updating_branch` | none              | `abort`                                                            |
| `finished`, `cancelled`                                                                                                                                                  | no row            | no row                                                             |

Only `tasker task show` lists `mark-landed` for a failure from `opening_pr`, just before `abort`.

The rules of the table:

- The primary command is the clear next step. A state with two or more choices for the user has no primary command.
- `abort` is the last command of each row.
- A terminal state has no row.
- The table is the one home of the states that each command accepts. A command accepts a state when the row of that
  state names the command. The wrong-state error lists these states in the order of the states in
  `src/state/machine.ts`.
- A command can have a rule that the table cannot hold. That rule stays next to the table check of the command. For
  example, `start` also continues a task in `failed` that failed in `provisioning`. The rule lives in
  `src/tasks/start.ts`.
- A later ticket that adds a command or an edge adds its row.

## Code

[data-root.md](dev/code/data-root.md#writes-from-more-than-one-process) gives the transaction rule of a move and of an
illegal edge.

The event of a failure records the state that the task failed in. `tasker task retry` reads that state to pick its
target. For the origin `refining`, it also reads the `from` of the last move into `refining`. For the origin `merging`,
retry and resume read the task's stored `merge_origin` value to choose between `accepted` and `in_peer_review`. They
accept no other value and write no recovery move when the value is missing or invalid. For the origins `quota_blocked`,
`awaiting_quota_approval` and `interrupted`, retry also reads the `from` of the last move into the pause, and only
`planning`, `executing`, `verifying` and `reviewing` give a row.

Merge start stores the origin, enters `merging`, records the transition and creates the run marker in one transaction.
Failure and interruption keep the origin. Completion moves to `landed`, clears the origin and marker, and records an
event in one transaction. A trunk merge records `landed` with its revision, base and whether tasker pushed.

A PR merge records `merged` with `{ forge, number, method, expectedHead, requested, from: "merging", to: "landed" }`.
The configured provider id is `forge`, and the published SHA is `expectedHead`. See
[the landing reference](../skills/tasker/references/landing.md#tasker-task-merge) for output and errors. The PR
completion event is written only after the forge confirms that the PR is merged. If the first status query finds it
already merged, the event records `requested: false` and tasker sends no merge request.
