# tasker

tasker takes an issue from an issue tracker and drives an AI coding assistant through plan, build, verify, review, and
merge.

## Requirements

- Node.js 26 or later
- npm
- git
- An AI coding assistant: tasker runs Claude Code with the `claude` command. The
  [assistant configuration](docs/config.md#assistant) selects it.
- An issue tracker: for a GitHub tracker, tasker runs the `gh` command, as the
  [tracker configuration](docs/config.md#issuetracker) says. The `gh` login of the account of `issueTracker.account`
  needs the token scope `repo`. A repo that sets `issueTracker.board` also needs the scopes `project` and
  `read:project`, as the [token scopes](docs/config.md#token-scopes) say. For a Jira tracker, tasker runs `acli`, as
  [the acli login](docs/config.md#the-acli-login) says. A Jira repo that sets `baseBranchFieldName` also needs a Jira
  API token, as [the Jira API token](docs/config.md#the-jira-api-token) says.

## Install

1. Clone the repository: `git clone https://github.com/codeguru42/tasker.git`. In an existing clone, run the commands
   for the kind of install instead:
   - For a stable release, run `git fetch --tags`. Step 3 then checks out the tag.
   - For a development version, run `git checkout main`, then `git pull --ff-only origin main`. `git fetch --tags`
     changes only the remote branches and the tags, not the local `main`.
2. Go to the folder of the clone: `cd tasker`
3. Optional: to install a stable release, check out its tag, for example `git checkout 2026.10.24`. To give the install
   a version of your own, add a local tag on HEAD: `git tag <version>`.
4. Run `npm run install:global`. On the newest commit of `main`, it installs a development version.

The script stops before the install when HEAD has two or more tags. It also stops when the working tree has changes,
also untracked files. The script runs `tasker install-skills`, so that an assistant finds the `tasker` skill.

For an update of a stable release, run `git fetch --tags`, then check out the tag of the new version, then do step 4.
For an update of a development version, run `git checkout main`, then `git pull --ff-only origin main`, then do step 4.

[docs/dev/code/release.md](docs/dev/code/release.md) gives the steps of a stable release and of a pre-release. For the
pre-release steps, see [Install a pre-release](docs/dev/code/release.md#install-a-pre-release).

`tasker --help` lists the root commands. `tasker help task` lists task commands and views. `tasker --version` prints the
version. `tasker` with no command prints the same usage to stderr and exits with code 1. An unknown command or option
prints an error and exits with a non-zero code.

## Configuration

tasker reads one configuration file. It reads `$TASKER_CONFIG`. If that is not set, it reads
`$XDG_CONFIG_HOME/tasker/config.json`. If that is not set, it reads `$HOME/.config/tasker/config.json`.

Run `tasker show-config-schema` to find configuration keys, types, accepted values, defaults and descriptions. See the
[configuration reference](docs/config.md) for details. Run `tasker show-config` to see the configuration with the
defaults filled in. Run `tasker doctor` to make sure that the machine is set up.

## Quick start

In each command, `<issue>` is the [issue key](skills/tasker/SKILL.md#issue-keys) of the issue, for example
`owner/repo#N`.

1. Run `tasker task start <issue>` to make the task and its worktree.
2. Run `tasker task plan <issue>` to let the assistant write a plan.
3. Run `tasker task show-plan <issue>` to read the plan.
4. Run `tasker task approve <issue>` to approve the plan.
5. Run `tasker task execute <issue>` to let the assistant do the work.
6. Run `tasker task verify <issue>` to run the verify commands of the repo.
7. Run `tasker task review <issue>` to let the assistant review the work.
8. Run `tasker task accept <issue>` to accept the work.
9. Run `tasker task merge <issue>` to land the work on the base branch.
10. Run `tasker task finish <issue>` to remove the worktree and the task branch.

Run `tasker task status` to list the tasks and their states. Run `tasker task show <issue>` to see the details of one
task.

[The skill index](skills/tasker/SKILL.md) lists all the commands. Use `tasker task <name> --help` for task command
options.

## States

Each task moves through states. A command works only in some states. [The state machine doc](docs/statemachine.md) gives
the states and the edges.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to start work as a contributor.
