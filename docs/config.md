---
name: config
description: Load this document when you read or change the tasker configuration or its schema.
---

# Configuration reference

tasker reads one JSON configuration file. Every tasker session on the machine shares this file.

## Where the file is

tasker looks for the file in this order and uses the first match:

1. The path in `$TASKER_CONFIG`.
2. `$XDG_CONFIG_HOME/tasker/config.json`.
3. `$HOME/.config/tasker/config.json`. This is the XDG default.

A variable that is empty or has only spaces counts as not set.

## Rules for the whole file

- Every object is strict. An unknown key is an error, also in a nested object.
- tasker reports all errors at once, not only the first one.
- A key marked "required" must be present. A key marked "optional" can be missing and has no default.
- A non-empty string is a string with at least one character.

## See the configuration with the defaults

Run `tasker show-config` to print the configuration as tasker reads it. The output has every default filled in, and
`dataRoot` and `skillsDirs` expanded.

The output prints `"***"` in place of the value of `apiToken` and `email` of each `issueTracker`, under `repos` and
under `trackers`. An optional key that has no default, and that the file does not set, stays out of the output.

Run `tasker show-config --all` to print these keys too, each with the value `null`. An unset object, for example
`forge`, prints as `null`, without the keys inside it. The output lists the keys of each tracker provider. For example,
a `github` repo also lists `inProgressStatus`, which is a key for `jira`. This output is not a valid configuration file.

Run `tasker show-config --repo <key>` to print one repo. You can use `--repo` and `--all` together.

If the configuration is invalid, the command prints the errors from the "Errors" section and exits with code 1.

Run `tasker show-config-schema` to print configuration schema entries as a JSON array. It reads no configuration file,
so it works when the file is missing or invalid.

Use `<key>` for a repo key and `<name>` for a tracker name, for example `repos.<key>.forge` or
`trackers.<name>.provider`. Give a path to print its entry and all entries below it. A real repo or tracker key is not
accepted.

## Top level

| Key                    | Type            | Default                | Notes                                                                                                                                                                                              |
| ---------------------- | --------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dataRoot`             | string          | required               | The folder where tasker keeps its data. tasker expands a leading `~` and each `$NAME` or `${NAME}` first. The result must be an absolute path. A variable that is not set or is empty is an error. |
| `retentionDays`        | number          | `30`                   | How many days tasker keeps data.                                                                                                                                                                   |
| `dataRootMinFreeBytes` | positive number | `1073741824`           | The free space that `dataRoot` must have, in bytes.                                                                                                                                                |
| `skillsDirs`           | list of strings | `["~/.claude/skills"]` | The folders where `tasker install-skills` copies the skills. tasker expands each string as it expands `dataRoot`. The list must not be empty.                                                      |
| `limits`               | object          | required               | See [`limits`](#limits).                                                                                                                                                                           |
| `trackers`             | object          | `{}`                   | Named issue tracker definitions that repos share. See [`trackers`](#trackers).                                                                                                                     |
| `repos`                | object          | required               | Maps each repo key to a repo. See [`repos.<key>`](#reposkey).                                                                                                                                      |

The file has no `landing` key. If it has one, tasker reports this error:
`landing: is not accepted: there is no landing setting; the command you run picks how a task lands`.

## `limits`

| Key                   | Type            | Default  | Notes                                                |
| --------------------- | --------------- | -------- | ---------------------------------------------------- |
| `bootstrapTimeoutMin` | positive number | required | Minutes that the bootstrap phase can run.            |
| `verifyTimeoutMin`    | positive number | required | Minutes that the verify phase can run.               |
| `planTimeoutMin`      | positive number | `30`     | Minutes that the plan phase or a review run can run. |
| `executeTimeoutMin`   | positive number | `90`     | Minutes that the execute phase can run.              |

## `repos.<key>`

The key names the repo. It can contain `/`, for example `codeguru42/tasker`. An error path uses the key as it is.

| Key                      | Type                         | Default                               | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------ | ---------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `remote`                 | non-empty string             | required                              | The remote address of the repo. Provision writes it as `remote.origin.url` of the bare clone on each run. For a relative local path, it writes the root of the file system followed by the path.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `issueTracker`           | object                       | required                              | See [`issueTracker`](#issuetracker).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `assistant`              | object                       | required                              | See [`assistant`](#assistant).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `sessions`               | object                       | optional                              | See [`sessions`](#sessions).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `verify`                 | object                       | required                              | `commands`: list of non-empty strings with at least one item (required). The deadline is `limits.verifyTimeoutMin`. Each command has its own log. See [Phase commands](#phase-commands). `env`: list of names (default `[]`).                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `bootstrap`              | object                       | `{ "commands": [], "env": [] }`       | `commands`: list of strings (default `[]`). The deadline is `limits.bootstrapTimeoutMin`. See [Phase commands](#phase-commands). `env`: list of names (default `[]`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `defaultBaseBranch`      | non-empty string             | optional                              | The name of a branch on `origin` that tasks start from. tasker uses the value as it is and does not strip `origin/`. The form `refs/heads/<x>` fails with `repos.<key>.defaultBaseBranch: must name a remote branch, not a local branch in the form refs/heads/<x>`. tasker uses the value only when no default is learned for the repo. If the branch exists, tasker saves it as the learned default. If not, the resolve fails. See [workspaces.md](dev/code/workspaces.md#base-branch).                                                                                                                                                                            |
| `overagePolicy`          | `"decline"` or `"ask"`       | `"decline"`                           | What a run does when its use of the quota gets high. Under `"decline"`, a run stops in `quota_blocked` when paid usage starts. Under `"ask"`, the task pauses in `awaiting_quota_approval` after a run whose use of the quota window reached `quotaApprovalThreshold`. `tasker task approve-credits` approves the quota window of such a pause and continues the task. Only the `claude` assistant reports quota events. `overagePolicy: "decline"` does not stop paid usage under `codex`, because `codex` reports no quota events. `overagePolicy` has no effect under `pi`, because the `pi` provider reads no use of the quota window and no start of paid usage. |
| `quotaApprovalThreshold` | number above 0 and at most 1 | `0.9`                                 | The use of the quota window, as a share, at which the task pauses after a run under `overagePolicy: "ask"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `updateBranchStrategy`   | `"rebase"` or `"merge"`      | `"rebase"`                            | How `tasker task update-branch` brings a branch up to date. The option `--strategy` overrides it for one run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `forge`                  | object                       | optional                              | See [`forge`](#forge).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `vcs`                    | object                       | `{ "provider": "git", "config": {} }` | See [`vcs`](#vcs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### Phase commands

The lists `verify.commands` and `bootstrap.commands` run in the same way:

- Each command runs under `/bin/bash` in the worktree of the task.
- The commands run one at a time, in the list order.
- One deadline from [`limits`](#limits) covers the whole list. The row of each phase names its deadline.
- The first command that fails stops the list.
- Only the exit codes count.
- The output goes to the log of the phase, not to the terminal. [phases.md](dev/code/phases.md) describes the logs.

### `env` lists

`verify.env` and `bootstrap.env` name the environment variables that tasker hands to a phase. Each name must follow
these rules:

- It matches `^[A-Za-z_][A-Za-z0-9_]*$`.
- It does not start with `TASKER_`. A `TASKER_` variable belongs to tasker and tasker never hands it to a phase.
- It is not a name that every phase already receives. Those names are: `PATH`, `HOME`, `LANG`, `LC_ALL`, `LC_CTYPE`,
  `TERM`, `SHELL`, `TMPDIR`, `TZ`, `USER`, `LOGNAME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `NVM_DIR`, `ASDF_DIR`,
  `ASDF_DATA_DIR`, `VOLTA_HOME`, `FNM_DIR`, `N_PREFIX`, `PYENV_ROOT`, `RBENV_ROOT`, `SDKMAN_DIR`, `XDG_CONFIG_HOME`,
  `XDG_CACHE_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`.

Tasker always drops `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` from the environment of a phase, also when a list
names them.

## `issueTracker`

This table describes the object after tasker merges a named tracker into it.

| Key                   | Type                   | Default  | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------- | ---------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `provider`            | `"github"` or `"jira"` | required | The kind of tracker. When `tracker` is set, the provider comes from the named tracker.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `project`             | non-empty string       | optional | The project of the tracker. If it is missing, tasker uses the repo key. For `jira`, the project must match `^[A-Z][A-Z0-9_]*$`. A `project` that does not match gives `repos.<key>.issueTracker.project: must be a Jira project key that matches ^[A-Z][A-Z0-9_]*$, got <project>`. With no `project`, a repo key that does not match gives `repos.<key>.issueTracker.project: is required for the jira tracker when the repo key <key> is not a Jira project key`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `match`               | object                 | optional | `labels`: list of non-empty strings with at least one item. `components`: list of non-empty strings with at least one item. The object must name `labels` or `components`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `site`                | non-empty string       | optional | The site of the tracker. tasker folds the ASCII letters `A` to `Z` to lower case. Each other character stays. For `jira`, the site must be a bare host name with at least one dot, for example `example.atlassian.net`. Any other value gives `repos.<key>.issueTracker.site: must be a host name such as example.atlassian.net, with no scheme, path or port`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `tracker`             | non-empty string       | optional | The name of an entry under `trackers`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `account`             | non-empty string       | optional | The account that tasker uses. The `github` tracker requires it, because tasker runs `gh` as this account. Without it, tasker reports `repos.<key>.issueTracker.account: is required for the github tracker`. The `jira` tracker refuses this key with `repos.<key>.issueTracker.account: is not accepted for the jira tracker`. The reason: `acli` has no flag for a site or a user for one call. Each call uses the active login of `acli`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `baseBranchFieldName` | non-empty string       | optional | For `jira`: the name of the custom field that holds the base branch of an issue, for example `"Release Branch"`. tasker looks up the id of the field with the Jira REST API, as [the Jira API token](#the-jira-api-token) says. The value of the field is the base branch hint of the issue. It is the same source as a `base:` label on GitHub. Only a JSON string gives a hint. tasker uses the string as it is. It removes no white space, no `origin/` and no `refs/heads/`. A missing value, `null`, an empty string and a string of white space only give no hint. Each other value stops `tasker task start` with an error that names the field id.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `apiToken`            | non-empty string       | optional | For `jira`: the API token of the call that looks up the id of `baseBranchFieldName`. The environment variable `TASKER_JIRA_TOKEN` wins over this key. If neither gives a token, `tasker task start` and `tasker task plan` stop with an error that names `TASKER_JIRA_TOKEN` and `issueTracker.apiToken`. `tasker show-config` prints `"***"` in place of the value.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `email`               | non-empty string       | optional | For `jira`: the email of the account of the API token. The environment variable `TASKER_JIRA_EMAIL` wins over this key. If neither is set, tasker takes the email from the `Email:` line of `acli jira auth status`. If no source gives an email, `tasker task start` and `tasker task plan` stop with an error that names `TASKER_JIRA_EMAIL` and `issueTracker.email`. `tasker show-config` prints `"***"` in place of the value.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `updateOnStart`       | boolean                | `false`  | `tasker task start` assigns the issue and marks it in progress after the task reaches `workspace_ready`. For `github`, the early check uses only `inProgressLabel` and refuses an issue that already has that label unless you give `--reclaim`. For `jira`, it uses `inProgressStatus` and refuses an issue that already has that status. Without the matching target, it skips this check. For `github`, `tasker task abort` removes the in-progress marker only when this task added it, and `tasker task open-pr` or `tasker task push` can also remove it, as the row of `reviewLabel` says. A failed write only warns. For `github`, a configured `board.inProgress` also prevents the missing-target warning. A tasker task start with a board start option moves the card to that option after the tracker writes. For `jira`, see the row of `abortStatus`.                                                                                                                                                                                                                                                                                                                          |
| `assignee`            | non-empty string       | `"@me"`  | Who `tasker task start` assigns the issue to. The `github` tracker rejects a comma, because `gh` splits this value on commas. The error is `repos.<key>.issueTracker.assignee: must not contain a comma for the github tracker`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `inProgressLabel`     | non-empty string       | optional | The label that `tasker task start` adds and checks for (`github`). `tasker task abort` removes it only when this task added it. `tasker task open-pr` or `tasker task push` can also remove it, as the row of `reviewLabel` says. A passed clear of open-pr or push ends this task's marker ownership, so a later abort does not remove the label again. A failed clear keeps the task's marker ownership. When `updateOnStart` is true and this key and `board.inProgress` are both missing, start assigns the issue, skips the in-progress write, prints `warning: did not mark <issue> in progress: issueTracker.inProgressLabel is not set` on stderr, and exits with code 0. This label remains the label-only marker for the early start check. The `github` tracker rejects a comma, because `gh` splits this value on commas. The error is `repos.<key>.issueTracker.inProgressLabel: must not contain a comma for the github tracker`. The `jira` tracker refuses this key with `repos.<key>.issueTracker.inProgressLabel: is not accepted for the jira tracker`.                                                                                                                    |
| `inProgressStatus`    | non-empty string       | optional | The status that `tasker task start` moves the issue to and checks for, with no regard to case. It is for `jira`. When `updateOnStart` is true and this key is missing, start assigns the issue, skips the in-progress write, prints `warning: did not mark <issue> in progress: issueTracker.inProgressStatus is not set` on stderr, and exits with code 0. It also skips the early check for an existing marker.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `updateOnFinish`      | boolean                | `false`  | `tasker task finish` marks the issue done after it removes the worktree and the branch. A failed write only warns, and the task still goes to `finished`. With `board.done` set, the board move at finish follows the done write and comes before `finished`. For `jira`, see the row of `doneStatus`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `doneLabel`           | non-empty string       | optional | `tasker task finish` adds this label, and the issue stays open. With no label, the finish closes the issue as completed. When `updateOnFinish` is true and this key is missing, doctor warns that finish closes the issue as completed. This is the GitHub fallback. The `github` tracker rejects a comma, because `gh` splits this value on commas. The error is `repos.<key>.issueTracker.doneLabel: must not contain a comma for the github tracker`. The `jira` tracker refuses this key with `repos.<key>.issueTracker.doneLabel: is not accepted for the jira tracker`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `abortStatus`         | non-empty string       | optional | The status that `tasker task abort` moves a `jira` issue to. It can be any status of the workflow, with the limit that the next sentences give. tasker reads a status of the Jira category `done` as closed. After an abort to such a status, `tasker task start` refuses the issue with `the issue is closed: <key>` until someone moves the issue to another status. A closed blocker also no longer stops the start of an issue that it blocks. If you want to start the issue again, pick a status of another category. If `updateOnStart` is true, `abortStatus` is set and this task marked the issue in progress, `tasker task abort` moves the issue to this status. A failed move prints a warning, and the task still goes to `cancelled`. If any of the three conditions is false, `tasker task abort` makes no call to the tracker. The GitHub abort target is `board.abort`. When `board.abort` is set, tasker moves the card after the label-clear write, even if that write fails, only when `updateOnStart` is true and this task marked the card. The `github` tracker refuses this key with `repos.<key>.issueTracker.abortStatus: is not accepted for the github tracker`. |
| `doneStatus`          | non-empty string       | optional | The status that `tasker task finish` moves the issue to. It can be any status of the workflow. It is for `jira`. When `updateOnFinish` is true and this key is missing, doctor warns. The configuration still loads. `tasker task finish` then fails its Jira status write with `issueTracker.doneStatus is not set`, prints a warning, and still takes the task to `finished`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `board`               | object                 | optional | For `github`: `owner` is required, `number` is a positive integer, `field` defaults to `Status`, and `inProgress`, `done` and `abort` are optional option names. A repo that sets `board` replaces the whole board object from its named tracker. tasker does not merge board keys. `jira` refuses this key with `repos.<key>.issueTracker.board: is not accepted for the jira tracker`. A workflow of the configured board can already move the card of a closed issue, so `board.done` is optional. Doctor checks the field and options, but it does not check whether the issue has a card.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `reviewLabel`         | non-empty string       | optional | The label that `tasker task open-pr` or `tasker task push` adds after it records an opened or adopted PR and moves the task to `in_peer_review`. It is for `github`. If the add fails, tasker warns and keeps the PR open, the task in `in_peer_review`, and the in-progress marker. After a successful add, tasker removes the marker when `updateOnStart` is true, `inProgressLabel` is set and this task added the marker, unless both labels have the same name. GitHub label names are equal without regard to case, so equal names, including case-only differences, prevent the clear. A passed clear ends this task's marker ownership, so a later abort does not remove the label again. A failed removal warns, leaves both labels and keeps the task's marker ownership. The `github` tracker rejects a comma, because `gh` splits this value on commas. The error is `repos.<key>.issueTracker.reviewLabel: must not contain a comma for the github tracker`. The `jira` tracker refuses this key with `repos.<key>.issueTracker.reviewLabel: is not accepted for the jira tracker`.                                                                                              |
| `reviewStatus`        | non-empty string       | optional | The status that `tasker task open-pr` or `tasker task push` moves the issue to after it records an opened or adopted PR and moves the task to `in_peer_review`. It is for `jira`. If the move fails, tasker warns and keeps the PR open and the task in `in_peer_review`. Jira has no marker-clear call. The `github` tracker refuses this key with `repos.<key>.issueTracker.reviewStatus: is not accepted for the github tracker`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### Token scopes

The `github` tracker reads issues and their blocked-by links, assigns issues, adds and removes labels, closes issues and
moves cards on a Projects board. Issue calls need the scope `repo`. Board reads and card moves need the scopes `project`
and `read:project`. A scope is one permission of the token that `gh auth login` stores. GitHub refuses a call that needs
a scope that the token does not have.

To log in as the account of `account`, run `gh auth login --hostname github.com`, then log in as that account. By
default, `gh auth login` asks for the scopes `repo`, `read:org` and `gist`. As a result, a default login has the scopes
for issue calls. `gh auth status` shows the scopes of the token of each account in the line `Token scopes:`.

For a repo with `board`, use the account in `issueTracker.account`. Add the board scopes to its token:

1. Run `gh auth switch --hostname github.com --user <account>` to select the account.
2. Run `gh auth refresh --hostname github.com --scopes project,read:project` to add the `project` and `read:project`
   scopes.

A fine-grained token cannot open a board of a user.

### The acli login

The `jira` tracker runs `acli`, the command-line tool of Atlassian. tasker uses the active site of `acli`.

1. Install `acli`.
2. Log in with `acli jira auth login`.
3. If a repo sets `site`, run `acli jira auth switch --site <site>`.

### The Jira API token

If a `jira` repo sets `baseBranchFieldName`, tasker calls the Jira REST API to look up the id of the field. `acli` has
no command that prints its token, so this call needs its own API token.

1. Get an API token of your Atlassian account.
2. Set the environment variable `TASKER_JIRA_TOKEN` to the token, or set `issueTracker.apiToken`.
3. If the email of the account is not the `Email:` line of `acli jira auth status`, set `TASKER_JIRA_EMAIL` or
   `issueTracker.email`.
4. Run `tasker doctor`. The check `jira token: <repo key>` calls `GET https://<site>/rest/api/3/myself` with the token.

## `trackers`

`trackers` maps a name to a tracker definition. A definition takes every `issueTracker` key except `project`, `tracker`
and `match`. Its `provider` is required. For the `github` tracker, a definition can leave `account` out, because each
repo can set it.

A repo uses a definition when `issueTracker.tracker` names it. Then tasker merges the two:

- The keys that the repo sets win over the keys of the definition.
- The repo must not set `provider`. The provider comes only from the definition.
- If the name is not under `trackers`, tasker reports an error at `repos.<key>.issueTracker.tracker`.
- If the definition has an error, tasker reports it once, under `trackers.<name>`.
- For the `github` tracker, tasker checks `account`, `assignee`, `inProgressLabel`, `doneLabel` and `abortStatus` on the
  merged `issueTracker` of each repo.
- For the `jira` tracker, tasker checks `account`, `inProgressLabel`, `doneLabel`, `project`, `site` and `board` on the
  merged `issueTracker` of each repo. The path of each error is `repos.<key>.issueTracker.<name>`, also for a value from
  a definition. A definition that no repo uses gets no Jira error.

## `assistant`

`assistant` has three required keys and no other key: `plan`, `execute` and `review`. Each key is an assistant role, and
its value is an object with these keys:

| Key        | Type                            | Default  | Notes                                                                                                                                          |
| ---------- | ------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `provider` | `"claude"`, `"pi"` or `"codex"` | required | The assistant that runs the role. `claude` selects Claude Code. `pi` runs only on Linux. The execute role of `pi` needs `bwrap` on the `PATH`. |
| `model`    | non-empty string                | required | The model of the role. It must have a form that the provider of the role accepts.                                                              |
| `effort`   | `"low"`, `"medium"` or `"high"` | required | The effort of the role.                                                                                                                        |
| `config`   | object                          | `{}`     | The configuration of the provider of the role. Only `pi` has keys.                                                                             |

For `pi`, `config` takes these keys:

| Key                 | Type                      | Default | Notes                                                                                                              |
| ------------------- | ------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| `trustedExtensions` | list of non-empty strings | `[]`    | The extensions that a pi session of the role can trust. See the paragraph that starts '`trustedExtensions` lists'. |
| `correctiveTurns`   | integer, 0 or more        | `1`     | The most corrective turns that the `pi` provider starts in one run for an answer that tasker refuses.              |

`claude` and `codex` accept no key in `config`. An unknown key gives the error
`repos.<key>.assistant.<role>.config.<name>: unrecognized key`.

The roles of one repo can have different providers. If the `provider` of a role is missing or unknown, the loader gives
an error at `repos.<key>.assistant.<role>.provider`. For that role, the loader then tests neither the keys of `config`
nor the form of the model. It still reports the other errors of the role in the same run.

A new session uses the provider, the model, the effort and the `config` of its role, unless the command gives override
options. The override options are `--provider`, `--model`, `--effort` and `--config`. Here `--provider` is a flag of a
`tasker` command, and its value is the provider of the session. The override options change the values of one new
session and do not change the file. The commands `plan`, `execute`, `review`, `retry`, `resume` and `approve-credits` of
`tasker task` take them. A continued session keeps the provider, the model and the effort that it started with. A
continued `pi` session runs on the model that pi reported, if pi reported one.

A continued `pi` session trusts the extensions that it recorded. If its role has the provider `pi`, the session also
trusts the extensions of the role and uses the `correctiveTurns` of the role. If its role has another provider, the
session trusts only the recorded extensions and has one corrective turn.

`trustedExtensions` lists the keys of extensions that a pi session can trust. An extension is a code file that pi loads
into its own process. A key matches only an equal string. A continued session keeps its recorded list and adds keys from
the current list of its role, if the role has the provider `pi`. Before a pi task run starts pi, it checks this list in
a precheck. If a run changes the provider of the role to `pi`, give the whole list as `trustedExtensions` in `--config`,
because the role has no list.

The key of each source:

- A file or a folder in `extensions/` of [the agent folder of pi](dev/code/assistants.md#the-agent-folder): its absolute
  path, with no symbolic link resolved, as a refusal prints it. Each entry of the folder needs its key, also a file that
  pi does not load.
- An entry of `extensions` in the `settings.json` of pi: the entry as written, with no leading `+`.
- An entry of `packages` in the `settings.json` of pi: the entry as written, or its `source`.
- A built-in extension of pi: `builtin:<name>`, for example `builtin:codemode`.

The doctor check `superpowers:pi` needs the superpowers package, so a pi run needs the source of that package in the
list. The list needs no key for a built-in extension that an entry `-builtin:<name>` in `extensions` of the
`settings.json` of pi stops. The list needs no key `builtin:mcp`, because each pi run turns off MCP with `--no-mcp`. An
entry `+builtin:mcp` in that `settings.json` still needs the key.

For the `claude` provider, `model` must have one of these forms:

- An alias: `sonnet`, `opus`, `haiku`, `opusplan` or `fable`.
- A full id: `claude-` followed by lowercase letters, digits, `.` and `-`. For example, `claude-opus-5-5`.
- Either form with the suffix `[1m]`. For example, `opus[1m]`.

Any other model gives the error `repos.<key>.assistant.<role>.model: is not a claude model: <value>`.

For the `pi` provider, `model` must have the form `<provider>/<model-id>`. tasker splits the model at its first `/`.
Both parts must not be empty, and the model must hold no white space. The part before the first `/` is the upstream. The
upstream is the model service that `pi` calls and that bills the task. So `<provider>` in this form means the upstream,
not the provider of the session. For example, `openrouter/openrouter/auto` has the upstream `openrouter` and the model
id `openrouter/auto`.

Configure a model id that the catalog of `pi` holds. The catalog is the list of models that `pi` knows. For another id,
`pi` picks a model other than the configured one. For example, with the upstream `openrouter`, the resolver of `pi` can
pick the custom id `openrouter/anthropic/claude-new-x` for the model id `anthropic/claude-new-x`. It can also pick the
catalog id `openrouter/auto-beta` for the model id `auto-be`. No one measured a model call with these picks. To test an
id, follow these steps:

1. Run `pi --offline --list-models <upstream>`.
2. Keep only the rows whose `provider` column is `<upstream>`. In this output of `pi`, `provider` means the upstream.
3. If the `model` column of such a row equals the id, the catalog holds the id.

The list of this test can differ from the catalog of a task run. No one tested whether the catalog changes without an
upgrade of `pi`, for example from the remote catalog of `pi`.

A `pi` model must not end in a thinking level of `pi`. The levels are `:off`, `:minimal`, `:low`, `:medium`, `:high`,
`:xhigh` and `:max`. Another `:` suffix passes, for example `:free`. The reasons:

- The default provider of pi must never choose the service that runs and bills the task. Here, the default provider of
  pi is its default upstream.
- The effort of the role is the one source of the thinking level, because two sources can disagree.

A model in another form gives the error
`repos.<key>.assistant.<role>.model: is not a pi model in the form <provider>/<model-id>: <value>`. A model that ends in
a thinking level gives the error `repos.<key>.assistant.<role>.model: ends in the pi thinking level <level>: <value>`.
If a model has both faults, only the first error shows.

Only the provider `codex` has no model check.

The command `tasker model` changes the `provider`, the `model`, the `effort` and the `config` of one assistant role or
one session role. A key with no option keeps its value. [`sessions`](#sessions) gives the other keys that the command
changes for a session role.

The option `--config` takes a JSON object. Its rules are the same for an assistant role and a session role. The provider
of the role decides what tasker does with this object:

- If the provider stays the same, tasker merges the keys of the object into the `config` of the role. A new value
  replaces the old value as a whole, also a list.
- If the provider changes, the object is the whole new `config`.

In both cases, `null` as the value of a key removes the key. Tasker never writes this `null` to the file. If no key
stays, tasker removes `config` from the file.

If the provider changes with no `--config`, the old `config` stays. If the old `config` does not fit the new provider,
the command fails and does not change the file. To remove the old `config`, give `--config '{}'` with the new provider.

The command changes the file that "Where the file is" names. It keeps the other keys and their order. It writes an
indent of two spaces and keeps the line end at the end of the file. It does not write the defaults. The command has two
limits:

- Integer-like keys move to the front of their object, in number order.
- If a key appears twice in one object, the command keeps only the last copy.

### The agent folder of pi

The agent folder of `pi` holds its credentials, its `settings.json` and its extensions. Tasker passes the agent folder
to each `pi` child as `PI_CODING_AGENT_DIR`. This holds for each task run under `pi` and for the checks `pi version`,
`pi-auth:<upstream>` and `superpowers:pi` of `tasker doctor`. The agent folder is the value of
`TASKER_PI_CODING_AGENT_DIR`, as it stands. If `TASKER_PI_CODING_AGENT_DIR` is not set, the agent folder is
`$HOME/.pi/agent`.

Tasker ignores a `PI_CODING_AGENT_DIR` of its own environment for `pi`. Only the read deny list of a task run still
reads it. A user whose own `pi` uses a `PI_CODING_AGENT_DIR` sets `TASKER_PI_CODING_AGENT_DIR` to the absolute path of
that folder.

The value of `TASKER_PI_CODING_AGENT_DIR` must be an absolute path. A value that starts with `~` or `file://` is not an
absolute path. With a value that is not an absolute path, each task run under `pi` fails before `pi` starts. The checks
`pi version`, `pi-auth:<upstream>` and `superpowers:pi` of `tasker doctor` then report the error.

If `TASKER_PI_CODING_AGENT_DIR` is not set, `HOME` must be set and must be an absolute path. If `HOME` is not set or not
absolute, each task run under `pi` fails before `pi` starts. The checks `pi version`, `pi-auth:<upstream>` and
`superpowers:pi` of `tasker doctor` then report the error. A value of `TASKER_PI_CODING_AGENT_DIR` or `HOME` that is
empty or has only spaces counts as not set.

[The agent folder](dev/code/assistants.md#the-agent-folder) of `docs/dev/code/assistants.md` gives the reasons of the
refusals of a `TASKER_PI_CODING_AGENT_DIR` and of a `HOME` that are not absolute.

### The session folder of pi

`pi` stores its session files in its session folder. Tasker passes the value of `TASKER_PI_CODING_AGENT_SESSION_DIR` to
each `pi` child as `PI_CODING_AGENT_SESSION_DIR`, as it stands. This holds for each task run under `pi` and for the
checks `pi version`, `pi-auth:<upstream>` and `superpowers:pi` of `tasker doctor`. If
`TASKER_PI_CODING_AGENT_SESSION_DIR` is not set, `pi` gets no `PI_CODING_AGENT_SESSION_DIR`. A value that is empty or
has only spaces counts as not set.

Each task run under `pi` gives `pi` a folder under `dataRoot` with `--session-dir`. `--session-dir` wins over
`PI_CODING_AGENT_SESSION_DIR`. So the value does not change where a task run stores its session files.

Tasker ignores a `PI_CODING_AGENT_SESSION_DIR` of its own environment for `pi`. A user whose own `pi` uses a
`PI_CODING_AGENT_SESSION_DIR` sets `TASKER_PI_CODING_AGENT_SESSION_DIR` to the absolute path of that folder.

The value of `TASKER_PI_CODING_AGENT_SESSION_DIR` must be an absolute path. A value that starts with `~` or `file://` is
not an absolute path. With a value that is not an absolute path, each task run under `pi` fails before `pi` starts. The
checks `pi version`, `pi-auth:<upstream>` and `superpowers:pi` of `tasker doctor` then report the error.

See [The environment of a pi child](dev/code/assistants.md#the-environment-of-a-pi-child) of
`docs/dev/code/assistants.md` for more about this refusal.

## `sessions`

The key `sessions` configures the sessions that plan the work and run the tickets of a repo. It is optional and has no
default. It is separate from `assistant`, because `assistant` configures task phase runs. The task commands work with no
key `sessions`, so another project can put its own automation on top of them.

The orchestrator, the spec planner and the ticket planner are optional roles on top of the task commands. The
orchestrator works without the planners. The two planners are intended to go together with the orchestrator, because it
runs the tickets that they plan. tasker does not enforce this.

A session role is one of `orchestrator`, `ticket-planner`, `spec-planner` and `question`. Each session role has its own
entry at `repos.<key>.sessions.<role>`. Each entry is optional. `sessions` accepts no other key.

| Key              | What the entry configures | Limits                                    | Subagent entries                                                                 |
| ---------------- | ------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------- |
| `orchestrator`   | An orchestrator session.  | `maxTaskSubagents`, `maxPlannerSubagents` | `issue-planner`, `write`, `opener`, `reuse`, `task`                              |
| `ticket-planner` | A ticket planner session. | `maxPlannerSubagents`                     | `issue-planner`, `write`, `opener`, `reuse`, `ticket-list`, `ticket-list-review` |
| `spec-planner`   | A spec planner session.   | None                                      | `write`, `opener`, `reuse`                                                       |
| `question`       | A question session.       | None                                      | None. The entry does not accept the key `subagents`.                             |

If an entry of a session role exists, it requires each limit and each subagent entry of its row. The entry has these
keys:

| Key                   | Type                                                | Default  | Notes                                                                                                                                      |
| --------------------- | --------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `provider`            | `"claude"`, `"pi"` or `"codex"`                     | required | The program that runs the session and its subagents. A start can override it with `--provider`.                                            |
| `model`               | non-empty string                                    | required | The model of the session. It must have a form that the provider accepts.                                                                   |
| `effort`              | `"low"`, `"medium"`, `"high"`, `"xhigh"` or `"max"` | required | The effort of the session.                                                                                                                 |
| `config`              | object                                              | `{}`     | The configuration of the provider. Only `pi` has keys.                                                                                     |
| `maxTaskSubagents`    | whole number above 0                                | required | Only for `orchestrator`. The highest count of task subagents of one orchestrator that run at the same time.                                |
| `maxPlannerSubagents` | whole number above 0                                | required | Only for `orchestrator` and `ticket-planner`. The highest count of planner subagents of one session of the role that run at the same time. |
| `subagents`           | object                                              | required | Not for `question`. The subagent entries of the role.                                                                                      |

For `pi`, `config` takes the keys `trustedExtensions` and `correctiveTurns`. They have the types and the defaults that
[`assistant`](#assistant) gives. These two keys have no effect on a session role yet. For `claude` and `codex`, `config`
accepts no key.

A subagent entry is an object with the required keys `model` and `effort`. They have the types of the keys of the
session role. A subagent runs under the provider with which its session started, so its entry has no `provider` and no
`config`. The entry `issue-planner` also requires the key `subagents`, with the entries `issue-draft`, `issue-review`
and `issue-post`. An example of a full path is
`repos.<key>.sessions.orchestrator.subagents.issue-planner.subagents.issue-draft`. The `issue-planner` entries of
`orchestrator` and `ticket-planner` are independent of each other.

Each subagent entry sets the model and the effort of one kind of subagent:

| Key                  | What it sets                                                     | Where it is required                             |
| -------------------- | ---------------------------------------------------------------- | ------------------------------------------------ |
| `issue-planner`      | The model and the effort of a planner subagent.                  | `orchestrator`, `ticket-planner`                 |
| `issue-draft`        | The model and the effort of a draft subagent.                    | Each `issue-planner`                             |
| `issue-review`       | The model and the effort of a review subagent of an issue draft. | Each `issue-planner`                             |
| `issue-post`         | The model and the effort of a post subagent.                     | Each `issue-planner`                             |
| `ticket-list`        | The model and the effort of a ticket list subagent.              | `ticket-planner`                                 |
| `ticket-list-review` | The model and the effort of a ticket list review subagent.       | `ticket-planner`                                 |
| `write`              | The model and the effort of a write subagent.                    | `orchestrator`, `ticket-planner`, `spec-planner` |
| `opener`             | The model and the effort of an opener subagent.                  | `orchestrator`, `ticket-planner`, `spec-planner` |
| `reuse`              | The model and the effort of a reuse subagent.                    | `orchestrator`, `ticket-planner`, `spec-planner` |
| `task`               | The model and the effort of a task subagent.                     | `orchestrator`                                   |

Each of the commands `tasker orchestrator start`, `tasker ticket-planner start` and `tasker spec-planner start` needs
the entry of its own role and the entry `question`. `tasker spec-planner start` needs its two entries also with
`--no-session`. If one of these entries is missing, the command stops. The command names each missing path in this form:

```
repos.<key>.sessions.question is missing: add this entry to the configuration file
```

If a read works and finds no entry of a session role, the session does not start. The reader names the missing path, for
example `repos.<key>.sessions.question`. If a read works and gives no subagent entry, the subagent does not start. The
reader names the missing path, for example `repos.<key>.sessions.orchestrator.subagents.task`. This is a failed start.

The options `--provider`, `--model`, `--effort`, `--config` and `--subagents` of a start command change the values of
the new session and of its subagents.
[The override options](../skills/tasker/references/ticket-planner.md#the-override-options) gives the rules of the
options, also for the values after a later handoff. [The overrides of a start](sessions.md#the-overrides-of-a-start)
gives the rules for the running session.

A start needs the entry of its role also when the options give each value, because the entry holds the limits. No option
of a start changes a limit. The options `--config` and `--subagents` change the entry in the same way as the options of
`tasker model` with these names.

The loader tests the values of a start as it tests an entry. If they do not fit together, the command stops.

The keys `maxTaskSubagents` and `maxPlannerSubagents` have no default. A read that gives no value counts as a failed
read. A value of 0, a negative number, a fraction or a string fails with an error at the path of the key.
[The count of planner subagents](dev/planner-subagent/planner-subagent.md#the-count-of-planner-subagents) gives the
rules of the count.

The command `tasker model` sets the provider, the model, the effort, the `config`, the subagents and the limits of one
session role. [`assistant`](#assistant) gives the rules of `--config` and of the write of the file. These options are
only for a session role:

- `--subagents` takes a JSON object in the shape of the key `subagents` of the role. The command merges the object into
  the old subagents, also into the subagents of `issue-planner`. A value that the object does not give stays. `null` in
  the object is an error and removes nothing.
- `--max-task-subagents` sets `maxTaskSubagents`, and `--max-planner-subagents` sets `maxPlannerSubagents`.

The command compares the model of the role and the model of each of its subagents with the provider, also the models of
subagents that the run does not name. If a model does not fit, the command fails and does not change the file.

The command can also add the entry of a session role. A new entry needs each required value, each limit and each
subagent of the role. If the repo has no key `sessions`, the command adds it.
[`tasker model`](../skills/tasker/references/setup.md#tasker-model) gives the options and the errors.

The user or an agent starts an orchestrator with
[`tasker orchestrator start`](../skills/tasker/references/orchestrator.md), as
[The start of an orchestrator](orchestrator.md#the-start-of-an-orchestrator) says. The command uses the entry
`orchestrator`, with the overrides of the start on top. In a handoff, `tasker orchestrator handoff` starts the new
orchestrator. The user starts the new session of a topic handoff by hand with the prompt of its handoff file, except a
ticket planner. [The steps of the user](orchestrator.md#the-steps-of-the-user) gives the starts of the user.

The command [`tasker ticket-planner start`](../skills/tasker/references/ticket-planner.md) starts the first session of a
milestone planner. After a forced end, it starts a new run. Without an initial name, it starts a ticket set planner. In
a handoff, `tasker ticket-planner handoff` starts the new session.
[The start of a herdr session](sessions.md#the-start-of-a-herdr-session) gives the start of each other later session,
for example after a crash. Each of these starts of a ticket planner uses the entry `ticket-planner`, and a start with
the command puts its overrides on top.

A handoff of a ticket planner or of an orchestrator uses the stored start values of the old session in place of the
values of the entry. The entry must still exist, because it gives the limits. The entry `question` gives the values of
the question sessions. If a start value of the old session is NULL, the entry gives all values. The section "The start
values of the handoff" gives the rules for
[a ticket planner](../skills/tasker/references/ticket-planner.md#the-start-values-of-the-handoff) and for
[an orchestrator](../skills/tasker/references/orchestrator.md#the-start-values-of-the-handoff).

Only an orchestrator with the provider `claude` starts each planner subagent with the Claude Code Agent tool for each
item of planning work. The ticket planner starts each planner subagent under the provider with which its own session
started, as [The start](dev/planner-subagent/planner-subagent.md#the-start) says. A planner subagent is not a session
role. Its start uses the entry `issue-planner` of the role of its starter. Each pane owner starts its opener, reuse and
write subagents under
[The actor of each write action](dev/question-pane/question-pane.md#the-actor-of-each-write-action). The orchestrator
starts each question session, as [Start](dev/question-pane/question-pane.md#start) says.

When `tasker spec-planner start` launches a session, it uses the entry `spec-planner`, with the overrides of the start
on top. With `--no-session`, tasker prints the start prompt for the current session. The current session keeps its own
name, provider, model and effort. See
[`tasker spec-planner start`](../skills/tasker/references/spec-planner.md#tasker-spec-planner) for its startup behavior.

The session role `question` is for a [question session](dev/shared/GLOSSARY.md). A question session has no role in the
terms of [docs/dev/shared/GLOSSARY.md](dev/shared/GLOSSARY.md), so `question` names only a key of `sessions`. A question
session runs under the provider of the entry `question`, for each pane owner.

The provider of a session is the program that runs the session: `claude`, `pi` or `codex`. For a session of a role, the
option `--provider` of its start gives the provider, or else the key `sessions.<role>.provider`. A question session has
only the key. For a task run, the key is `assistant.<role>.provider`. The value of the flag `--kind` of
`herdr agent start` is the provider of the session.

In the rules about the provider, a session of a role is an orchestrator, a ticket planner, a spec planner or a question
session. A question session counts here, although it has no role in the terms of the glossary. A task run is a plan,
execute or review session that tasker starts for a task. Each of these two kinds of session can have the provider
`claude`, `pi` or `codex`.

The `spec-planner` role is for a session that builds the spec for one scope with the user. The ticket planner has the
role `ticket-planner` and uses the key of the same name. See [The ticket planner](dev/planner.md#the-ticket-planner).

A subagent is a helper that runs inside the session that starts it. An orchestrator with the provider `claude` starts a
planner subagent with the Claude Code Agent tool. The ticket planner uses the start path of its provider. The
orchestrator starts one planner subagent for each
[item of planning work](dev/planner-subagent/planner-subagent.md#the-start).

The key `issue-planner` names only the planner subagent. The term [issue planner](dev/shared/GLOSSARY.md) is wider,
because it also names a milestone planner.

The ticket planner starts two kinds of subagents for its ticket list, as
[The ticket list](dev/planner.md#the-ticket-list) says. A ticket list subagent uses the key `ticket-list`. A ticket list
review subagent uses the key `ticket-list-review`.

The planner subagent starts the issue-draft, issue-review and issue-post subagents. The main session of an ad hoc draft
starts the draft subagent and the review subagent. They draft an issue, review a draft and post an approved issue. The
ticket planner starts no issue helper for its work. It sends each item to a planner subagent. An issue subagent of a
planner subagent uses the entries in the `issue-planner` entry of the role of the starter. For an ad hoc draft, an issue
subagent of the main session uses the entries `issue-draft` and `issue-review` of an `issue-planner` entry.

Each pane owner starts the write subagent for approved write actions, as
[the actor table](dev/question-pane/question-pane.md#the-actor-of-each-write-action) says. The write subagent can run an
approved change of the metadata of an issue or of a user-level file, as
[the actor table](dev/question-pane/question-pane.md#the-actor-of-each-write-action) says.

The orchestrator starts a task subagent for each ticket and for each task change. Only an orchestrator with the provider
`claude` reads the key `task`. A read of the tool schema of the Claude Code `Agent` tool gives the parameters `model`
and `effort`. No one measured a model parameter or an effort parameter of a native Codex subagent start. No one measured
a pi session that starts a subagent.
[The start of a task subagent](dev/orchestrator/pick-the-tickets.md#the-start-of-a-task-subagent) gives the steps of the
start.

Each pane owner can start an opener and reuse subagent for its own question pane. The orchestrator starts its own opener
and reuse subagents, as [Start](dev/question-pane/question-pane.md#start) and
[Close and continue](dev/question-pane/question-pane.md#close-and-continue) say. The keys `opener` and `reuse` set only
these subagents, not the question session of the key `question`. Only an orchestrator with the provider `claude` reads
the entries `opener` and `reuse`. The entry of each planner must also have these two entries. Planner pane owners do not
enter the permission table or command lists. For Claude starts, the parameters `model` and `effort` come from the tool
schema of the Claude Code `Agent` tool.
[The model of an opener subagent or a reuse subagent](dev/question-pane/question-pane.md#the-model-of-an-opener-subagent-or-a-reuse-subagent)
gives the steps of the start.

A read of the tool schema of the `Agent` tool of Claude Code gave these facts. With no model, the subagent uses the
model of its agent definition. Without one, it uses the default, which is the model of the parent session. A configured
default subagent model wins over the model of the parent session. With no effort, the subagent runs at its usual effort.

The loader tests each model against the provider of its session role, for the role and for each of its subagent entries.
An error names the full path of the model. These paths are possible:

- `repos.<key>.sessions.<role>.model`
- `repos.<key>.sessions.<role>.subagents.<subagent>.model`
- `repos.<key>.sessions.<role>.subagents.issue-planner.subagents.<subagent>.model`

One run reports all errors. If the `provider` of a role is missing or unknown, the loader gives an error at
`repos.<key>.sessions.<role>.provider`. For that role, the loader then tests neither the keys of `config` nor the form
of each model. It still reports the other errors of the role in the same run.

For the provider `claude`, `model` must have one of the forms that [`assistant`](#assistant) gives for the `claude`
provider. Any other model gives the error `is not a claude model: <value>` at the path of the model. For example:

```
repos.tasker.sessions.orchestrator.subagents.issue-planner.subagents.issue-draft.model: is not a claude model: gpt-5
```

The `Agent` tool lists only the models `sonnet`, `opus`, `haiku` and `fable`. So the loader accepts a model that the
`Agent` tool does not list, for example `claude-opus-5-5` or `opusplan`.

These starts use the map of [The model of the start](dev/planner-subagent/planner-subagent.md#the-model-of-the-start):
the start of a planner, task, opener, reuse or write subagent. They pass only a `model` that the map gives, or no
`model`. The issue subagent starts of a planner subagent and of the main session of an ad hoc draft use the same map.
The starts of the two kinds of subagents of the ticket list also use it. Each `model` that the map passes is in the list
of the tool schema of the `Agent` tool. An example of a value that the map does not name is `opusplan`. For such a
value, the start passes no `model`.

These facts come from the map and from reads of the tool schema of the `Agent` tool, not from a measure of a start. No
one measured a start of a task subagent, an opener subagent or a reuse subagent. No one measured a start of a write,
planner, task, opener or reuse subagent with a model that the `Agent` tool does not list. So no one measured whether
such a model makes a start fail.

For the provider `pi`, `model` must have the form `<provider>/<model-id>`, for example
`openrouter/deepseek/deepseek-v4.1-flash`. In this form, `<provider>` means the upstream, not the provider of the
session. The model must not end in a pi thinking level, because the effort gives the level. Two errors are possible,
both at the path of the model:

- `is not a pi model in the form <provider>/<model-id>: <value>`
- `ends in the pi thinking level <level>: <value>`

A model with both faults gets only the first error.

The loader accepts each of the five efforts under `pi`. Only `xhigh` and `max` were measured, with the model
`openrouter/deepseek/deepseek-v4.1-flash`. For that model, pi can use the level `max` after `--thinking xhigh`. No one
measured the cause. No one measured the efforts `low`, `medium` and `high`.

For the provider `codex`, tasker has no rule for the model, so the loader accepts each model. If you change a role to
`codex`, give a model of Codex to the role and to each of its subagents. tasker gives no error for a model that does not
fit. The loader accepts each of the five efforts under `codex`.

### The seam of a provider

This section covers a session of a role, not a task run. The provider of such a session is the value of `--provider` of
its start, or else the `provider` of its entry in `sessions`. The table has one row for each provider that the entry
accepts. Name gives the flags of the session name. Messages names the tools that send and list messages between
sessions.

| Provider | Name                                                                                                                | Model                                   | Effort                               | First prompt      | Messages                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------ | ----------------- | -------------------------------------------------- |
| `claude` | `-n <name>`                                                                                                         | `--model <model>`                       | `--effort <effort>`                  | The last argument | `SendMessage` and `ListAgents`                     |
| `pi`     | `-n <name>`                                                                                                         | `--provider <upstream> --model <model>` | `--thinking <effort>`                | The last argument | None                                               |
| `codex`  | No start flag gives the name. See [The name step of a Codex session](sessions.md#the-name-step-of-a-codex-session). | `--model <model>`                       | `-c model_reasoning_effort=<effort>` | The last argument | `codex queue --thread <Codex ID> --message <text>` |

For `pi`, `<upstream>` is the part of the model before the first `/`. Two flags have the name `--provider`. The flag in
the table belongs to `pi`, and its value is the upstream. The flag of a `tasker` command, for example `tasker model`,
has the provider of a session as its value. The flag of `pi` makes sure that the default provider of pi does not choose
the service that bills the session. Here, the default provider of pi is its default upstream.

Each Codex start of a session role has the `--approve-for-me` flag, also a start by hand. The full form is
`codex --approve-for-me --model <model> -c model_reasoning_effort=<effort> "<prompt>"`. The start has no other sandbox
or approval argument, and it has no fallback. If Codex refuses the flag, the refusal is an ordinary start error.

The Messages cell of `pi` is "None", because a pi session with only the tool `bash` has no tool that sends or lists
messages.

A question pane sends its messages with `herdr pane send-text` and `herdr pane send-keys` for each provider, as
[question-pane/question-pane.md](dev/question-pane/question-pane.md) says. The Messages cell stays "None" for `pi`,
because it names the tools of the provider. No one measured a send with these two commands into a pi pane.

A pi session of a role has these limits:

- The shell tool of pi runs with the rights of the user. No guard extension and no sandbox of tasker applies. A task run
  with the provider `pi` has a guard extension, as [The guard extension](dev/code/assistants.md#the-guard-extension)
  says.
- The start gives no permission flag, because no one measured a permission mode.
- No one measured whether pi asks before a tool call after a start without `--no-approve`.
- The default tool set of pi is not measured.
- A valid provider does not show that each procedure after the start supports the provider. For example, the messages
  outside a question pane, the session list and the closure of a session are not shown for `pi`.

A start with `codex` does not show support for messages, scheduled jobs or subagents.

A new assistant provider is also a provider of the session roles. So its ticket also adds its row to this table, as
[Add an assistant provider](dev/code/code-conventions.md#add-an-assistant-provider) says. The reason: each provider has
its own flags and its own message tools.

## `forge`

| Key           | Type                                | Default   | Notes                                             |
| ------------- | ----------------------------------- | --------- | ------------------------------------------------- |
| `provider`    | `"github"`                          | required  | The kind of forge.                                |
| `account`     | non-empty string                    | required  | The account to use.                               |
| `mergeMethod` | `"merge"`, `"squash"` or `"rebase"` | `"merge"` | How to merge a pull request.                      |
| `draftPr`     | boolean                             | `false`   | Whether tasker creates a pull request as a draft. |

The forge account and the issue tracker account serve different services. They can use different accounts. Each repo
needs `repos.<key>.forge` before tasker can run a forge operation. If it is missing, tasker reports the repo key and
`repos.<key>.forge`.

## `vcs`

`vcs` selects the version control provider of the repo. It also holds the configuration of that provider.

| Key        | Type    | Default | Notes                                                             |
| ---------- | ------- | ------- | ----------------------------------------------------------------- |
| `provider` | `"git"` | `"git"` | The kind of version control. `"git"` is the only permitted value. |
| `config`   | object  | `{}`    | The configuration of the provider. The provider validates it.     |

For `"git"`, `config` takes these keys:

| Key           | Type             | Default  | Notes                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------- | ---------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `authorName`  | non-empty string | optional | The name of the author of a commit. Provision writes it as exactly one `user.name` line in the bare clone. If it is missing, provision writes nothing for it on a fresh clone and removes every local `user.name` line on a complete clone, and git uses the global identity.                                                                                                                   |
| `authorEmail` | non-empty string | optional | The email of the author of a commit. Provision writes it as exactly one `user.email` line in the bare clone. If it is missing, provision writes nothing for it on a fresh clone and removes every local `user.email` line on a complete clone, and git uses the global identity.                                                                                                                |
| `sshKey`      | non-empty string | optional | The path of the SSH key that git uses. Provision writes `core.sshCommand` in the clone (through the include file `tasker-ssh.config`) and sets `GIT_SSH_COMMAND` for each call to the remote. The command is `ssh -i '<key>' -o IdentitiesOnly=yes -o BatchMode=yes`. A key with a passphrase fails unless `ssh-agent` holds it. If it is missing, provision sets no ssh command for the clone. |

The key `repos.<key>.git` does not exist. tasker reports it as `repos.<key>.git: unrecognized key`. Put the git
configuration under `vcs.config`.

## Errors

tasker reports each problem on its own line. A line has the dotted path of the key, a colon and a message. The first
line says `Invalid configuration:`. For example:

```
Invalid configuration:
  - repos.tasker.verify.commands: Too small: expected array to have >=1 items
  - repos.tasker.verify.comands: unrecognized key
```

The message of a built-in check can differ from this example. The path always names the bad key. A problem with no key
uses `(config)` as its path.

A configuration error stops the affected commands. The affected commands are all tasker commands that load the
configuration. They include `tasker install-skills`, the last step of `npm run install:global`.

The keys `kind`, `models`, `maxPlannerSubagents` and `maxTaskSubagents` of `repos.<key>.sessions` do not exist. tasker
reports each of them on its own line:

```
repos.<key>.sessions.kind: unrecognized key
repos.<key>.sessions.models: unrecognized key
repos.<key>.sessions.maxPlannerSubagents: unrecognized key
repos.<key>.sessions.maxTaskSubagents: unrecognized key
```

This error stops the affected commands. To fix it, follow these steps for each repo in the configuration file. The
tables of [`sessions`](#sessions) give the keys that each role needs.

1. Move the role entries from `sessions.models` to `sessions`. The role entries are `orchestrator`, `ticket-planner`,
   `spec-planner` and `question`.
2. Give each role entry the key `provider` with the value of the old key `sessions.kind`. If the file has no such key,
   use the value `claude`.
3. Copy each subagent entry from `sessions.models` to each place that needs it. The entries `issue-draft`,
   `issue-review` and `issue-post` go into `subagents` of each `issue-planner`.
4. Add the missing entries.
5. Move `maxTaskSubagents` to `orchestrator`. Copy `maxPlannerSubagents` to `orchestrator` and to `ticket-planner`. If
   the file does not have a limit, add it. The old default was 3.
6. Remove the keys `kind`, `models`, `maxPlannerSubagents` and `maxTaskSubagents` from `sessions`.
7. Run `tasker install-skills`.

The value `claude-code` of `repos.<key>.assistant.<role>.provider` does not exist. tasker reports it as
`repos.<key>.assistant.<role>.provider: Invalid option: expected one of "claude"|"pi"|"codex"`. This error stops the
affected commands. To fix it, follow these steps:

1. Change the value `claude-code` to `claude` in the `provider` of each role in the configuration file.
2. Run `tasker install-skills`.

The keys `provider`, `models`, `trustedExtensions`, `correctiveTurns` and `account` of `repos.<key>.assistant` do not
exist. tasker reports each of them as `repos.<key>.assistant.<name>: unrecognized key`. It also reports each missing
role at `repos.<key>.assistant.<role>`. This error stops the affected commands. To fix it, follow these steps for each
repo in the configuration file:

1. Move the entries `plan`, `execute` and `review` from `assistant.models` to `assistant`.
2. Give each role the key `provider` with the value of the old key `assistant.provider`.
3. For each role with the provider `pi`, copy `trustedExtensions` and `correctiveTurns` into `config` of the role.
4. Remove the keys `provider`, `models`, `trustedExtensions`, `correctiveTurns` and `account` from `assistant`.
5. Run `tasker install-skills`.

## Example

```json
{
  "dataRoot": "$HOME/.local/share/tasker",
  "skillsDirs": ["~/.claude/skills", "~/.agents/skills"],
  "limits": { "bootstrapTimeoutMin": 10, "verifyTimeoutMin": 20 },
  "repos": {
    "tasker": {
      "remote": "git@github.com:codeguru42/tasker.git",
      "issueTracker": { "provider": "github", "account": "codeguru42" },
      "assistant": {
        "plan": { "provider": "claude", "model": "opus", "effort": "high" },
        "execute": { "provider": "claude", "model": "sonnet", "effort": "medium" },
        "review": { "provider": "claude", "model": "opus", "effort": "high" }
      },
      "sessions": {
        "orchestrator": {
          "provider": "claude",
          "model": "opus",
          "effort": "high",
          "maxTaskSubagents": 3,
          "maxPlannerSubagents": 3,
          "subagents": {
            "issue-planner": {
              "model": "opus",
              "effort": "high",
              "subagents": {
                "issue-draft": { "model": "opus", "effort": "high" },
                "issue-review": { "model": "opus", "effort": "high" },
                "issue-post": { "model": "sonnet", "effort": "low" }
              }
            },
            "write": { "model": "sonnet", "effort": "medium" },
            "opener": { "model": "sonnet", "effort": "low" },
            "reuse": { "model": "sonnet", "effort": "low" },
            "task": { "model": "sonnet", "effort": "medium" }
          }
        },
        "ticket-planner": {
          "provider": "claude",
          "model": "opus",
          "effort": "high",
          "maxPlannerSubagents": 3,
          "subagents": {
            "issue-planner": {
              "model": "opus",
              "effort": "high",
              "subagents": {
                "issue-draft": { "model": "opus", "effort": "high" },
                "issue-review": { "model": "opus", "effort": "high" },
                "issue-post": { "model": "sonnet", "effort": "low" }
              }
            },
            "write": { "model": "sonnet", "effort": "medium" },
            "opener": { "model": "sonnet", "effort": "low" },
            "reuse": { "model": "sonnet", "effort": "low" },
            "ticket-list": { "model": "opus", "effort": "high" },
            "ticket-list-review": { "model": "opus", "effort": "high" }
          }
        },
        "spec-planner": {
          "provider": "claude",
          "model": "opus",
          "effort": "high",
          "subagents": {
            "write": { "model": "sonnet", "effort": "medium" },
            "opener": { "model": "sonnet", "effort": "low" },
            "reuse": { "model": "sonnet", "effort": "low" }
          }
        },
        "question": { "provider": "claude", "model": "opus", "effort": "medium" }
      },
      "verify": { "commands": ["npm run check"] }
    }
  }
}
```
