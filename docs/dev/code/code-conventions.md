---
name: code-conventions
description: Load this document when you change the layout or coding rules of tasker.
---

# Code conventions

This page describes how the code of tasker is laid out and how to test it. [rules.md](../shared/rules.md#code) gives the
rule for when one function serves several cases.

## Layout

- `src/` holds the source of the `tasker` command.
- `src/parent-folders.ts` holds the helper that makes the missing parent folders of a path.
- `src/commands/` holds one file for each command. "Add a command" gives the steps.
- `src/config/` holds the configuration loader, the edit of the configuration file and the grouping of the repos by
  provider. See [docs/config.md](../../config.md).
- `src/store/` holds the task store, the store of the role database and the layout migration. See
  [data-root.md](data-root.md).
- `src/doctor/` holds the code that all doctor checks share. See [doctor.md](doctor.md).
- `src/github/` holds the shared GitHub process boundary and forge session. It starts GitHub commands through
  `src/process/`. See [github.md](github.md).
- `src/issues/` holds the issue tracker code. See [issue-trackers.md](issue-trackers.md).
- `src/forge/` holds the forge interface and implementations. See [forge.md](forge.md).
- `src/assistant/` holds the assistant provider interface, the pick of a provider, the model forms, the configuration
  folders of the assistants, the shared read of a stream line, the removal of placeholders, the shared paths of the
  sandboxes of the providers, the seccomp filter of the sandboxes and the shared program check. See
  [assistants.md](assistants.md).
- `src/process/` holds the code that starts a child process. Every child process starts from a module in this folder.
  The git, GitHub and ssh callers start their processes through its shared helper.
- `src/herdr/` holds silent functions that use the shared child-process boundary for herdr commands.
- `src/phases/` holds the code that runs the commands of a phase. See [phases.md](phases.md).
- `src/vcs/` holds the version control layer. See [version-control.md](version-control.md).
- `src/vcs/git/` holds the git code. See [version-control.md](version-control.md).
- `src/issue-key/` holds the issue key parsers and the resolve of a key to its repo. See [issue-keys.md](issue-keys.md).
- `src/tasks/` holds the steps of the task commands. See [tasks.md](tasks.md).
- `src/state/` holds the state machine. See [statemachine.md](../../statemachine.md).
- `src/plan/` holds the plan answer (its shape and its checks), the order of its todos and the turn result of an execute
  run. See [assistants.md](assistants.md).
- `src/review/` holds the findings answer of a review run (its shape and its checks) and the text form of a list of
  findings. See [assistants.md](assistants.md).
- `src/prompts/` holds the code that fills, versions and archives the prompts, and the code that fills a report. The
  template files live in `prompt-templates/` at the root of the repo. See [assistants.md](assistants.md) and
  [prompt-templates.md](prompt-templates.md).
- `AGENTS.md` is an index that links to the docs. [The section "AGENTS.md" of rules.md](../shared/rules.md#agentsmd)
  says which rule text it holds. Each assistant session reads it first.
- `CLAUDE.md` has one line, `@AGENTS.md`. Claude Code reads `CLAUDE.md`, and the line imports `AGENTS.md`.
- `docs/` holds the docs. `AGENTS.md` links to each of them.
- `test/` holds the tests.
- `test/fixtures/` holds scripts that tests spawn as child processes. It also holds the recorded streams that the tests
  play back, and small modules that a fixture script imports. Such a module imports only `node:` modules, because a
  fixture that loads a file under `test/helpers/` at run time starts slower, which is too slow for the deadline tests.
- `test/helpers/` holds the shared test helpers, one file for each kind of helper, and the tests of each file.
- `scripts/` holds the scripts that run with `node`, for example the scripts that `package.json` runs. Each script
  imports only `node:` modules. The reason: `scripts/install-global.ts` runs `npm ci` itself, so Node runs it when
  `node_modules` can be missing.
- `herdr-scripts/` holds executable package entry points for the planner's herdr workflow. It ships because the package
  omits `scripts/`. Each wrapper imports the built entry point `dist/herdr/script.js` through `../dist/herdr/script.js`
  and holds no herdr command.
- `dist/` holds the build output. Git ignores it.

## Add a command

1. Create `src/commands/<name>.ts`. If the command prints a file of a planner, its name has the form `show-*`, for
   example `tasker spec-planner show-spec`.
2. Export a `RegisterCommand` from that file. A `RegisterCommand` is a function that adds one command to the Commander
   program. The command writes its output through the `Io`, not to `process.stdout`.
3. For a root command, add the function to the `commands` array in `src/commands/index.ts`. For a task command or view,
   add it to `taskCommands` there. `registerTask` adds those commands under `task`.
4. Give the command a description. Give each option a description. Root commands appear in `tasker --help`. Task
   commands and views appear in `tasker task --help`.
5. Add one entry to the Commands section of `skills/tasker/SKILL.md`. A root command uses the heading
   `` ### `tasker <name>` ``. A task command or view uses `` ### `tasker task <name>` ``. Add one sentence about what
   the command does and the state it needs. Link to the matching heading in the phase reference file, for example
   `references/plan.md#tasker-task-refine`. Then add the matching heading to that reference file, with the output, the
   errors and the behavior. If the command has an alias, use the main name in both headings, not the alias. Do not list
   the options.
6. Name the command in the row of each state that it works from. Do this in `src/state/commands.ts` and in the table of
   [the commands of each state](../../statemachine.md#the-commands-of-each-state). Task command rows use bare names.
   `test/state/commands.test.ts` checks them against the help for `tasker task`. In the state check of the command, call
   `taskInState` or `assertTaskState` with the name of the command, not with a list of states.
7. Write the tests first (see "Tests").

The program enables the positional options of Commander. As a result, a root option counts only before the command name.
A command can have an option with the name of a root option, for example `--version`.

Each new command must be in the skill and in the matching help output. `test/skill.test.ts` enforces this rule and the
link rule of step 5. The options live in help only. `test/state/commands.test.ts` checks that each state row names only
task commands from `tasker task --help`.

## Add a version control provider

1. Add the provider id to the `vcs.provider` enum in `src/config/schema.ts`, and add a `vcsBranch("<id>")` branch to the
   union there. Add the id to the `provider` row of the `vcs` table in `docs/config.md`, and describe its `config` keys
   there.
2. Create `src/vcs/<id>/config.ts` with the strict zod schema of its `vcs.config`. Add a case for the id in
   `vcsConfigSchema()` in `src/vcs/config-schema.ts`.
3. Create `src/vcs/<id>/provider.ts`. It implements `VcsProvider` from `src/vcs/provider.ts`.
   [version-control.md](version-control.md#the-provider-interface) gives the rule for the types.
4. Add a case for the id in `createVcsProvider()` in `src/vcs/provider.ts`.
5. Follow the push guard rule in the doc comment of `VcsProvider`.
6. Give the doctor checks of the provider from `doctorChecks()`.
7. Write the tests first (see "Tests").

## Add an operation to the version control provider

[version-control.md](version-control.md#the-provider-interface) gives the import boundary. A command ticket that needs a
git function with no operation adds the operation in the same change.

1. Add the operation to `VcsProvider` in `src/vcs/provider.ts`. Give it a neutral name. Use words such as workspace,
   task ref and revision, not git words such as worktree, branch and commit.
2. Put each new type of the operation in `src/vcs/provider.ts`. If a git module defines the type now, move the type.
   [version-control.md](version-control.md#the-provider-interface) gives the rule for the types.
3. Map the operation to its git function in `src/vcs/git/provider.ts`.
   [version-control.md](version-control.md#the-provider-interface) gives the rule for the mapping.
4. Write the test first (see "Tests"). Add it to `test/vcs/git/provider.test.ts`. If the operation changes nothing, the
   test compares the result of the operation with a direct call of the git function on the same fixture. If the
   operation changes state, the test checks the result and the side effect of the operation, as the existing tests in
   that file do.

## Add an issue tracker provider

1. Add the id to the `issueTracker.provider` enum in `src/config/schema.ts`, and to the `provider` row of the
   `issueTracker` table in `docs/config.md`.
2. Add a key parser for the id to `KEY_PARSERS` in `src/issue-key/resolve.ts`.
3. Create `src/issues/<id>/provider.ts`. It implements `IssueProvider` from `src/issues/provider.ts`, and it imports the
   types of the interface from there. Its `parse` is the entry of `KEY_PARSERS`.
4. Add a branch for the id in `issueProviderFor()` in `src/issues/provider.ts`.
5. Follow the doc comments of `blockingIssues` and `baseBranchHint` in `IssueProvider`.
6. Give the doctor checks of the provider from `doctorChecks()`.
7. Write the tests first (see "Tests").

## Add a forge provider

1. Add the provider name and fields to the forge schema in `src/config/schema.ts`, and document them in
   `docs/config.md`.
2. Create `src/forge/<id>/provider.ts`. It implements `ForgeProvider` from `src/forge/provider.ts` and imports its
   shared types from there.
3. Add the provider factory to `src/forge/registry.ts`. Keep the registry names in agreement with the schema.
4. Use the forge account from `repos.<key>.forge`. Keep it separate from the issue tracker account.
5. Write tests first (see "Tests"). Test provider operations in `test/forge/<id>/provider.test.ts` and selection in
   `test/forge/registry.test.ts`.

## Add an assistant provider

1. Add the id to `ASSISTANT_PROVIDER_IDS`. Add a `roleForm` to the union `RoleSchema` and a `form` to the union in
   `sessionRole()`, all in `src/config/schema.ts`. Add the id to each list of the providers in `docs/config.md`, for
   example the `provider` rows of the tables of `assistant` and `sessions`.
2. If the provider has configuration keys, put their schema in `src/assistant/<id>/config.ts`. Give each key the
   metadata `provider` with the id. Describe the keys in `docs/config.md`.
3. Add the model forms of the id to `src/assistant/models.ts`. Give the forms to the user in `docs/config.md`.
4. Create `src/assistant/<id>/provider.ts`. It implements the interface in `src/assistant/provider.ts`, and it imports
   the types of the interface from there.
5. Add a case for the id to the pick switch in `src/assistant/provider.ts`.
6. The id is also a provider of the session roles. Do these parts for the session roles:
   - Make sure that herdr takes the id in `herdr agent start --kind`.
   - Add the start arguments to `SESSION_ARGS` in `src/commands/role-start.ts`. Add a row for the id to the table of
     [The seam of a provider](../../config.md#the-seam-of-a-provider).
   - If no start flag gives the session its own name, `nameCommand()` in `src/commands/role-start.ts` must give a
     command for it.
   - Add the id to `SESSION_RENAMES` in `src/commands/ticket-planner.ts`. This table decides how
     `tasker ticket-planner name` renames the running session. The value `undefined` means that tasker does not rename
     the session, so it is right only if the session needs no rename.
   - If the provider makes its own session ID, store this ID in `provider_session_id`. The code for `codex` in
     `src/commands/ticket-planner.ts` and `src/store/planner-store.ts` is an example.
   - Add the start arguments to `prompt-templates/question-pane/opener.md`, in the part for a planner and in the part
     for an orchestrator.
   - Decide what shows after a start error whether the session runs. The new provider needs its own check only if the
     pane read does not show this. For `codex`, the check is `findCodexSession()` in `src/herdr/question-panes.ts`, step
     6 of the orchestrator part of `opener.md`, and
     [The start of a herdr session](../../sessions.md#the-start-of-a-herdr-session).
   - Add the provider to these sections of `docs/sessions.md`: "The read of the own name", "The start of a session by
     the user" and "The start of a herdr session".
   - Add the id to the lists of the providers in `skills/tasker/` and in
     [docs/dev/orchestrator/quota.md](../orchestrator/quota.md).
   - Some rules hold only for `pi` and `codex`, for example in [limits.md](../shared/limits.md) and
     [question-pane.md](../question-pane/question-pane.md). Decide for each such rule whether it holds for the new
     provider.

   These parts are not a full list, because no compiler error shows a missing text or a missing branch. Search `src/`,
   `docs/`, `prompt-templates/` and `skills/` for the id of a present provider, for example `codex`. Look at each text
   or branch that treats the providers in different ways.

7. Follow the rule "refuse, never drop" in the doc comment of the interface.
8. Turn each neutral limit of `RunInput` into a rule of the assistant, or refuse the run.
9. Give the doctor checks of the provider from `doctorChecks()`.
10. Give the model of a continued session from `continuedModel()`, and the extra checks of a reported model from
    `reportedModelChecks()`.
11. Write the tests first (see "Tests"). The model tables in `test/helpers/config.ts` need a value for the id.

## Imports

Write the `.js` extension in each relative import, for example `import { run } from "./cli.js"`. TypeScript with
NodeNext modules needs this, even though the file on disk ends in `.ts`.

## zod

These facts hold for zod 4.6.5. `test/zod-facts.test.ts` guards these facts.

- A default `.superRefine()` still runs after an issue that does not stop the parse, for example an unknown key, a
  failed pattern or a failed `.min()`.
- zod skips a default `.superRefine()` after a missing field, a wrong type or a bad enum value.
- A `z.preprocess` that adds an issue skips its inner schema and a default `.superRefine()` of the parent object. The
  other fields of the object still get their checks.
- With `{ when: () => true }`, a `.superRefine()` runs in every case. It gets the input with each unknown key removed.
  It must still check the shape of each field that it reads.
- A `.default()` value skips the schema, so a transform does not change it. A `.prefault()` value goes through the
  schema. As a result, a default that must be expanded like `dataRoot` uses `.prefault()`.
- In a `z.object()`, the key of a `z.unknown()` field is required. A missing field fails with the message
  `Invalid input: expected nonoptional, received undefined`. As a result, a field that can be missing uses
  `z.unknown().optional()`.

As a result, when a check must report all problems in one run, as [rules.md](../shared/rules.md#code) says, give it
`{ when: () => true }`. When a check must stop after a schema failure, run it as plain code after a successful
`safeParse`, not as a refinement.

## Tests

- Tests use Vitest. Each test file matches `test/**/*.test.ts`. Its name mirrors the file in `src/` that it tests,
  except for a test that reads a doc, a test that scans the whole source tree, a test of the shared helpers, or a test
  that guards a fact about an outside tool.
- Without a worker limit, Vitest uses about `os.availableParallelism() - 1` workers. Each worker runs in a child
  process. Many test files also start child processes, such as git, the tasker CLI through `spawnTasker`, and fake
  tools. Simultaneous check runs fill CPU cores and increase memory use. They slow each run. As a result, a test with a
  short timeout can fail at random, and that failure can look like a code failure. `TASKER_TEST_WORKERS` defaults to
  `25%`, so about four simultaneous runs can share the cores. Vitest rounds a percent of `os.availableParallelism()` to
  a whole number of workers and uses at least one worker. A lone run takes longer on an idle machine. Set
  `TASKER_TEST_WORKERS=100%` for an idle machine. You can set the variable to a positive whole-number count, such as
  `4`, or a positive whole-number percent, such as `50%`. An unset or empty value selects the `25%` default. Other
  values cause a configuration error that names the variable and value. The variable `VITEST_MAX_WORKERS` of Vitest wins
  over `TASKER_TEST_WORKERS`. Vitest reads that variable with `Number.parseInt`, so `VITEST_MAX_WORKERS=25%` means 25
  workers.
- Unit tests call `run()` with a capturing `Io` and with fixture commands. The test reads stdout and stderr from the
  `Io` and the exit code from the result of `run()`. The capturing `Io` and the fixture commands come from
  `test/helpers/`. [rules.md](../shared/rules.md#tests) gives the rules for the shared helpers.
- End-to-end tests spawn `src/main.ts` through `tsx`. Write few of them, because they are slow.
- Write the test first. Run it and watch it fail (red). Then write the code that makes it pass (green).
- In Vitest, an `onTestFinished` callback runs after the `afterEach` hooks.
- Node 26 runs a `.ts` file of the repo directly. So a copy of a file of the repo, with its `.js` imports changed to
  `.ts`, tests a fact of the code with no `node_modules`.
- A boundary test cannot find a module name that the code builds at run time. It also cannot find a git name, a `gh`
  command name or an `acli` command name that the code builds at run time, for example from the value of
  `TASKER_ACLI_BIN`.
- A test that must send a signal inside `spawn()` replaces `spawn` of `node:child_process` in a fixture module. Then the
  fixture calls `syncBuiltinESMExports()` from `node:module`. `test/fixtures/signal-in-spawn.ts` is the example. Under
  `tsx`, a static import of `spawn` under `src/` also gets the replacement.
- The fixture of a command test whose command makes a commit sets the git identity of the clone through
  `vcs.config.authorName` and `authorEmail` of the repo configuration. Git needs an author identity for a commit, and
  the command runs git with the environment of the test. The GitHub runner has no global git identity.
  `useWorkReviewTask` in `test/helpers/task-fixtures.ts` sets this identity.
