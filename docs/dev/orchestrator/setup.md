---
name: orchestrator-setup
description: Load this document when you set up a new machine for an orchestrator.
---

# Set up a new machine

This page gives the steps to set up a new machine, so that an orchestrator session can run the tickets of
codeguru42/tasker there. The user is the person who sets up the machine. The user does each step of this page. The local
clone is `$HOME/src/mine/tasker`. The configuration file is the file of tasker that [docs/config.md](../../config.md)
describes.

## The tools

1. Install git, gh, Claude Code and nvm.
2. Log in to gh as the account `codeguru42`: `gh auth login --hostname github.com --scopes project`. The scope `project`
   is for the project board. [The token scopes of docs/config.md](../../config.md#token-scopes) give the scope that
   tasker needs. If a command of the project board fails for a missing scope, follow the fix in
   [The project board](../shared/issues.md#the-project-board).
3. Make sure that the ssh key of the account reaches `git@github.com`, because the remote of the repo uses ssh:
   `ssh -T git@github.com`. [Facts about outside tools](../code/version-control.md#facts-about-outside-tools) gives the
   exit codes of this command. If the exit code shows a wrong key, fix the ssh key of the account. Then run the command
   again.

## The local clone

1. Clone the repo to the local clone: `git clone git@github.com:codeguru42/tasker.git $HOME/src/mine/tasker`. The
   orchestrator and its task subagents run git and `tasker` from this clone.
2. In the local clone, run `nvm install`, so that the clone uses the Node version of step 1 of
   [Set up a working copy](../../../CONTRIBUTING.md#set-up-a-working-copy).
3. [The folder bullet of Limits](../shared/limits.md#limits) gives the place of the task worktree. Do not change the
   other entries of `$HOME/src/mine/tasker-worktrees/`. They belong to other work.

## The installed tasker

The orchestrator runs the tickets with the installed `tasker`, as [docs/orchestrator.md](../../orchestrator.md) says.

1. Set up the configuration file:
   - Open the configuration file. [Where the file is](../../config.md#where-the-file-is) gives its place.
   - If the configuration file does not exist, make it with the top-level keys of
     [the example of docs/config.md](../../config.md#example), for example `dataRoot`, `skillsDirs` and `limits`.
   - Under `repos`, add this entry. In a new file, it is the only entry under `repos`:

   ```json
   "codeguru42/tasker": {
     "issueTracker": { "provider": "github", "account": "codeguru42", "updateOnStart": true, "updateOnFinish": true },
     "remote": "git@github.com:codeguru42/tasker.git",
     "defaultBaseBranch": "main",
     "bootstrap": { "commands": ["npm ci"], "env": [] },
     "verify": { "commands": ["npm run check"], "env": [] },
     "assistant": {
       "plan": { "provider": "claude", "model": "claude-opus-5-5", "effort": "medium" },
       "execute": { "provider": "claude", "model": "claude-sonnet-5-5", "effort": "medium" },
       "review": { "provider": "claude", "model": "claude-opus-5-5", "effort": "medium" }
     },
     "sessions": {
       "orchestrator": {
         "provider": "claude",
         "model": "claude-sonnet-5-5",
         "effort": "medium",
         "maxTaskSubagents": 3,
         "maxPlannerSubagents": 3,
         "subagents": {
           "issue-planner": {
             "model": "claude-opus-5-5",
             "effort": "high",
             "subagents": {
               "issue-draft": { "model": "claude-opus-5-5", "effort": "high" },
               "issue-review": { "model": "claude-opus-5-5", "effort": "high" },
               "issue-post": { "model": "claude-sonnet-5-5", "effort": "low" }
             }
           },
           "write": { "model": "claude-sonnet-5-5", "effort": "low" },
           "opener": { "model": "claude-sonnet-5-5", "effort": "low" },
           "reuse": { "model": "claude-sonnet-5-5", "effort": "low" },
           "task": { "model": "claude-sonnet-5-5", "effort": "medium" }
         }
       },
       "ticket-planner": {
         "provider": "claude",
         "model": "claude-opus-5-5",
         "effort": "high",
         "maxPlannerSubagents": 3,
         "subagents": {
           "issue-planner": {
             "model": "claude-opus-5-5",
             "effort": "high",
             "subagents": {
               "issue-draft": { "model": "claude-opus-5-5", "effort": "high" },
               "issue-review": { "model": "claude-opus-5-5", "effort": "high" },
               "issue-post": { "model": "claude-sonnet-5-5", "effort": "low" }
             }
           },
           "write": { "model": "claude-sonnet-5-5", "effort": "low" },
           "opener": { "model": "claude-sonnet-5-5", "effort": "low" },
           "reuse": { "model": "claude-sonnet-5-5", "effort": "low" },
           "ticket-list": { "model": "claude-opus-5-5", "effort": "high" },
           "ticket-list-review": { "model": "claude-opus-5-5", "effort": "high" }
         }
       },
       "question": { "provider": "claude", "model": "claude-sonnet-5-5", "effort": "high" }
     }
   }
   ```

   A start of an orchestrator needs the entries `orchestrator` and `question`.
   [The section `sessions` of docs/config.md](../../config.md#sessions) gives the keys of each entry.

2. In the local clone, do the steps of [the Install section of README.md](../../../README.md#install). The steps run
   `npm run install:global`. The script never checks out another commit. The script runs `tasker install-skills`. That
   command copies the skills of the installed tasker into each folder of `skillsDirs`. These skills come from the folder
   `skills/` of the repo. That command needs the configuration file.
3. Run `tasker doctor`. It must pass. If a check fails, fix the cause that the check names. Then run `tasker doctor`
   again.
4. If the tasker clone does not exist yet, run `tasker task start` for one issue first. Then, in the local clone, add
   the read-only `tasker` remote, as steps 1 and 2 of
   [docs/dev/task-subagent/rebase-conflicts.md](../task-subagent/rebase-conflicts.md#procedure) say.

## Claude Code

The repo file `.claude/settings.json` needs no change, as
[the plain-form rule](../shared/tasker-commands.md#the-plain-form-rule) says.

The permission rules of the actors of the orchestration live in the docs. See [the permission model](permissions.md).
The exception is the ask rules of the steps below. They live in the user file and reach each actor.

1. In `$HOME/.claude/settings.json`, set `permissions.defaultMode` to `"auto"`.
2. Add these rules to `permissions.ask`, so that the user approves each such command:
   - `Bash(tasker task approve-credits)`, `Bash(tasker task approve-credits *)`, `Bash(tasker task abort)`,
     `Bash(tasker task abort *)`, and `Bash(tasker task update-branch *--undo*)`. Keep the old ask rules until you
     install the first version with `tasker task`.
   - `Bash(git push --force*)`, `Bash(git push * --force*)`, `Bash(git push -f *)`, `Bash(git push * -f *)` and
     `Bash(git push * +*)`
   - Each git command and each `cd` command that names the data root of the installed tasker, for example
     `Bash(git -C $HOME/.local/share/tasker/*)`, `Bash(git --git-dir $HOME/.local/share/tasker/*)`,
     `Bash(git --git-dir=$HOME/.local/share/tasker/*)`, `Bash(git --work-tree $HOME/.local/share/tasker/*)`,
     `Bash(git --work-tree=$HOME/.local/share/tasker/*)` and `Bash(cd $HOME/.local/share/tasker/*)`
3. In each rule, write the absolute path of the home folder in place of `$HOME`.
4. Install the skill `simple-english` in `$HOME/.claude/skills/`.
5. The repo holds the skill `/session-review` in `.claude/skills/session-review/`. If
   `$HOME/.claude/skills/session-review/` exists, remove it, because Claude Code loads that copy in place of the copy of
   the repo.
6. Install the Claude Code plugin `superpowers`: `claude plugin install superpowers@claude-plugins-official`.
7. In `$HOME/.claude/CLAUDE.md`, add the line `activate simple-english in all sessions`.
8. Install the skill `domain-modeling` from the GitHub repository `mattpocock/skills`. The source of the skill is
   `skills/engineering/domain-modeling/`. The `npx` command below installs the skill.
   - Make an empty folder, run `git init` in it, and run
     `npx skills@latest add mattpocock/skills --skill domain-modeling --agent claude-code --yes` there.
   - Copy the folder `.claude/skills/domain-modeling/` of that folder to `$HOME/.claude/skills/`.

## Codex

1. Install Codex: `npm install -g @openai/codex`.
2. Log in to Codex: `codex login`.

## pi

1. Install pi: `curl -fsSL https://pi.dev/install.sh | sh`. No one tested this command.
2. Log in to each upstream with `/login` in pi.
3. Install superpowers: `pi install git:github.com/obra/superpowers`.
4. Copy the skill folder `simple-english` that Claude Code installs in `$HOME/.claude/skills/` to
   `$HOME/.agents/skills/`.
