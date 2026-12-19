---
name: first-refine
description: Load this document when you refine a task plan or resolve plan feedback.
---

# First refine

This page lists the hints for the first refine of a ticket, sorted by the kind of ticket.
[orchestrator.md](../../orchestrator.md) defines the term "ticket". [GLOSSARY.md](../shared/GLOSSARY.md) defines the
term "task subagent". [Review findings](review-findings.md#review-findings) defines a loop. The first refine is the
first `tasker task refine` of step 4 of [Run one ticket](run-one-ticket.md#run-one-ticket).

A hint states what to ask the plan for, and why. When the plan gets the hints in the first refine, the review does not
have to find them one loop at a time.

The task subagent gives each hint that fits its ticket in the first refine. The task subagent also gives each hint that
fits a later refine in the feedback of that refine, for example in a fix of a review loop. The reason: a later refine
can break such a hint.

An issue gives exact hint words only when they are the requirement. The ticket plan chooses the target and words of a
doc change, as [the body of an issue](../issue-text.md#rule-2-give-requirements-not-implementation-details) says.

Before the task subagent gives a hint, it compares the hint with the Out of scope section of the issue. If the Out of
scope section excludes what the hint asks for, the task subagent does not give the hint, also when the hint fits its
ticket. The bullet "A hint of the orchestrator can resolve a conflict" of
["The prompt of a task subagent"](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) gives the same
compare for the orchestrator.

## All tickets

- Name the shared test helpers of `test/helpers/` that the tests must use, and ask the plan to make each test call them.
  Name the error helper of `test/helpers/errors.ts` that fits the code under test. For the `issues` list of a
  `ConfigError` that a sync function throws, name `configIssuesOf()`. For another error of a sync function, name
  `thrownBy()`. For the error that a promise rejects with (for example the promise that an async function returns), name
  `failureOf()`. The reason: `failureOf()` takes a promise, not a function. A local helper in a test file can call a
  shared helper, for example to fix the arguments of one `describe` block. It must not repeat the steps of the shared
  helper, for example a call of the same store function with its own default values. The review counts such a local
  helper as a copy (#127). A key of a change object that names the case of the test is not a repeated default, for
  example `failingCommand: null` for a failed run. Before a ticket adds a second test file of the same kind, move the
  shared setup into `test/helpers/` ([rules.md](../shared/rules.md#tests)).
- If a plan stores a value that code reads back, the task subagent compares the plan with
  [the rule of the `events` table](../code/data-root.md#events-table). The value lives in a column of a table. If the
  plan keeps the value in another place, for example a file, the first refine asks for a column.
- Ask the plan for the side effects of each fix before `tasker task approve`. A fix can cause a new finding about its
  own side effect.
- If a ticket adds a small exported helper, ask the plan for each place that does the same job
  ([rules.md](../shared/rules.md#tests)).
- An issue can ask for the same behavior as existing code, for example with the words "as `<file>` does". Ask the plan
  to call one shared helper for that behavior, not to copy the code ([the one-home rule](../shared/rules.md#code)). If
  no exported helper exists yet, the plan moves the code into one, and the existing code calls it.
- If a review or the diff read finds a duplication, ask the plan to search all of `src/` and `test/` for the same
  pattern, not only the files of the diff, and to fix every copy in the same refine. A copy can already be on the base
  branch, in a file that the ticket does not touch (#94). [Review findings](review-findings.md#review-findings) gives
  the duplication rule.
- If a review finding says that code crosses a module boundary, ask the plan to find each import across that boundary. A
  module boundary is the line between two folders of `src/`, for example `src/review/` and `src/plan/`. Such a finding
  can be an altitude finding, which names code at the wrong level, for example a general helper inside one command or
  one feature folder. Ask the plan to list each import from the other folder in the changed files, and to say for each
  one if it moves or stays, with the reason. Ask it to fix all of them in the same refine. Otherwise a later loop can
  find the next import.
- If a function becomes the one home of a rule, the old callers use only its result
  ([the one-home rule](../shared/rules.md#code)).
- A rule can have a check in a caller, and that check must stay. Then ask the plan to put the rule in the caller only
  ([the one-home rule](../shared/rules.md#code)). Ask the plan to add no check in the called function that no caller
  reaches, because that check is a second home. For a general helper, the bullet of [rules.md](../shared/rules.md#code)
  that starts "A general helper keeps its promise" wins.
- A ticket that adds a required option to a shared function breaks the callers that an earlier ticket landed. After the
  rebase, run `npm run check` and update those callers ([rules.md](../shared/rules.md#commits)).
- A ticket can add lines to the output of a command. Then ask the plan to name each test that reads that output with
  `toEqual`, `toBe` or `endsWith`. Another ticket that lands first can add more such tests, also to a file that the plan
  named. After each `tasker task update-branch`, the task subagent searches `test/` again for such tests and names each
  new test in the next refine.
- In the first refine, compare each todo that makes a commit with [the Check rule](../shared/rules.md#check). Each such
  todo runs each command of the Check rule, in the order of the Check rule, with a pass condition for each command. For
  each todo of a red `test:` commit, [Commits](../shared/rules.md#commits) gives the pass condition of `npm run check`.
  If a todo leaves out a command, or has another order or pass condition, ask the plan to fix it. If a sentence of the
  plan leaves the order of the commands open, ask the plan to remove it.

- In a docs ticket, ask the plan to run `npm run format:check`, not `npx prettier`
  ([the Check rule](../shared/rules.md#check)). A plan that runs `npm run format` and then `npm run format:check` is
  fine.
- In a ticket that changes code, ask the plan to run a test file with `npm test -- <file>`, not with `npx vitest run`
  ([the Check rule](../shared/rules.md#check)).
- If a refine asks the plan to fix commits in place (a fixup commit and an autosquash rebase), give the base commit in
  the feedback. For a plain base, get it with `git merge-base HEAD origin/<base branch>` in a worktree of the task
  branch, as [the commit check](verify-failures.md#the-commit-check) does.
  [The broken-commit steps](verify-failures.md#the-broken-commit-steps) already rebase onto it for a verify failure. Ask
  the plan to rebase onto that commit, not onto `origin/<base branch>`, and to make sure after each rebase that the
  merge base did not change. `origin/<base branch>` can move in the local clone after `tasker task start`, and a rebase
  onto it also moves the task branch onto the new base (#94). For a stacked task, give
  [the start base of the last read](review-findings.md#review-findings) in place of
  `git merge-base HEAD origin/<base branch>`. After `tasker task update-branch`, the plan uses the new base commit that
  the refine of step 4 of [Run one ticket](run-one-ticket.md#run-one-ticket) gives, as
  [the broken-commit steps](verify-failures.md#the-broken-commit-steps) say. The plan does not ask the execute session
  for `git merge-base` against a local branch in the worktree of tasker. The reason: such a local branch can point to an
  old commit. If `origin` holds the task branch from step 9 of
  [docs/dev/task-subagent/rebase-conflicts.md](rebase-conflicts.md), the task subagent does the pushed-branch rule of
  [the broken-commit steps](verify-failures.md#the-broken-commit-steps) after step 11 of that page. It does this before
  each later `tasker task update-branch`. The parent of a
  [stacked task](../orchestrator/pick-the-tickets.md#the-stacked-ticket-rule) can land with changed commits before the
  task has a commit of its own. Then the push of step 9 of
  [docs/dev/task-subagent/rebase-conflicts.md](rebase-conflicts.md#procedure) puts a commit of `origin/<base branch>` on
  `origin`. In that case, each run of the pushed-branch rule deletes nothing, because the ancestor check of step 4 of
  the rule passes.
- In a docs ticket where several commits change the same line, ask the plan for a fallback that makes one `docs:`
  commit. A fixup autosquash of such commits conflicts. If the task has one `docs:` commit, the feedback of a fix after
  a review can ask for `git commit --amend --no-edit`, with the base commit named. Do not ask for an amend when the task
  is the parent of a [stacked task](../orchestrator/pick-the-tickets.md#the-stacked-ticket-rule). The amend rewrites the
  base of the stacked task. Ask for a new commit on top instead.
- If the feedback of a refine names the base commit of the task at `tasker task start`, read it with `git fetch tasker`
  and then `git rev-parse --verify tasker/<task branch>` right after `tasker task start`. Do not read it from the local
  `main`, because `main` can move after the start.
- A `git fetch` over ssh in the local clone can hang for many minutes. A `timeout` around a `git fetch` keeps it short.
  The ban on `timeout` of [the command rules](../shared/tasker-commands.md#the-command-rules) covers only a `tasker`
  command. The next fetch can pass at once.
- `git merge-tree` of the tip of the task onto the base names more conflicting files than the rebase of the commits of
  the task alone. It is a rough read, not the list of the real conflicts.
- If a change removes a state that the tests depend on, ask the plan to search the tests for it and to name each hit.
- An explicit option from the caller is better than a detection inside a general helper. A detection causes findings
  about dropped errors and about cost.
- A ticket can have a schema transform that lowers a value and an exported parser that folds the same value again. For
  such a ticket, name the bullet "A general helper keeps its promise for each input that its type accepts" of
  [rules.md](../shared/rules.md#code) in the first refine. The parser keeps its fold, because its type accepts a value
  that the schema did not lower.
- If a review finding depends on the timing of the event loop, ask for a failing test first. If execute cannot make a
  test fail, dismiss the finding with the evidence from the local machine. The evidence is a loop of about 200 runs of
  that test. Such a loop finds a test that fails only sometimes. Before the dismiss, the task subagent runs the loop in
  the task worktree, as [the measure rule](run-one-ticket.md#the-measure-rule) does, after the npm ci bullet of
  [Limits](../shared/limits.md#limits). If the plan depends on the timing of the event loop, the task subagent runs
  [the fact test](plan-review.md#the-fact-test) two times. The task subagent gives both results in the first refine. One
  run starts the code in top-level code. The other run starts it inside a callback of the poll phase (the phase of the
  event loop that runs the callbacks of input and output), for example after an `await` of a file read. A real run of
  tasker starts its code in such a callback. In top-level code, one `setImmediate` turn can be enough. Inside such a
  callback, one turn can lose a SIGTERM that the process sends to itself. Two turns can keep it.
- If tests wait in a loop, ask for one shared wait helper.
- For a test on fake timers, ask for `vi.runAllTimersAsync()` and not a helper that moves the clock a fixed amount. Such
  a helper can draw a finding about a false comment.
- If two test files need one expected value, ask the plan to put the value in `test/helpers/`
  ([the one-home rule](../shared/rules.md#code)). Ask the plan to make each test file import it, also the existing test
  file. Examples are the literal text of a default fixture, the arguments of a call and an error message.
- If a ticket adds a store table that more than one test reads, ask the plan for a shared read helper in
  `test/helpers/store.ts`, as `eventsOf` and `quotaEventsOf` do.
- For a test of a folder that cannot be written, use a path under a plain file. A write to such a path fails with
  `ENOTDIR` for each user, also root. A folder with `chmod 0555` stops a write only for a user that cannot write
  everywhere.
- If a new sentence makes an exception to an earlier clause, the exact text says which one wins. For example, the
  dead-code rule of [rules.md](../shared/rules.md#code) keeps a function for a later ticket "also as an unused export"
  (#124). A fallback sentence covers a case where a lookup finds no value, for example no tab id. If an exception covers
  another case that also has no such value, the fallback comes before the exception. In the other order, the fallback
  also covers the case of the exception.
- An issue can give a rule and a fallback in two sentences, for example "the rows do not overlap", and then "if two rows
  overlap, name the row that wins". Ask the plan to mark the fallback with a word such as "still". Then the review reads
  one rule with a fallback, not two rules that do not agree.
- If the issue gives the words of a scope exception, ask the plan whether the exception covers a bullet or a sentence.
  The reason: words such as "except where a bullet names the planning session" can take the whole
  [draft-first rule](../shared/issues.md#before-a-post) away from the other sessions.
- Ask the plan to add no reason that the issue does not give. Such a reason can draw a contradiction finding. Also ask
  the plan to add no reference that the issue does not name. This hint settles a plan question about the scope of a new
  rule. When the first refine gives this hint, it also names each link that [the one-home rule](../shared/rules.md#code)
  asks for. It also names each link to the home of a term that the issue uses, for example
  [the fact test](plan-review.md#the-fact-test). Such a link is not a reference that the hint bans. Without these names,
  the plan can drop a link that the one-home rule needs.
- If an issue says that a page or a bullet stays, ask the plan to change no line of it. For a needed doc change, this
  hint gives way to [the needed-doc-change rule](plan-review.md#the-issue-check).
- Before `tasker task approve`, the task subagent reads the todos and the risks of the plan, and it looks for each claim
  about the source of a text. Examples of such a claim are "the user dictated this text" and "the user decided that X".
  The task subagent tests each such claim against the issue and the feedback of each refine. If neither gives that
  source, the task subagent asks the plan in a refine to remove the claim. If neither the issue nor an answer of the
  orchestrator gives the source of a text, a feedback text names no source. It says "the task subagent". The reason: the
  plan can copy a source from a feedback text. A plan can also give a false source, for example to keep a sentence over
  the word limit.

  A first refine can give a fact that the task subagent measured, or a decision of the task subagent. Then the first
  refine asks the plan to name no source for that fact or decision, or to say "the task subagent". It also says: "Do not
  name the user as the source of this fact or decision." The reason: a plan can name the user as the source, also when
  the feedback names no source.

- If an issue gives a reason in an example, ask the plan to compare that reason with the docs.
  [The body of an issue](../issue-subagents.md#the-body-of-an-issue) asks the planner to make the same compare before
  posting. If no doc supports the reason, ask the plan to drop it from the example.
- A condition of the issue that now holds is not a difference, for example "After #199 lands" when #199 is closed. Say
  this in the first refine.
- After [a change of scope](plan-review.md#the-stop-rule), compare the hints of the earlier refines with the new text
  before the next refine. The reason: an earlier hint can remove a sentence that the new text requires.
- If the plan copies issue text, ask the plan to rewrite each word that the simple-english skill bans
  ([rules.md](../shared/rules.md#docs)). Examples are "should" and "could". A review can miss such a word. Ask the plan
  to run step 4 of the self-check of the simple-english skill over its text, not only a search for "should", "could" and
  "might". Step 4 of the self-check replaces the words "config", "settings" and "options" with "configuration". As a
  result, a hit of step 4 counts only in the meaning of the configuration. The word "option" in the meaning of a choice
  is not such a hit. A change of "option" to "choice" fits when the section already uses "choice" for that meaning. The
  skill also bans the present perfect and the past perfect, for example "has ended" and "had ended". Of the perfect
  forms, the search of step 2 of the self-check finds only "has been" and "have been". As a result, ask the plan to read
  each "has", "have" and "had" of the copied text. If the issue uses a perfect form, ask the plan for one plain term in
  its place. Ask the plan to use that term in each place of the form. A term that a doc defines stays as it is, for
  example "A subagent has ended" of "Terms" in `docs/dev/orchestrator/quota.md`. Ask the plan to make sure that the
  plain term keeps the meaning of the issue.
- Ask the plan to start each item of a vertical list with an uppercase letter, as the simple-english skill says
  ([rules.md](../shared/rules.md#docs)).
- An issue can add or change a sentence of a doc. Such a sentence can be over its word limit in the simple-english
  skill. Before the first refine, count the words of such a sentence. Count them as
  [the hint that starts "If an issue gives exact doc text"](#all-tickets) says.

  For a sentence over its limit, ask the plan in the first refine to split it in two. The split adds no fact and changes
  only the words that the two sentences need. Give the two sentences as exact final text, as the hint that starts "If
  the issue gives the exact form of an entry" says. Name the split and its reason as
  [the issue check](plan-review.md#the-issue-check) says for a conflict. Also name them in the comment of step 11 of
  [Run one ticket](run-one-ticket.md#run-one-ticket).

  Such a sentence is a conflict of the issue check. If the split breaks no count of the issue, it does not change what
  the ticket must do. Then the fifth case of [the stop rule](plan-review.md#the-stop-rule) does not apply, and the task
  subagent asks the orchestrator no question. The hint that starts "Ask the plan to count the sentences again" covers
  the counts of the issue that a split can break. A split that breaks such a count changes what the ticket must do. Then
  the fifth case of the stop rule applies.

- Ask the plan to count the sentences again after each split of a sentence for the word limit of the simple-english
  skill. The plan compares the count with each requirement of the issue that sets a count, for example "in one
  sentence". An issue can ask for an example with a ticket story "in one sentence". Such a sentence can fit the word
  limit of the simple-english skill only in a short form. Ask the plan in the first refine for the word count of each
  such example sentence. A split of that sentence breaks the requirement. Each sentence of a numbered step of a
  procedure doc has the limit of Rule 5.1 of the simple-english skill ([rules.md](../shared/rules.md#docs)). Ask the
  plan to count the words of each new step sentence.
- In a doc step, ask the plan to write a function name without its arguments, for example `doctorChecks()`, not
  `doctorChecks(repos)`. [rules.md](../shared/rules.md#docs) counts the arguments of a function as a repeat of the code.
- A check of the docs in the plan must not write a file to the folder of the task subagent. The folder bullet of
  [Limits](../shared/limits.md#limits) names that folder. Process substitution, for example `diff <(cmd1) <(cmd2)`,
  needs no file.
- If the ticket derives a name from a key, for example a session name from an issue key, say that a collision of derived
  names is not an issue ([Core features first](../shared/working-with-the-user.md#core-features-first)). Otherwise the
  plan raises the question (#115).
- If a plan step or a doc step points to a report, link to the item of the report, not to the step as a whole. A link to
  a whole step can draw a finding.
- A hint or a sentence that names a step also names the page of the step, for example "step 8 of
  [Run one ticket](run-one-ticket.md#run-one-ticket)".
- If a plan searches for the callers of a function, ask it to search each form of a use, not only `name(`. Examples are
  an import, a pass as a value, for example `map(name)`, and a call through another name. A search for `name(` can miss
  such callers.
- In `grep -E`, write `|` for an alternative, not `\|`. In an extended regular expression, `\|` matches a literal bar.
- If the work of [the add-work rule](run-one-ticket.md#the-add-work-rule) adds tests and code, ask the plan for a
  `test:` commit and then a `feat:` or `fix:` commit, as [Tests](../shared/rules.md#tests) and
  [Commits](../shared/rules.md#commits) of rules.md say.
- A change of only help text and comments adds no behavior. Its prefix is `refactor:`, as
  [Commits](../shared/rules.md#commits) of rules.md says.
- If the plan depends on a fact about a program on the local machine, for example the behavior of `claude` under a
  permission mode, measure the fact and give it in the first refine with the command and its result
  ([the fact test](plan-review.md#the-fact-test)). Ask the plan to add no test Otherwise the plan session can try to get
  the fact itself, outside the worktree. that the issue or [Tests](../shared/rules.md#tests) of rules.md does not ask
  for. A fact test is the work of the task subagent. It runs in
  [the folder of the task subagent](../shared/limits.md#limits) or in the task worktree, before the refine, and never a
  todo of the plan.
- If a ticket adds a security check of a path for an outside tool, the real path can disagree with the tool. An example
  is a hook of `claude`. In each [diff read](run-one-ticket.md#the-diff-read), the task subagent also runs the real tool
  end to end with the built code of the task. The task subagent runs it in the task worktree, in the same way as
  [the measure rule](run-one-ticket.md#the-measure-rule). The reason: such a run can find gaps that the unit tests do
  not find. If the run finds a gap, the task subagent adds the work with
  [the add-work rule](run-one-ticket.md#the-add-work-rule). Also ask the plan for a check on the text of the path, not
  on the real path. The check on the text denies each symbolic link and each `.` or `..` part. The reason: such a check
  needs no real path, so the text of the path and the path that the kernel writes cannot disagree. The first hook of
  #430 used a check on the real path. That check can have a gap with a symbolic link to a path that does not exist. The
  text `..` and the kernel read of a symbolic link can also disagree. On #430 (2026-10-25), the user changed the rule
  from a check on the real path to a check on the text.

- A ticket can build or change code that reads an input. Its issue can give the shapes of that input. An example of a
  shape is the form of the lines of a file in a section "Facts" of the issue. Then ask the plan to build the test data
  of each test from those shapes. An example of test data is a file that the test writes. In each todo of the tests, ask
  the plan to name the shape that the test data copies.

  If the code is a script, for example a script of `scripts/`, the task subagent also runs it end to end. The run comes
  after the first `tasker task verify` that passes, and before the first `tasker task review`. The task subagent runs
  the script file of the task worktree. Before the run, it applies
  [the update rule](../shared/limits.md#the-update-rule). If a step of the update rule fails, the task subagent
  [stops](../shared/limits.md#the-answer-wait-rule).

  The task subagent makes up input in those shapes. The hint that starts "For
  [a fact test](plan-review.md#the-fact-test) in a scratch repo" gives the folder of that input. The run starts in that
  folder, and it writes only in that folder. If the script reads files under `$HOME`, the task subagent sets `HOME` to a
  new folder inside that folder. A run that needs a change of
  [the state of the user](plan-review.md#the-state-of-the-user) follows the rules of that subsection.

  If the run finds a gap, the task subagent adds the work with [the add-work rule](run-one-ticket.md#the-add-work-rule).
  Otherwise it runs `tasker task review`, as step 5 of [Run one ticket](run-one-ticket.md#run-one-ticket) says. The
  reason: if the tests and the code share one wrong form of the input, `tasker task verify` still passes. No one
  measured whether this hint prevents such a gap.

- If a ticket depends on the loaded copy of a skill that the task subagent must not run, the task subagent measures
  which copy loads. An example is `/session-review`, which [Limits](../shared/limits.md#limits) bans for a task
  subagent. The task subagent uses a scratch run of `claude -p` in a scratch repo that starts no skill. The hint that
  starts "For [a fact test](plan-review.md#the-fact-test) in a scratch repo" gives the folder. The prompt asks the
  session to list the descriptions of its skills and to run no skill. The run uses
  `--model haiku --max-turns 1 --disallowedTools Bash Write Edit`. A control skill that only the scratch repo holds
  shows that the run reads the skills of the scratch repo. Claude Code can load a copy in `$HOME/.claude/skills/` in
  place of the copy in the scratch repo.
- If a ticket depends on a `SessionEnd` hook, the task subagent measures the hook with `claude -p` in a scratch repo.
  The hint that starts "For [a fact test](plan-review.md#the-fact-test) in a scratch repo" gives the folder. A project
  hook for `SessionEnd` in the scratch repo logs its input. The task subagent first runs
  `claude -p "<prompt>" --model haiku --max-turns 1`. Then `claude -p --continue "/clear" --model haiku --max-turns 1`
  runs the hook `SessionEnd` with `"reason":"clear"`. The transcript file still exists when the hook runs.
- If [a fact test](plan-review.md#the-fact-test) takes more than 30 minutes, the task subagent starts it in the first
  tool call of the work. Otherwise the result can come after the landing. The task subagent gives its result in the
  comment of step 11 of [Run one ticket](run-one-ticket.md#run-one-ticket).
- For [a fact test](plan-review.md#the-fact-test) in a scratch repo, make a new folder inside
  [the folder of the task subagent](../shared/limits.md#limits) with `mkdir`. Start each command in that folder as
  [the fact test](plan-review.md#the-fact-test) says. Do not clear a folder with `rm -rf`. A Bash call with `rm -rf` can
  draw a permission prompt.
- If [a fact test](plan-review.md#the-fact-test) starts `claude` from a Bash call of the task subagent, the test run
  gets no `HERDR_*` name in its environment. A test session that `herdr agent start` starts is not covered. For example,
  the test starts `claude -p` with `env -i` and only the names of `ALLOWED_ENV_NAMES` in
  `src/config/allowed-env-names.ts`, the filter of
  [The environment of a phase](../code/phases.md#the-environment-of-a-phase). The reason is that the hook
  `herdr-agent-state.sh` of the user configuration of Claude Code runs at each `SessionStart`. The hook can report the
  session onto the pane that the `HERDR_*` names give. With this filter, no `HERDR_*` name passes, and the hook does
  nothing.
- If [a fact test](plan-review.md#the-fact-test) needs a command that runs for a set time, the task subagent uses
  `timeout <seconds> tail -f /dev/null`. An example is a stand-in for a slow command. The task subagent cannot run a
  foreground `sleep`, as step 5 of [the CI wait](ci-wait.md#the-ci-wait) says.
- If a script for [a fact test](plan-review.md#the-fact-test) in
  [the folder of the task subagent](../shared/limits.md#limits), outside the repo, uses top-level `await`, give the
  script the extension `.mts`. No `package.json` in that folder sets `"type": "module"`. As a result, `tsx` builds a
  `.ts` file there as CommonJS and refuses top-level `await`.
- For [a fact test](plan-review.md#the-fact-test) about `grep`, call `/usr/bin/grep`. In the Bash tool of a task
  subagent, `grep` is a shell function that runs `ugrep`, not GNU grep.
- To read a value in a scratch test, for example the real error of a git command, write the value to a file in
  [the folder of the task subagent](../shared/limits.md#limits), for example with `appendFileSync`. The output of
  `console.log` in a scratch test can be absent from the output of `npm test`.
- [A fact test](plan-review.md#the-fact-test) tests the exact assertion of the plan, not only the text of the doc. For
  example, zod removes the unknown keys before the schema runs `refine()`, so `toEqual([input])` can fail.
- To run [a fact test](plan-review.md#the-fact-test) of a Vitest assertion in a scratch folder, run
  `npm test -- --root <folder> --dir <folder>` from the task worktree. The hint that starts "For
  [a fact test](plan-review.md#the-fact-test) in a scratch repo" gives the folder. The worktree needs no new file.
  Import `expect` from `vitest`, not from `@vitest/expect`. Vitest can bundle `@vitest/expect` into its own files. Then
  `node_modules` holds no `@vitest/expect` package, and a direct import from `node` fails.
- To measure a `gh` write with no call to GitHub, run `gh` against a fake local HTTPS server. Set `SSL_CERT_FILE` and
  `GH_ENTERPRISE_TOKEN`. Name the host of the server in the repo of the command, for example
  `gh issue edit 7 -R localhost:8444/owner/repo`. Give `GH_CONFIG_DIR` and `XDG_CACHE_HOME` folders of their own,
  because `gh` caches GraphQL answers. The task subagents of #63 and #236 used this.
- `gh api -i <path>` prints the header `X-Accepted-OAuth-Scopes` from a GET alone. The header gives the scope that the
  call needs. The output holds no token. The task subagent of #317 used this.
- In a feedback text, name a file [outside the worktree](plan-review.md#the-repo-files-rule) only as "a file outside the
  worktree". The reason: the plan can copy a name from the feedback. The hint also covers a
  [web page](plan-review.md#the-repo-files-rule). A feedback text names such a page only as "a web page", with no URL.
  [The repo-files rule](plan-review.md#the-repo-files-rule) also bans a command that reads something outside the
  worktree, for example `gh issue view`. If the issue names another issue as its example, ask the plan session in the
  first refine to read no other issue. The first refine comes after plan v1, so the ask covers plan v2 and the later
  plans. If a refine bans such a command, also ask the plan to name the command nowhere. The plan names it in no note of
  an earlier plan and in no ban for the execute session. The reason: a later plan can still name a banned command.
- If the issue gives the exact form of an entry, for example an index entry of `AGENTS.md`, say "no other words after
  the colon" in the first refine. Otherwise the plan adds a lead-in, as other entries have. The hint covers two more
  cases. In the first case, the issue gives the exact words of a change. The hint covers each such change. In the second
  case, plan v1 gives a choice of words. It labels a text as suggested, offers two or more texts for one change, or lets
  execute add a reason, a case or a sentence. In both cases, the first refine gives the exact final text of each change.
  It asks the plan for no second form of the words of a change. The exact final text adds no fact or case that the issue
  does not give. It still keeps each link and each form that another hint of this page asks for. For a reason clause
  that no requirement asks for, the hint that starts "Ask the plan to add no reason that the issue does not give"
  applies. Before a refine gives an exact final text, the task subagent counts the sentences of each of its paragraphs.
  A descriptive paragraph has at most six sentences, by Rule 6.6 of the simple-english skill. If a descriptive paragraph
  has more than six sentences, the exact final text keeps it at six sentences or fewer. Examples are a split of the
  paragraph and a join of two sentences.
- Before the task subagent dismisses a finding about the text of a message, it makes sure that the text is true for that
  case. A false message is a bug, not an edge case that [Review findings](review-findings.md#review-findings) lets the
  task subagent dismiss. An example is an error that names a log file that does not exist, for a command that the
  deadline keeps from its start.
- If a shared rule names several options, ask the plan to make sure that the rule is true for each one.
- Before the task subagent acts on a finding about a missing check, it looks for the check in the shared steps that the
  code calls. For example, the shared refine step checks the base revision before any write.
- A finding about a test gap that names two values needs a scratch check of each value.
- A refine can ask for a check that throws for a value that the code always has. Such a check cannot fail, and the
  dead-code rule of [rules.md](../shared/rules.md#code) bans it. Point the plan to the existing form, for example
  `feedback!` in `runResumed()`.
- A ticket can change code to use a new export in place of an old one. If it does, ask the plan to name each old export
  that loses its last use in `src/`. Ask the plan to remove each one in the same change, because the dead-code rule of
  [rules.md](../shared/rules.md#code) bans an unused export. An example of a new export is a new list or a new schema.
  No step of `npm run check` finds an unused export, so the check does not stop it.
- If a docs todo asks for reasons, give the plan the reasons that the issue lists. Then the session writes the reason,
  not only the rule.

  In the first refine, give each reason text of the Docs section of the issue as exact final text. The hint that starts
  "If the issue gives the exact form of an entry" gives the rules of that text. If such a reason text holds a word that
  the simple-english skill bans, the hints that start "If the plan copies issue text" and "If the issue gives a reason
  with a condition" still apply.

  A copied reason can lose its quotes and join the next sentence, also when the first refine asks for a word-for-word
  copy. Look for this in [the diff read](run-one-ticket.md#the-diff-read). A plan can also change a reason into a
  sentence with a banned modal, for example "would".

- If the issue gives a table that a doc gets, ask the plan to copy the table word for word. If a cell holds a word that
  the simple-english skill bans, the hint that starts "If the plan copies issue text" still applies.
  [The diff read](run-one-ticket.md#the-diff-read) compares that table with the issue cell by cell. The reason: the
  execute session can change cells, also when the plan asks for a word-for-word copy.
- If the issue changes a table row, ask the plan to compare each cell of that row with the issue. Also ask the plan to
  change the old row in place, not to add a new row beside it. Then ask the plan to count the rows of the table before
  and after the edit. The two counts differ only by the rows that the issue adds or removes. The reason: an edit can put
  new text in the wrong column, and a cell can lose words.
- An issue can ask that a doc section holds its numbered requirements. Ask the plan to write the text of each
  requirement paragraph into its todo, from the words of the issue. Also ask the plan to compare that text with the
  issue, requirement by requirement. The compare is a judgment of the plan session, open on purpose. If the section has
  no requirement numbers, ask the plan to link each reference such as "requirement 4.8" to its rule. This also holds in
  a table cell, and it wins over the word-for-word copy of the hint that starts "If the issue gives a table that a doc
  gets".

  The hint also covers an issue that gives its rules as requirements and gives no doc text for them. Ask the plan to
  write the exact text of each item of a requirement into its todo. That text has the form of the item in the doc, for
  example a bullet. The reason: an execute run can leave out small rules of the issue, and a review can miss this. The
  new text of the doc holds no number of a part of the issue that the doc does not hold. This ban also covers the text
  of a link. Examples of such a number are "requirement 5", "Item 2" and "items 3 to 5".

- A ticket can give doc text word for word in its Docs section. Then ask the plan for a search step in each todo that
  adds or changes such text. The step runs in the execute run, after the edits and before `npm run format`. In the task
  worktree, the step searches the doc of each Docs item of the todo. It searches for each piece of the new text of that
  Docs item. The search follows [the doc-search rule](../shared/rules.md#docs). The reason: an execute run can leave out
  a part of such text, and `tasker verify` and a review can both pass.

  A piece is a paragraph, a heading, a list item, a table or a fenced block of the new text. In a list item with two or
  more paragraphs, each paragraph is a piece. A nested list item and a fenced block inside a list item are also pieces.
  The lines inside a fenced block belong to that one piece. New text inside one existing paragraph is one piece.

  For each piece, the step searches for a key word or a short part that only this piece holds. The plan picks a word or
  part that the doc lacks before the todo. Ask the plan to search the other new pieces of that doc for the key word.
  Also ask the plan to list each piece of a Docs item with its key word in the todo. The reason: an execute run can add
  some pieces of a Docs item and leave out other pieces. A hit for a key word of one piece does not show that another
  piece is there.

  An example for one word is `git grep -n -F --untracked '<word>' -- <file>`, and its flag `--untracked` also searches a
  new doc that git does not track yet. The pass condition of each search is exit code 0. Exit code 1 is an answer: no
  hit, so the execute session reads the doc at the place of the Docs item. If the piece is there, the step passes for
  that piece. Otherwise the execute session adds the piece and runs the search again. If the second search also exits
  with 1, or a search exits with another code, the turn reports `blocked` with the exit code.

  An execute run can also put new text at a wrong place. A search for a key word finds the text also at a wrong place.
  Also ask the plan to copy the place of each Docs item word for word into the todo. The todo also holds the exact new
  text, with its quotation marks. The plan reads the doc and names in the todo the text right before and right after the
  new text. A new bullet "right after the bullet X" goes after the last paragraph of X, so no indented line of X follows
  it. A text "at the end of the section" goes right before the next heading of the same or a higher level. In the last
  section of a file, it goes at the end of the file.

  When each piece at one place passes, the execute session reads the doc around the new text of that place. An example
  is `git grep -n -F --untracked -B <n> -A <n> '<word>' -- <file>`, with the key word of a piece at that place that gave
  a hit. Here `<n>` is the line count of the new text at that place plus two. The execute session compares the last
  non-blank line before the new text and the first non-blank line after it with the text in the todo. If the lines
  differ, the execute session moves the new text to the place in the todo and reads the doc again. If the lines still
  differ, or a read exits with a code other than 0, the turn reports `blocked` with the reason.

- The red `test:` commit ([rules.md](../shared/rules.md#commits)) of a new store method changes only test files and
  fails the type check. Say this in the first refine.
- In a ticket that adds a method to an interface, tell the plan that the red `test:` commit
  ([rules.md](../shared/rules.md#commits)) can need one `// eslint-disable-next-line @typescript-eslint/no-unsafe-call`
  comment. The comment goes on the line that calls the new method. Without the comment, `npm run lint` fails, because
  the method does not exist yet. The `feat:` commit removes the comment.
- In a ticket that adds a new export, a red `test:` commit ([rules.md](../shared/rules.md#commits)) that calls the
  missing export fails `npm run lint` with `no-unsafe-call`. Ask the plan to test the export through the command that
  uses it. That test needs no `eslint-disable-next-line` comment. If no command uses the export yet, the red commit uses
  the comment of the hint that starts "In a ticket that adds a method to an interface".
- If a case cannot happen in a real run, ask the plan to test it through the function that builds the result or the
  message, not through a real run. An example is a command that the deadline keeps from its start. A real verify run
  cannot have such a case, because a command that runs at the deadline gets SIGTERM and is itself the failing command.
- In the diff read, also search for doc sentences that a new shared helper made false. The search follows
  [the doc-search rule](../shared/rules.md#docs).
- A ticket can add a new case, for example a new tracker, and leave some features out of that case. Ask the plan to
  search `docs/config.md`, `skills/` and `README.md` for the sentences on each such feature. The search follows
  [the doc-search rule](../shared/rules.md#docs). For each hit, the plan tests the sentence for the new case. Then the
  plan says whether the text changes or why it stays. The reason: a sentence can still describe only the old case, and a
  review then finds it.
- A ticket can add a reason for a command to demote a task or to refuse. Then ask the plan to search `src/`, `docs/`,
  `skills/` and `README.md` for each form of the old condition. The search of `src/` covers the code comments and the
  help text, and each other search follows [the doc-search rule](../shared/rules.md#docs). For each hit, the plan says
  whether the text changes or why it stays.
- A new doc sentence can give the next command or the place of a check in a command. For a next command, ask the plan to
  test the sentence against each outcome of the step before that command. For a check, ask the plan to read the order of
  the checks in the code. If `tasker task update-branch` demotes the task, "run the next command" is false, so ask the
  plan to write "read the state and the `next:` or `commands:` line". A check right after `taskInState()` is not "first"
  or "before every other check", so ask the plan to write "right after the check of the state".
- In [the diff read](run-one-ticket.md#the-diff-read), read each sentence that starts with "The reason:" together with
  the sentence before it. Make sure that the reason argues for that sentence, not against it.
- To find a copied test helper, search the exact form of a mapping step, for example `({ name, required, timeoutMs })`.
- Read the doc diff right after `tasker task execute`, before the first review. Then a fix of a copied rule, or of a
  reason that the issue does not give, goes into the refine of loop 1. The reason: a review can miss such a copy or
  reason.
- After `tasker task execute`, read the bytes of each test string outside ASCII, for example with `grep -P "\x{212A}"`.
  If a ticket has tests that need a character outside ASCII, ask the plan in its first refine to build the character
  with `String.fromCodePoint(<code point>)`, for example `String.fromCodePoint(0x212a)`. The reason: the execute session
  or the plan can turn an escape into the raw character. The call has no backslash.
- In [the diff read](run-one-ticket.md#the-diff-read), do not filter the diff with a pattern such as
  `grep -v '^[-+][-+]'`. A changed bullet line of a doc starts with `+-` or `--`, so the filter also drops it. Read the
  full diff.
- If [the diff read](run-one-ticket.md#the-diff-read) finds small work and the ticket must wait under a landing order,
  the task subagent adds the work before the wait. Then the review after `tasker update-branch` can have nothing new to
  find.
- For a [stacked task](../orchestrator/pick-the-tickets.md#the-stacked-ticket-rule) whose parent is in `landed` while
  plan v1 is under review, wait for the close of the issue of the parent. Then run `tasker task update-branch` before
  the first refine. `tasker task refine` refuses the task until the update, with the error of the moved-base guard
  ([the stacked-task guards](../code/workspaces.md#stacked-task)). A refine after the update is still needed, because
  the update marks the plan as stale
  ([the facts of the installed tasker](../shared/tasker-commands.md#the-facts-of-the-installed-tasker)). If the task
  subagent holds no start base, it runs no check, and the start of this bullet applies. Otherwise, when the parent is in
  `landed`, `finishing` or `finished`, the task subagent first runs `git fetch origin`. Then it runs
  `git merge-base --is-ancestor <start base> origin/<base branch>`. `<start base>` is
  [the start base of the last read](review-findings.md#review-findings). `<base branch>` is the branch that the parent
  landed on, as [step 7 of the rebase-conflict procedure](rebase-conflicts.md#procedure) defines it, for example `main`.
  The check does not use `tasker/<parent branch>`. If the exit code is 0, the old commits of the parent are on the base
  branch. Then the first two sentences of this bullet apply. If the exit code is 1, the parent rewrote its commits after
  the start of the task. Then the task subagent can go at once to steps 5 to 11 of
  [the rebase-conflict procedure](rebase-conflicts.md#procedure), with the `--onto` case of step 7. See
  [step 7](rebase-conflicts.md#procedure) for the reason of the `--onto` case. The task subagent enters that page with
  no conflict report. After step 11, the task subagent runs `tasker task show <issue>`. If the state is
  `awaiting_plan_review`, the task subagent continues with the first refine. If the state is `executed` and the task has
  no commit of its own, the task subagent does not do step 13 of that page. Instead, it
  [stops](../shared/limits.md#the-answer-wait-rule) and reports. Steps 15 to 21 of that page stay for the cleanup after
  `tasker task finish`. If the fetch fails, or the exit code is not 0 and not 1, the task subagent stops, as the next
  bullet says.
- The task subagent of a [stacked task](../orchestrator/pick-the-tickets.md#the-stacked-ticket-rule) runs
  `git merge-base --is-ancestor tasker/<parent branch> tasker/<task branch>` before each command that depends on the
  parent. These commands are `tasker task refine`, `tasker task approve` and `tasker task execute`, not only the first
  refine. Before the check, the task subagent runs `git fetch tasker`. The check uses the hash that
  [steps 3 and 4 of the base rule](run-one-ticket.md#the-base-rule) give in place of `tasker/<parent branch>`. Exit code
  1 means that the branch of the parent holds a commit that the task branch does not hold. Then an update moves the
  head. [The base rule](run-one-ticket.md#the-base-rule) says where the task subagent meets a landed parent at
  `tasker task verify` and at `tasker task refine`. The parent can land while the task is in `approved`. If the check
  then exits with 1, the task subagent runs `tasker task update-branch` from `approved`, because `tasker task execute`
  refuses a task whose parent landed ([the stacked-task guards](../code/workspaces.md#stacked-task)). An update that
  moves the head demotes the task to `awaiting_plan_review` and costs a refine. The bullet of
  [Land the work](../orchestrator/land-the-work.md#land-the-work) for a stacked task in `approved` gives the case where
  the head does not move. If the check exits with 1 in `awaiting_plan_review`, the task subagent runs
  `tasker task update-branch` before the refine, because the update marks the plan as stale
  ([the facts of the installed tasker](../shared/tasker-commands.md#the-facts-of-the-installed-tasker)). If the check
  exits with another code, for example 128 for a ref that does not exist, the task subagent
  [stops](../shared/limits.md#the-answer-wait-rule) and reports the error. The sentence that starts "If the check exits
  with 1 in `awaiting_plan_review`" has an exception. A parent can move again and again in its own review loops before
  it lands. Right after the check before `tasker task approve` exits with 1, the task subagent runs
  `tasker task show <full key of the parent>`. If the `state:` line is not `merging`, `landed`, `finishing`,
  `cleanup_failed` or `finished`, the exception applies. Then the task subagent lists each file that the parent changed
  since the merge base, with `git diff --name-only tasker/<task branch>...tasker/<parent branch>`. A rewrite of the
  parent adds more files to this list. The plan files are the files that the last `tasker task show-plan` changes, links
  to or quotes. If no listed file is a plan file, the task subagent follows
  [step 5 of "Run one ticket"](run-one-ticket.md#run-one-ticket) through `tasker task execute`, after the plan review of
  step 3. In this case, an exit 1 of the check before `tasker task execute` does not stop the execute. Then the task
  subagent runs `tasker task update-branch` from `executed`. After this update, the task can stay in `executed`. If a
  listed file is a plan file, the task subagent still runs `tasker task update-branch` before the refine, as that
  sentence says. If the update from `executed` reports a rebase conflict, the task subagent follows
  [the rebase-conflict procedure](rebase-conflicts.md#procedure). If another command of this exception fails, the task
  subagent [stops](../shared/limits.md#the-answer-wait-rule) and reports the error. The update from `executed` does not
  take the place of the update after the parent lands, which
  [Land the work](../orchestrator/land-the-work.md#land-the-work) gives. This order can save refines. This order has a
  cost: the parent can move again after the update. Then each later update of the task can cost a review loop, as
  [Review findings](review-findings.md#review-findings) says.
- A docs ticket with a stacked parent can need one spare review loop. After the parent lands,
  `tasker task update-branch` moves the task onto `main`. If the changed lines change in the move, for example in a
  rebase conflict, the review after the move counts as a loop when it has complete evidence. A review that fails because
  required evidence is incomplete adds zero loops, as [Review findings](review-findings.md#review-findings) says.
- The review of a [stacked task](../orchestrator/pick-the-tickets.md#the-stacked-ticket-rule) also reviews the lines of
  its parent. The task subagent compares each finding with the diff of the task branch against its start base.
  [The same-patch rule](review-findings.md#review-findings) defines the start base. A finding on a line of the parent is
  outside the issue, and the task subagent dismisses it with that reason.
- If a new search hit adds a file that the issue does not list under Docs, compare that file at once with the plans of
  the tasks in flight.
- Ask the plan to change no test file that the issue does not name, unless a requirement needs the change. Such a file
  can be a file that another task in progress also changes. Then the fourth case of
  [the stop rule](plan-review.md#the-stop-rule) can apply.
- If a plan rewrites a sentence, ask the plan to keep the scope of each example and to add no reference that the old
  sentence does not name.
- To add a new rule for a session, ask for "The session also follows X", not "X also covers Y". The second form can
  claim too much about X. On #242, the task subagent learned this.
- If a refine removes a bullet of a list, ask the plan to read the lead-in sentence of that list again. The removal can
  make that lead-in sentence false.
- A list can hold bullets that point to "the bullet before this one". Before a ticket inserts a bullet into such a list,
  ask the plan to read the current list and keep each pointer true. A bullet can also hold a pointer inside it, for
  example "both cases". If an extension must keep such a pointer true, ask the plan for the new text at the end of the
  bullet. Also ask the plan to give the reason: the end keeps the pointer true. Expect a review finding that asks to
  move the text next to the sentence that it changes. The reason of the dismissal says that the move breaks the pointer.
- A doc can give the lines of a message in order with "Then" bullets. Before a ticket adds a rule to such a list, the
  first refine asks the plan to keep each new rule out of the middle of that order, for example after the last line of
  the order, as #468 did.

- The target list is the list of a doc that gets the new bullets of a ticket. In the first refine, name the heading
  above the target list. Also name the first words of the first bullet and of the last bullet of the list before the
  change. Ask the plan to copy these names into the todo that adds the bullets. The reason: the first words of one
  bullet can match a bullet of another list. Then a search for the place can hit the wrong list.

- A first-words name is a text that names a part of a doc by its first words, for example "the paragraph that starts
  ..." or "the bullet that starts ...". A part is a paragraph, a bullet, a step, a hint or a sentence. The scope of a
  first-words name is the place where a reader looks for its target, for example the doc of the name. The scope can also
  be the doc and the section that the name gives, as in "the hint of "All tickets" that starts ...". A ticket can add a
  part to a doc, or change the first words of a part. Then ask the plan to search the docs for each first-words name
  that matches the new text.

  A first-words name matches the new text in this case: its scope holds the new text, and its quoted words start the new
  text. The search follows [the doc-search rule](../shared/rules.md#docs), because the quoted words can span two lines.
  Ask the plan to name each hit and to keep one target for each such first-words name. The reason: two parts in the
  scope of a first-words name can start with its quoted words. Then a reader can follow the name to the wrong part.

  The plan starts the new text with other words. The plan can also change the first-words name in place of the new
  words. Then that change follows [the scope form](#a-ticket-that-adds-a-doc-of-rules-or-hints) of the hint that starts
  "If a ticket adds or changes a search hint". The issue can give the exact words of the new text, and the scope form
  can forbid the change of the first-words name. Then the task subagent applies
  [the issue check](plan-review.md#the-issue-check).

- If a refine puts a new sentence in the middle of a paragraph, ask the plan to read the sentences around it again. On
  #238, the task subagent learned this. A new sentence in the middle of a short section can also change what an "it" in
  the next sentence points to. If a refine moves the sentences of a paragraph, ask the plan to read again each sentence
  that starts with a word that points back. Examples are "Otherwise" and "Without that". After the move, such a sentence
  can attach to the wrong condition. A new last sentence of a bullet can point back with words such as "such a" or
  "this". If the sentence before it names a similar item, the pointer can point to that item. Then ask the plan to name
  the item, not to point back. See the hint of [A ticket that moves or trims a doc](#a-ticket-that-moves-or-trims-a-doc)
  that starts "If a refine replaces repeated text with a pointer".

  If a ticket edits doc text, ask the plan to read the sentences before and after each edited range. Prettier wraps the
  docs, as [rules.md](../shared/rules.md#docs) says, so the first word of an edited sentence can end the line before the
  edited range. An edit can keep that word as a stray word, and an edit can also remove a sentence right before the
  edited range. A diff can show the line of a stray word as an unchanged line, so the read covers the file and the diff.

  A ticket can remove sentences and keep a sentence next to them. Then, in the first refine, name the exact old text and
  the exact new final text of each kept sentence. Ask the plan to copy both texts into the todo of that removal. The
  reason: a stray word of the paragraph before can be the lead words of a removed sentence, at the start of a kept
  sentence.

- If a refine removes a name from a list inside a sentence, ask the plan to fix the "and" of that sentence. Also ask it
  to search each doc for the same list. The search follows [the doc-search rule](../shared/rules.md#docs).
- If a ticket writes files across the whole repo, for example a format run or a rename in each file, ask the plan to
  leave out the folder `.claude/`. The execute session cannot write some files under `.claude/`, for example
  `.claude/settings.json`. A format run can leave such a file as it was, and then `tasker verify` can fail on it. The
  Write tool and the Edit tool of the execute session can write under `.claude/skills/`. Each other path under
  `.claude/` stays blocked for them, and the shell cannot write under `.claude/skills/` (see
  [the execute role](../code/assistants.md#the-execute-role)).
- If two test helpers share a one-line rule, for example a PATH prefix, ask the plan to put the rule in one shared
  helper up front ([rules.md](../shared/rules.md#tests)).
- Ask the plan to write no claim about a count in new text, for example "two functions fetch". Such a claim becomes
  false with each new case.
- If the issue gives a `gh issue list` or a `gh project item-list` command, ask the plan to add `--limit 1000`. By
  default, gh lists at most 30 issues (#200). [The project board](../shared/issues.md#the-project-board) gives the limit
  of `gh project item-list`, and [the priority rule](../orchestrator/pick-the-tickets.md#pick-the-tickets) holds such a
  command.
- If a page has two headings with the same name, the issue gives the exact anchor (#194).
- If an issue asks for a heading "next to a bullet", ask the plan to put the heading after the bullet list, not inside
  it.
- A page can have no `##` heading. For example, `docs/orchestrator.md` had no `##` heading before #490. An issue can ask
  for a section after the intro of such a page. Then ask the plan to put the section at the end of the page. Ask the
  plan to give the reason: a section right after the intro takes the next paragraphs under its heading. On #490, the
  task subagent gave this answer.
- If an issue says that link text "is the issue key", ask the plan which form of the key it uses. A short form of the
  key can differ from the full key. On #230, the task subagent found this.
- In step 7 of [the rebase-conflict procedure](rebase-conflicts.md#procedure), resolve only the conflict hunk.
  `git checkout --theirs <file>` takes the whole file. As a result, it can drop text that another ticket added. A script
  for the conflict chains its steps with `&&`, so that a failed step stops the script (#201). If two tickets each add an
  import line to the same file of `test/helpers/`, the conflict is in the import lines. The fix keeps both imports.
- Run `git merge-base --is-ancestor` in its own command, or read its exit code right after it. In a chain with `&&`,
  `grep -c` exits with 1 for a count of 0, and the chain stops there. The exit code that the task subagent reads then
  belongs to `grep`.
- If the issue puts a command out of scope, ask the plan not to edit the docs of that command. A review can read such an
  edit as a promise of a case that the ticket does not build.
- If the Out of scope section of an issue limits a new rule, ask the plan to state that limit in the doc text. A reader
  of the doc does not see the issue, so a review can find the rule too wide.

  An Out of scope item can also say that a narrower rule settles only a part of a case of the new rule. The item can
  name the part with no word "only", for example with "that part". Then ask the plan for doc text that names that part.
  That text makes the narrower rule no exception to the whole case, and the new rule still covers the rest of the case.
  If the doc text makes the narrower rule an exception to the whole case, a reader takes the whole case out of the new
  rule. The new rule then covers less than the issue asks for.

  A lead-in of the Out of scope section can say that each rule of its list keeps its own steps. For the rule of an item,
  the item still wins over the lead-in: the rule settles only the part that the item names.

  The new rule of #928 covers an unclear answer of the user, for example "1 post it" to a numbered list. An Out of scope
  item of #928 said that the bullet that starts "The list numbers from 1 in each reply" settles which list such an
  answer refers to. If the doc text does not name that part, a reader can take the whole answer "1 post it" out of the
  new rule.

- A link must support the exact sentence that holds it. Ask the plan to compare each link sentence with its target, for
  example "X says that Y". The target must say Y. The target of a link can cover only a part of the sentence. Then ask
  the plan for a link in the form "See [the target]". This form makes no claim about the target. The form "as [the
  target] says" claims that the target says the whole sentence.
- If a plan rewrites "the test X fails when ..." into "X enforces these rules", ask the plan for one sentence for each
  test, with only the rule that the test enforces.
- If the issue asks a lead-in to give some facts, make sure first that a linked section does not already give them.
- If a change makes an argument optional, ask the plan to list each doc sentence that depends on that argument, and to
  say for each one if it changes.
- If a ticket adds an option that takes numbers, name the raw-string rule to the plan. The comment of the helper that
  reads whole-number options in `src/commands/shared.ts` gives the rule: an error prints the value as the user typed it.
  Otherwise a very large number can print as a changed number.
- Before the plan adds a test helper, ask it to search `test/commands/`, `test/tasks/` and `test/helpers/` for a helper
  that does the same job.
- The rule of [Tests](../shared/rules.md#tests) on shared test helpers also covers a one-line wrapper around a shared
  helper. The second copy of such a wrapper is a duplication.
- If a command has a failure path that ends in a state other than `failed`, ask the plan to give the shared failure step
  of `src/tasks/` the target state as an argument.
- In a ticket that adds a command to the table of `src/state/commands.ts`, the rows of the command land in the same
  implementation commit as the registration of the command. Otherwise the test that each row names only a command that
  `tasker task --help` lists fails in each implementation commit between the two.
- A `test:` commit that changes a shared test helper of `test/helpers/` also changes the test file of that helper,
  `test/helpers/<name>.test.ts`. In the first refine, name the test file of each helper that the plan changes. Otherwise
  the old literal expectations of that test file can fail.
- A ticket can add several rules that refuse input, in pairs of a `test:` commit and a `feat:` commit. Ask the plan to
  give each new test data that passes the rules of the later commits. Otherwise a later rule refuses that data, and the
  `toEqual` of an earlier test fails.
- If a shared step prints a next command, for example "run tasker task resume", ask the plan to print it after the last
  check of the caller that can still change the state of the task. For example, the push guard of `tasker execute` can
  move the task to `failed`, where `tasker resume` refuses.

- If a refine removes the first sentence of a paragraph, the feedback gives the new lead-in of that paragraph. Otherwise
  the paragraph can lose its subject.
- A test with one case is a plain `it`, not an `it.each`.
- For the rows of an `it.each`, ask the plan to read what the test helper does with each value. A default parameter of
  the helper takes `undefined` as a missing argument. As a result, a row with `undefined` tests the default value, not
  the case of its label.
- [The orchestration pages](../../orchestrator.md) describe the installed tasker. A plan for a change of the tasker that
  this repo builds does not edit them.
- If a label does not exist, `gh issue list --label <name> --limit 1000 --json number` prints `[]` and exits with 0.
  Without `--json`, the command prints nothing and exits with 0. So an empty list does not show that the label exists.
  Before a plan rests on a label, the task subagent runs `gh label list --limit 1000` and makes sure that the label is
  on the list. A rule that rests on a label also makes sure that the label exists. On #376, the label `broken-test` did
  not exist. A design gap answered this: the label is made outside the ticket, and the user created it on 2026-10-24.
- If a requirement of the issue gives a reason as a fact about a command or a flow, test that fact against the code of
  each case before the first refine, as [the issue check](plan-review.md#the-issue-check) does for a claim. On #365, the
  issue said that each refine of a pushed task puts the branch in the note case. A refine with an amend gets the at-risk
  error instead. A change of scope of the user narrowed that sentence of the issue. The hint also covers a reason that a
  hint or a refine adds about a state: before the feedback asks for it, search the docs for each rule that changes that
  state. The search follows [the doc-search rule](../shared/rules.md#docs).
- If the issue gives a reason with a condition, for example "a failure would stop each update", ask the plan for the
  form "If X, Y" in the first refine. The simple-english skill bans "would". A plan that only drops the word loses the
  condition.
- A search or a check command of the plan, for example a `grep` count or a claim that a doc does not hold some words, is
  a fact of [the fact test](plan-review.md#the-fact-test). Before `tasker task approve`, the task subagent runs it on
  each form of the words, for example `--opt=value` next to `--opt value`. The search follows
  [the doc-search rule](../shared/rules.md#docs). For example, `grep -n -E 'the bullet before (this one|it)'` finds "the
  bullet before it" and "the bullet before this one". Sort each hit before the plan calls one hit the only one.
- In a ticket with an npm fact test, the task subagent runs the fact test and gives the results in the feedback. The
  execute session runs no fact test and no `npm install -g`, also not with `--prefix`.
- For a fact test of the installed tasker, point `TASKER_CONFIG` to a scratch `config.json` with its own `dataRoot`, a
  local bare remote, and `updateOnStart` and `updateOnFinish` set to `false`. A `git clone --bare` of the local clone
  copies its local task branches, so delete them in the scratch remote. Otherwise `tasker task update-branch` reports
  that the branches diverged. After the test, abort the scratch task, and make sure with `cmp` that the real
  configuration did not change.
- A doc can link to `docs/statemachine.md`. In a ticket about the installed tasker, the task subagent takes each fact
  about the behavior of tasker from the output of the installed `tasker`. The task subagent does this with
  [the fact test](plan-review.md#the-fact-test), and it gives the fact in the feedback text. The task subagent asks the
  plan not to take such a fact from `docs/statemachine.md`, from the code of this repo (`src/`) or from
  `skills/tasker/`.

  The reasons: for the behavior of the installed tasker, `docs/statemachine.md` is a page for human users who want to
  see how tasker works. That page can be out of date. The code of `src/` can be newer than the installed `tasker`, as
  [the intro of docs/orchestrator.md](../../orchestrator.md) says. For `skills/tasker/`, see
  [The installed skill](../shared/rules.md#the-installed-skill).

  The same reasons answer a review finding that takes a fact about the installed tasker from `docs/statemachine.md` or
  from the code of this repo (`src/`). The task subagent can expect such a finding in a ticket that records an output of
  the installed tasker.

  [The facts of the installed tasker](../shared/tasker-commands.md#the-facts-of-the-installed-tasker) say how a session
  treats a fact of its list.

- In a ticket about the installed tasker, tell the plan that "the task worktree" is the worktree of the task subagent,
  as [the own-worktree rule](../shared/limits.md#the-own-worktree-rule) says. The worktree that tasker makes for a task
  is a worktree of tasker.

- If an issue lists current code behavior, ask the plan to read the current code. Ask it to compare each listed case
  with that code and name any difference.
- If an issue gives a value for an existing stored field, ask the plan to compare it with the current stored form. If
  the form differs, ask whether the issue requires that change.
- If an issue asks for work on an existing tasker command, ask the plan to find that command in the current command
  index. If the command is missing, the claim of the issue is false. Apply
  [the issue check](plan-review.md#the-issue-check).
- A ticket can add or change a `tasker` command. Then ask the plan to compare the command with
  [the stacked-task guards](../code/workspaces.md#stacked-task) of `src/tasks/parent.ts`.
- If an issue gives a case table, ask the plan whether two rows can match one case. If they can, ask it to name the
  winning row or the missing requirement.
- If a plan adds a test of an exact message, ask the plan to keep one row for each message. Also ask it to remove the
  other rows that test the same message.

- If an issue gives a file-member table, ask the plan to read current members. Ask it to put each unlisted member in the
  row of its kind. If no row fits, ask a plan question.
- If an issue says no doc names a thing, ask the plan to search current docs, skills, README and AGENTS files. Ask it to
  name each hit. If a hit changes what the ticket must do, the issue's claim is false. Apply
  [the issue check](plan-review.md#the-issue-check). No match is an answer.
- If an issue uses a term that docs can define, ask the plan to search for its definition. Ask it to keep the existing
  meaning or use another term.
- If a rule limits session reads, ask the plan to find each doc link and path to the limited files. Ask it to name each
  hit. For each hit, check whether Docs names the doc of the hit and Out of scope does not exclude it. For such a hit,
  ask the plan to change a conflicting use or explain why that use stays. For a needed doc change, the Docs limit of
  this hint gives way to [the needed-doc-change rule](plan-review.md#the-issue-check). If a hit changes what the ticket
  must do, apply [the issue check](plan-review.md#the-issue-check).
- If an issue changes a bullet, paragraph or sentence, ask the plan to choose its place from current doc text. Ask it to
  say whether text joins an existing part or starts a new part. A bullet with one paragraph counts as one paragraph. In
  a bullet with more paragraphs, each paragraph counts on its own. Ask the plan to count existing sentences in the
  paragraph and add the new sentences. If the total exceeds six, ask the plan to start a new paragraph under Rule 6.6 of
  the simple-english skill.
- If an issue gives exact doc text, ask the plan to count each new paragraph's sentences and each new sentence's words.
  Apply Rules 6.6, 6.3 and 5.1 of the simple-english skill, and count words under Rules 8.5 to 8.7. Parenthetical and
  quoted text each count as one word. Link text counts word by word. Its target counts as no word. For a sentence over
  its limit, use the hint that starts "An issue can add or change a sentence of a doc" in this section.
- If exact issue text names a doc part, ask the plan whether those words stay true in the finished doc. Ask it to
  replace temporary names such as "the new bullet".
- The feedback can give an exact text with a word that can have more than one meaning. Then give the meaning of that
  word next to the text.

## A ticket that only adds a layer, for example a schema

- Say that the wiring is out of scope. Otherwise the review finds "a key that nothing reads".

## A ticket that changes git code

- Give the design context of [version-control.md](../code/version-control.md#how-tasker-uses-git) up front. Otherwise
  the review raises cases that cannot occur.
- Test on the local machine each mechanism that the refine names, and the user configuration keys of each git command
  ([the fact test](plan-review.md#the-fact-test)). The reason: a configuration key of a git command can have no effect,
  or give a wrong result with no error. For example, `-c core.bare=true` can have no effect.
- Name the rules of [version-control.md](../code/version-control.md) and [workspaces.md](../code/workspaces.md) that the
  code must follow, for example [the environment of git](../code/version-control.md#rungit) and
  [the exact ref reads](../code/workspaces.md#revisions).
- Name the disk state of each path: fresh, partial and complete. For a configuration key with more than one value, name
  the `--replace-all` and `--unset-all` rules of
  [The clone configuration](../code/version-control.md#the-clone-configuration).
- A test that compares the output of tasker with "what git writes" reads the value of git with a separate plain git
  call, before tasker can change it.
- Git code that does not read the error text of git keeps two calls for "exists" and "read". Name the two-call pattern
  and its reason. Otherwise the review asks to merge the two calls.
- A promise in a doc about the environment names exactly what tasker removes and what still passes. A broad sentence
  such as "the caller cannot pass X" causes a finding.
- A test that must move a ref of origin between a tip read and a push cannot use a pre-receive hook. With git 2.47.3, a
  ref update inside the hook fails with `ref updates forbidden inside quarantine environment`. Use a git wrapper first
  on PATH that runs a command before each push. `test/helpers/git.ts` holds such a wrapper since #43. Each command
  inside the wrapper calls the real git by its path. A plain `git` inside the wrapper runs the wrapper again.
- Before the landing, the task subagent runs each test file of a command that makes git commits. For example, it runs
  these tests with a rebase or a merge, with the global git configuration hidden:
  `GIT_CONFIG_GLOBAL=/dev/null npm test -- <test file>`. Then the tests run with no global git identity, as on the
  GitHub runner ([Tests](../code/code-conventions.md#tests)).
- To find each test that needs [a git identity](../code/code-conventions.md#tests), run the whole test suite with no
  global and no system git configuration: `GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 npm test`.
- After a move of the head that is not a fast-forward, the code reads again each value that it read for the old head. An
  example of such a move is a take of the remote tip. An example of such a value is the containment of the base. A base
  step that uses the containment of the old local tip can skip the rebase.

## A ticket that adds a check of `tasker doctor`

- A remediation names only the cause that it fixes.
- Name the timeout rules of [the shared wrapper](../code/doctor.md#the-shared-wrapper) for each check.

## A ticket that builds an assistant provider

- The plan session and the execute session do not run the program of the provider. After `tasker task execute`, the task
  subagent runs one real run with the final arguments, in [the diff read](run-one-ticket.md#the-diff-read). A fake
  program in the tests cannot show that the real program takes these arguments.
- A measure can ask the model to run a command. A `$?` in a prompt on the command line expands in the outer shell. So
  the task subagent asks the model to run a script file that prints `$?`. The task subagent reads the command items of
  the JSON stream, because a model can invent a result.
- A measure can need a test home of the program with a login. The classifier of Claude Code can deny a copy of the login
  file. So, before the measures, the task subagent asks the orchestrator. The orchestrator asks the user if the task
  subagent uses the real home or a copy that the user makes.
- A ticket can build or change a table of paths with write keys and deny keys, for example the filesystem table of a
  sandbox. The task subagent then asks the plan to state that a deny path wins over a write path, as
  [The arguments](../code/assistants.md#the-arguments) gives it for `codex`. The plan also states that each key of the
  table is a real path, with a symbolic link resolved in every part. The plan also states that the table drops a write
  key on or under a deny path. Without these rules, each review loop can find a new edge case of the table.

## A ticket that adds or changes a guard or a parser

This section covers a ticket that adds or changes a guard or a parser. The terms of this section have these meanings. A
guard is code that reads an input text, for example a command line, and blocks the input or lets it through. A parser is
code that splits an input text into its parts and refuses a text that it cannot read. The check is the guard or the
parser of the ticket.

- A place of the check is a part of the input that the check reads. An example is a command after `&&` or inside `$( )`.
  An option form is one way to write an option that the check reads, for example `--git-dir .git` or `--git-dir=.git`. A
  table test runs the check one time for each row of a table, for example with an `it.each`. A Block row of the table
  gives an input that the check must block or refuse.

  Ask the plan for a table test of the check, with one Block row for each place of the check. Also ask for one Block row
  for each option form of each option that the check reads. In the feedback, list each place of the check and each
  option form that the issue names. The table of the issue can miss some of them. Ask the plan to add a Block row for
  each one that it misses. Also ask for a Block row for each place of the check and each option form that the plan adds.

  The reason: a check that misses a place or an option form with no Block row can still pass `tasker task verify`. No
  one measured whether this hint prevents such a gap.

- The input run is a run in which the task subagent passes its own inputs to the check in the task worktree. The task
  subagent does the input run one time, after the first `tasker task verify` that passes and before the first
  `tasker task review`. If the first `tasker task review` already ran, the task subagent does no input run. Before the
  run, the task subagent applies [the update rule](../shared/limits.md#the-update-rule). The run is a direct test in the
  task worktree, so both install cases of [Limits](../shared/limits.md#limits) apply. If a step of the update rule or of
  the install fails, or the run cannot start, the task subagent [stops](../shared/limits.md#the-answer-wait-rule).

  Each input is a text that the task subagent expects the check to block or refuse. The inputs combine places of the
  check with option forms. They also put one place of the check inside another, for example a command inside `$( )`
  inside `if`. They also use forms that the issue does not name, for example a quote inside a word. The number of the
  inputs and the choice of each input are open on purpose, and the task subagent makes them.

  The inputs and each script of the run stay out of the task worktree. The reason: a new file in the task worktree stops
  the next update rule at its step 4. The hint of [All tickets](#all-tickets) that starts "For
  [a fact test](plan-review.md#the-fact-test) in a scratch repo" gives their folder.

  The run passes each input to the check as text, for example with a `.mts` script that the `tsx` of the task worktree
  runs. The run never runs an input in a shell. The reason: an input can run a command that the check must block, for
  example `git push`. An input that the check lets through is an input with no result in the form of a block or a
  refuse. The issue gives that form, for example a result field or a named error. If the issue does not give that form,
  the form of the Block rows of the table test applies.

  If the check blocks or refuses each input, the task subagent runs `tasker task review`, as step 5 of
  [Run one ticket](run-one-ticket.md#run-one-ticket) says. Otherwise, it compares each input that the check lets through
  with the Requirements of the issue. If the Requirements let such an input through, the input needs no work.

  If the Requirements do not say whether the check must block such an input, the task subagent asks the orchestrator.
  The sources bullet of [Limits](../shared/limits.md#limits) gives this ask. The task subagent asks before it adds the
  work, and it waits for the answer, as [the answer-wait rule](../shared/limits.md#the-answer-wait-rule) says. The
  reason: one run of the add-work rule then covers each input.

  Then the task subagent adds the work with [the add-work rule](run-one-ticket.md#the-add-work-rule). The feedback lists
  each input that the check lets through but must block or refuse. It asks for a fix of the check and a Block row for
  each such input. If no such input is left, the task subagent runs `tasker task review`. It does no second input run.
  The reason: the new Block rows run in each later `tasker task verify`.

  The reason for the input run: the table test holds only the inputs that the plan named. A check that misses an input
  that combines or nests places of the check can still pass `tasker task verify`. No one measured whether this hint
  prevents such a gap.

## A ticket that adds an interface

- Give the full export map and a table of the neutral names.
- Name the compare rule for the tests of an operation
  ([code-conventions.md](../code/code-conventions.md#add-an-operation-to-the-version-control-provider)).
- Make sure that each member signature obeys the sharing rule of the interface. For example, a provider that is shared
  for each `(id, account)` cannot know the project of a repo, so its `parse` takes `project`
  ([issue-trackers.md](../code/issue-trackers.md#the-issue-provider)).

## A ticket that changes a path

- List each search hit of the old path with "change" or "keep", and the reason. Name the folders with a similar name.
  Name the tests that build the layout themselves.

## A ticket that moves code

- Before a ticket splits a file, ask the plan to list each local function of the old file (a function that the file does
  not export) and to name each new file that uses it. A local function that two new files use must go to one shared
  place ([rules.md](../shared/rules.md#tests)). Otherwise the split makes a copy (#140).
- If a move must keep the code exact, ask the plan for a scripted proof that execute runs and reports. A move changes
  each line of the file, so a read of the diff cannot show a dropped test or a changed body (#140). The proof compares
  the old and the new state in four ways:
  - The names of the exports.
  - The names and the count of the tests, from `npm run test:list -- --json`. Put `--json` last, or use the form
    `--json=<path>`, because Vitest reads the word after `--json` as an output path. For a script that parses the
    output, ask for `npm run --silent` or `--json=<path>`. npm prints two banner lines before the JSON, so a parse of
    stdout fails. On #222, the task subagent found this.
  - A sorted diff of the bodies, without the import lines.
  - The import graph.
- If a refactor moves tests onto shared defaults, ask the plan to compare the old local builder with the shared builder.
  Ask the plan to list each value that only the old builder has. Ask the plan to say for each value if a test depends on
  it. Otherwise a test can lose a check.
- If a refactor moves steps of a command into a shared function, ask the plan to say where each input of the moved steps
  comes from. Ask the plan to pass an input that the caller already holds. Otherwise the shared function can read that
  input a second time.
- A move of a shared helper leaves copies of its reason in the comments of its callers. Ask the plan for each such
  comment.

## A ticket that moves a task into or out of a group of states

- The transition code must go through the new functions. Otherwise other paths, for example a failure or an abort, skip
  the rule.

## A ticket that writes files outside the sandbox

This section covers a ticket that writes files outside the sandbox, on paths that the sandbox can write.

- Refuse a symlink in each part of the path, not only in the last part.
- Give the rules for a symlink and for a missing file of each helper that writes files.

## A ticket with test fixtures

- Name the import rule of `test/fixtures/` ([code-conventions.md](../code/code-conventions.md#layout)).
- The task subagent can record fixture data on the local machine and put it in the refine with "write them exactly as
  given". Then the task subagent compares each file with `cmp` against `tasker/<task branch>`.
- If an issue asks that each test of a file gets a value from a fixture, ask the plan to name the fixture that each test
  of the file calls. Ask the plan to put the value in the inner fixture. Then the value reaches the tests that call the
  inner fixture and the tests that call an outer fixture that calls it.
- A command test makes a commit on the task branch with `commitInWorktree`, not with `addCloneCommit`. `addCloneCommit`
  moves the branch ref in the clone and not the worktree that has the branch checked out.
- If a ticket makes `tasker task start` read a new source through `gh`, ask the plan to give `useStartFixture` a default
  answer for that source. Without it, each test built on that fixture fails with an unanswered `gh` call. The default
  answer comes after the answers of `ghAnswers`, because the first answer of the fake `gh` that matches wins.
- A test of a pause that the state machine cannot reach from the origin, for example `quota_blocked` from
  `updating_branch`, cannot use `pauseTaskFrom`, because that helper throws. The test uses `placeTask` and writes the
  `transition` event itself, because `placeTask` writes no event. If a second test needs this setup, it becomes a shared
  helper.
- A test that puts a fake `npm` or a fake `tasker` first on PATH never removes the fake and never makes it not
  executable. If a test removes the fake or makes it not executable, the PATH lookup finds the real installed program.
  The test then runs the real `npm install -g` or the real `tasker install-skills`, and that run replaces the installed
  tasker. As a result, a test of the "the program did not start" path of such a script is not safe.

## A ticket that changes a procedure doc

- If a handoff records numbered steps, ask the plan to place each new case inside an existing step. Ask it to keep
  recorded step numbers stable.
- If an issue adds a command, trigger or text, ask the plan to read current lists and gates. Ask it to name each
  conflict. For each conflict, check whether Docs names the doc of the conflict and Out of scope does not exclude the
  affected part. For such a conflict, ask it to update old triggers and keep the stated priority of rules. For a needed
  doc change, the Docs limit of this hint gives way to [the needed-doc-change rule](plan-review.md#the-issue-check). If
  a conflict changes what the ticket must do, apply [the issue check](plan-review.md#the-issue-check).

- If a procedure waits for a decision of the user, ask the plan for each answer's outcome. The kinds are accept with no
  change, change, reject and drop. Reject and drop can share one outcome.

- Say who runs each step, with which binary, in which repo and path, and the state of the task after each command. Each
  git command of a step names the checkout or worktree where it runs, for example the local clone or the worktree of the
  task (#144).
- Give each command step a failure case for any error, and name what stays behind.
- For a read-only command, a missing match is an answer, not a failure. For example, `git grep` with no match exits with
  1, and `git show <commit>:<missing path>` exits with 128. Say so in the first refine. Otherwise the plan asks for a
  failure case for each such command (#114). A missing path of `git show <commit>:<path>` has two error texts, and both
  exit with 128. Also, `git show` does not resolve `..` in a path, so a rule that reads a link target resolves the path
  first. [The doc-read rule](../shared/doc-reads.md#the-doc-read-rule) gives the two error texts and the `..` fact. A
  new rule can name a git command only as an example. Such an example is not a command step. The issue can give only
  some exit codes of the example. Then ask the plan to keep only the exit codes that the issue gives.
- Do not write "go to step N" without a condition. Define each term, for example "loop". Do not list a step two times.
  If a step of a numbered list needs its own list, ask the plan for lettered bullets, for example `- (a)`. A numbered
  sub-list makes "step N" ambiguous. Lines that start with "a." are no fix, because CommonMark (the Markdown standard)
  does not read "a." as a list item.
- The link to the home of a term goes on the first use of the term in the section. That first use can be in a step that
  the ticket does not change.
- A ticket can define a common word. Then ask the plan to find each use of the word in another sense on the same pages.
  Otherwise a link on the word can narrow a condition.
- A rule that names `tasker task review` covers each outcome: findings, no findings, all findings dismissed, and new
  findings after `tasker task update-branch`. Start a rule with the state ("If the task is in X ..."), not with the
  steps that lead to it.
- A rule that names an earlier and a later ticket covers the swap of the roles when the order changes.
- For the side-effects hint of [All tickets](#all-tickets), ask for the side effects of each edit on the whole page.
- Make sure that each numbered list still renders. An edit can join two items on one line. In a ticket that removes the
  last sentence of a list item, ask the plan to keep the line break of the item. The execute session removes the line
  break with the sentence, and two items then sit on one line. Ask the plan to search the result for a step number after
  a period, for example with `grep -n -E "[^0-9][.] ?[0-9]+[.] "`. The search follows
  [the doc-search rule](../shared/rules.md#docs).
- A fenced code block at column 0 inside a numbered list ends the list. Then `npm run format:check` can fail, for
  example when indented text of the same step follows the block. Indent the block three spaces.
- Scope a new rule narrowly. A ban on X everywhere clashes with docs that must name X to describe a behavior. Compare
  each sentence that scopes a case out ("the rules do not cover X") word for word with the issue. The plan can turn such
  a sentence into a ban, for example "X does no handoff".
- If an issue adds an exception to a paragraph that holds several bans, ask the plan to list each ban of the paragraph.
  For each ban, the plan says whether the exception covers it. On #271, the exception "a read that the user permits" and
  the ban "never read, search or run anything in a worktree of tasker" disagreed. The user decided that the exception
  does not cover a worktree.
- If an exception needs its own git test, offer the user the rule with no exception as the first choice at once. Do not
  wait for the two loops of
  [Simplify over special rules](../shared/working-with-the-user.md#simplify-over-special-rules). Such a test can have a
  new edge case in each loop. On #302, the user dropped an exception of this kind.
- If a ticket adds a rule that bans an action in the reply to the user, ask the plan for a scope bullet. Before
  `tasker task approve`, the task subagent decides whether the issue covers two cases: a request in the form of a
  question. The other is an offer that another doc requires. A review can find both cases. The task subagent can
  [dismiss such a finding with the words of the issue](review-findings.md#review-findings).
- If an issue names an example doc for a new rule, ask the plan to make the example sentence claim only the one fact
  that the rule needs. Also ask the plan to list the sentences of that doc that the rule still bans, so that the task
  subagent can report them in [its final report](run-one-ticket.md#the-final-report). The reason: a review can test the
  whole example doc against the new rule.
- If a step contains a nested step with its own result, say what each result means for the outer step. The failure rule
  of the outer step must name each result of the nested step (#125).
- Ask the plan to copy the exact condition of a nested check into each place that links to it, for example an exit code
  of `git cherry` (#163). The outer step owns the stops and the "continue" sentences. Each check owns its own cases, and
  a link keeps only the condition. A full copy next to each link can draw duplication findings.
- If one rule has two actors of the same kind, for example an earlier and a later task, name the actor in each sentence
  (#125). The same holds for two issues. A section can use "the issue" for the issue of the ticket. If a new rule in
  that section is about another issue, ask the plan to name that other issue in each sentence of the rule. Also ask the
  plan to read each later sentence of the section that says "the issue". The plan makes sure that each one still means
  the issue of the ticket.
- If one rule has two kinds of actor, for example the orchestrator and a task subagent, ask the plan to list each
  sentence with its actor. Otherwise the review finds each failure path that names only one actor (#135). If a rule lets
  a task subagent get something through the orchestrator, ask the plan to say who does the action. On #271, the text did
  not say who does a read that the user permits for a task subagent. The user decided that the orchestrator does this
  read. The orchestrator gives the fact to the task subagent as an answer.
- If a rule waits for a report from another orchestrator, it also gives that orchestrator the duty to send the report.
  Otherwise the wait has no end. If a rule ends a wait on named events, ask the plan for an end case when the waited
  object leaves the flow. For example, [the parent hold](../orchestrator/pick-the-tickets.md#the-parent-hold-rule) also
  ends when the issue of the parent closes.
- A rule that says "the order of X wins over the hold" also tells X to send that order to the held task subagent. The
  order is a message to the held task subagent, for example from the orchestrator, not a landing order. Without that
  order, the held task subagent reads only
  [the parent-hold rule](../orchestrator/pick-the-tickets.md#the-parent-hold-rule), and the deadlock (each side waits
  for the other) stays.
- If a rule adds a new way to unblock a ticket, for example an approved blocked-by link, ask the plan for a moment that
  reads the states at once. Otherwise the ticket waits until the next landing.
- If a rule records a commit of the shared clone, the rule reads the hash before the work that the hash stamps. Another
  task subagent can move the clone between the read and the work, as
  [the shared-clone rule](../shared/limits.md#the-shared-clone-rule) says.
  [The re-read rule](../shared/doc-reads.md#the-re-read-rule) is an example of such a rule.
- If a rule records a value, say how long the value lives. Cover each later step that uses it, also on another page.
  Also ask the plan to name the end of the life of the value across a second round of the same procedure.
- If a rule keeps a resource for a later start, ask the plan for the moment when the rule no longer keeps it. Otherwise
  the rule can count a kept slot two times. Ask the plan for an end case for each way that the later start can fail to
  come, not only for one such way. See the hint that starts "If a rule waits for a report from another orchestrator",
  which asks for an end case when the waited object leaves the flow. If two reviews in a row each find a new way that
  the later start fails to come, offer the simpler rule, as
  [Simplify over special rules](../shared/working-with-the-user.md#simplify-over-special-rules) says. On #443, each new
  trigger of the hold brought a new case where the hold never ends. On #443 (2026-10-25), the user chose the simpler
  rule for the hold of [the parent-hold rule](../orchestrator/pick-the-tickets.md#the-parent-hold-rule).
- If a new rule deletes a thing that a check reads, for example the tip on origin, ask the plan to
  [name the hash one time](../shared/limits.md#the-shared-clone-rule). Ask it to use that name in each sentence of the
  check, also in its pass sentence.
- In a ticket that changes the quota rules, give in the first refine [the fact test](plan-review.md#the-fact-test) that
  the quota event gives only the windows `five_hour` and `seven_day`, and that it can give only `seven_day` (#648). For
  the safe command, see [Terms](../orchestrator/quota.md#terms).
- If a rule runs at each read of a value, ask the plan to put the rule right after the read, not inside a branch such as
  "If there is a reset time". Otherwise a stale five-hour time can give no
  [seven-day job](../orchestrator/quota.md#terms).
- If a ticket turns one job of a ticket into two, ask the plan to find each rule that leaves a task subagent out or
  schedules no new job. Ask it to make sure that each such rule is true for the other job that still lives.
- A rule takes a fact about one event from the report of that event, not from a diff since the last read. An example is
  the landed commit with its files. Several task subagents can land close together, and then the diff covers more than
  one event (#135).
- If a rule reads a comment of an issue, ask the plan to name the account whose comment counts. Also ask the plan to
  cover more than one such comment. [The issue check](plan-review.md#the-issue-check) gives the reason.
- If the plan searches for the sentences that hold a term, ask for a pattern that also stops at a colon, for example
  `[^.:]*`. The search follows [the doc-search rule](../shared/rules.md#docs). The pattern `[^.]*` misses the lead-in of
  a list, which ends with a colon.
- If a rule takes sentences from one case for a new kind of case, ask the plan whether each borrowed sentence fits the
  new kind. For example, a sentence for a false claim can let a conflict skip the refine that changes the plan. A new
  table row that copies the cells of the row next to it also takes sentences from one case for a new kind of case. Ask
  the plan whether each copied cell fits the new case.
- If a rule says "use X in place of Y" for a message, say if it means the address or the text of the message.
- A shared failure sentence after a chain of checks names the real stop cases. If one check hands over to the next, the
  sentence otherwise reads as a stop at each check (#163). Ask the plan for one general rule, not a list of the stop
  cases that other steps own. Such a list can be incomplete. The same holds for a sentence such as "each step that uses
  X stops, as that step says". If one such step does not stop, the sentence claims too much. Ask the plan for "each step
  does what it says for that case", with the steps that stop as examples, not a full list. A new sentence can put a read
  of another rule inside a step of a procedure. Then ask the plan to say whether the failure sentence of the step covers
  that read.
- If a rule lets a task subagent skip a step, it names each later bullet that no longer applies. If the step that the
  task subagent skips depends on a fact that the rule takes away, the rule also tells the task subagent. The task
  subagent skips the step. Otherwise another rule can still stop the task subagent, for example the fourth case of
  [the stop rule](plan-review.md#the-stop-rule).

  Such a rule can also replace a sentence in a bullet that runs at another moment. Then ask the plan to say when the
  skip applies. Otherwise words such as "gives the next step" can send the task subagent past the refine of step 8 of
  [Run one ticket](run-one-ticket.md#run-one-ticket).

- If a rule adds a new path to an existing step, ask the plan to search the whole paragraph of that step for the words
  of the old path. Ask it to fix each such sentence in one commit. The search follows
  [the doc-search rule](../shared/rules.md#docs). The same search applies when a ticket turns some statements into "not
  a claim": ask the plan to scope each later sentence of the same paragraph that names an output or a claim.
- If a rule lets the user choose to skip a ban, for example with the answer "start now", ask the plan to say which rule
  wins in each case that the rule covers. Cover a task of the same milestone and a task of another milestone.
- If a rule offers the user a choice, ask the plan to say what happens to later offers after the user says no or the
  command fails. Otherwise the same offer can come back at each read of the board.
- If a rule changes how a task subagent ends its turn, ask the plan to list each place on the page where the task
  subagent ends its turn or gives a report. Also ask for each place where the orchestrator reads the last report.
- If a ticket changes how a session numbers the questions of a message, ask the plan in the first refine for a list. The
  list names each place that reads those numbers or an answer to them. Examples of such a place are the send of an
  answer and the close of a question in [The answer](../shared/items.md#the-answer) of `docs/dev/shared/items.md`. The
  plan searches the changed pages, and each page that links to a changed section, with `git grep`. The search follows
  [the doc-search rule](../shared/rules.md#docs). For each place, the plan says whether it changes or why it stays. If a
  place stays, the plan names each old gap of that place that stays outside the issue. See
  [the hint that starts "If a requirement adds a case to an existing condition"](#a-ticket-that-changes-a-procedure-doc).
- A summary line that points to a rule promises no more than the rule gives.
- If a rule covers a message from one orchestrator to another, say in the first refine what the rule does for the
  sender. Also say what it does for a reject and for no answer, or say that these cases are out of scope.
- If an issue adds a second trigger to a bullet, ask the plan how the two triggers fit together. A trigger is the event
  or state that starts the action of the bullet. The Out of scope section of the issue can keep the old trigger
  sentence. Then, before `tasker task approve`, the task subagent reports a possible conflict under the fifth case of
  [the stop rule](plan-review.md#the-stop-rule). On #439 (2026-10-25), the user changed the scope for such a conflict.
- If an issue limits a rule to one session, for example "the session that got it", the first refine compares that limit
  with [the items of a handoff file](../shared/handoff.md#the-items-of-a-handoff-file) before the plan. The handoff file
  carries a decision of the user to the new session while no doc and no open issue holds it.
- A new check of a fact, next to an old check of the same fact, draws a "two checks can disagree" finding. In the first
  refine, ask the plan whether the new check replaces the old one, and which check ends the rule.
- Define a group of rules by its condition, not by its words. A definition by words, for example "a rule that names the
  earlier ticket", also catches a rule that only names a bullet of a landing order, for example the no-loop-left rule. A
  definition by condition, for example "a rule that applies only when a landing order exists", does not. For example,
  "each fetch" in a list of reads can catch a fetch that the issue does not name. Name each fetch by the read that it
  comes before.
- An issue or a hint can ask a step to name one item of a group that a rule defines. Then ask the plan for the group,
  with the item as an example. An example form is "each read of the same-patch rule that belongs to that update, for
  example the first patch id". The group form links to the rule, here
  [the same-patch rule](review-findings.md#review-findings), and copies none of its items. A step that names only one
  item can skip another item, for example the first text id.
- If a rule puts an action in a report or a reply, ask the plan to name the doc that defines that report. Also ask the
  plan to say which rule of the replies wins for it.
- If a ticket adds a fact that names a fix for a `tasker task verify` failure, compare the fact with
  [the verify-failure rule](verify-failures.md#the-verify-failure-rule) before the first refine. On #366, the
  verify-failure rule sent such a failure to a retry and a stop. The user added a sentence for it in a change of scope.
- If a rule or a design-gap answer reads a value from a source, for example the `based on` note of `tasker task start`,
  ask for the case when the source is missing. If a rule or a definition gives a default, ask the plan to test each case
  that uses the default.
- If a ticket lets an orchestrator run a ticket of another milestone, ask the plan to list each rule that finds the
  orchestrator of a task by the milestone of its issue, for example the bullet on a change to an issue in flight and the
  overlap rule.
- If a rule defines a form, for example "the plain form of a read is ...", ask the plan to also state the duty, for
  example "the task subagent runs each read in its plain form".
- If a rule limits a denial or a failure to one event, for example "a denial at one update does not skip the reads at
  the next update", ask the plan to say which event a read before and a read after the event belongs to.
- If a ticket adds a rule in a new bullet beside a closed list, for example a list that says "gives only ...", ask the
  plan to also add an item to the closed list that points to the new bullet. Otherwise the two bullets disagree.
- If a rule adds a reader to a section, ask the plan to keep the readers sentence at the top of the page true. The hint
  also covers a new duty of a reader in an existing rule. The readers sentence can name the reader, but not that rule
  for that reader. For such a duty, ask the plan to name that rule for that reader in the readers sentence. An example
  of such a duty is a new case of [the stop rule](plan-review.md#the-stop-rule) that the orchestrator answers.
- If a requirement adds a case to an existing condition, ask the plan to name the gaps of the old case that stay outside
  the issue. Then the task subagent dismisses a finding on such a gap at once.
- If a rule makes a step run again, ask the plan in the first refine for two things. First, the second run skips each
  job that the first run made. An example is each job that the first run of a step scheduled under
  [the future-time rule](../orchestrator/quota.md#schedule-a-job-when-a-task-subagent-starts). Second, the rule names
  what the second run does for each of its jobs, not only for the job that started the second run.
- If a ticket adds a stop to one step, ask the plan to look for each other step that uses the same input. An example of
  an input is the base commit. The plan adds the same stop there. An example of such a step is the refine of step 4 of
  [Run one ticket](run-one-ticket.md#run-one-ticket) after a `tasker update-branch`, which
  [the broken-commit steps](verify-failures.md#the-broken-commit-steps) describe.
- If a rule leaves out one kind of task, ask the plan to count each task, not each file. The reason: an exception for
  each file can hide a file. This occurs when a task shares the file with a task of the left-out kind and with a task of
  the other kind.
- If a procedure waits for a session to stop with `herdr agent wait`, the procedure also covers the state `blocked`.
  Without `--until`, the wait also ends in `blocked` (see `herdr agent wait --help`). A wait that ends exits with 0, and
  the state is at `.result.agent.agent_status`. A timeout exits with 1 and prints `{"error":{"code":"timeout",...}}`.
  Ask the plan to run [the fact test](plan-review.md#the-fact-test) for each exit that the procedure uses. A fact test
  can measure both exits with read-only commands. `herdr agent wait <pane id> --until <the current state of that pane>`
  exits with 0. For a pane that is not in `unknown`, `--until unknown --timeout 300` (300 milliseconds) times out and
  exits with 1. To test a wait with no real assistant session, the task subagent uses a pane that it made itself. On a
  plain shell pane, `herdr agent wait <pane id>` exits with 1 and prints the error code `agent_not_found`. After
  `herdr pane report-agent --source <id> --agent <label> --state idle <own pane id>`, the wait ends and exits with 0.
  `<id>` and `<label>` are values that the task subagent picks. A test of a rule that reads the row of a session can use
  the same pane, with no real assistant session. The task subagent runs `herdr pane report-agent` as above, and
  `herdr pane run <own pane id> "printf '\033]0;<title>\007'"`. Then the row of that pane in `herdr agent list` has
  `<title>` as its `terminal_title_stripped`. To make a test pane with `herdr pane split <pane id>`, the task subagent
  gives `--direction`, for example `--direction right`. With no `--direction`, the command can print output that is not
  JSON and make no pane. A `herdr agent start` of a test session in a new folder stops at the trust prompt of Claude
  Code. Then the start fails with `agent_not_ready`. Ask the plan to start a test session in a folder that Claude Code
  already trusts. An example is the local clone of the orchestrator, but this folder is not required. After a failed
  start, the task subagent closes the prompt with `herdr agent send-keys <pane id of the test session> esc`. In a fact
  test of the stop of a session, ask the plan for a log. The log holds `herdr agent get` and `herdr pane read` of the
  test session every 0.2 seconds. One read after the wait does not show the order of the events. For example, the wait
  can end in `done` right before a message starts a new turn.
- A Claude Code session that starts with `--effort <level>` cannot see its own effort level, so its answer does not show
  it. The session can report its model. A [fact test](plan-review.md#the-fact-test) of the effort reads the screen of
  the session with `herdr agent read`. The start banner shows the effort, for example "Sonnet 5.5 with low effort". The
  status line also shows it, for example "[Sonnet 5.5 low]".
- A new page of a ticket can give the form of a message. Then each other step of the new pages that sends that message
  links to that rule. Ask the plan to search each message form across all the new pages. The search follows
  [the doc-search rule](../shared/rules.md#docs).
- If a hint or a plan line asks to cut a part of a list sentence, it also gives the full new sentence. Otherwise the
  execute session can break the list.
- Another ticket can change a later step of the same numbered list. Then the plan puts its new text inside an existing
  step, so that the numbers of the steps do not change.
- If a rule limits a count of running task subagents, ask the plan in the first refine for a list. The list names each
  bullet that sets a count that a kept item must join. A requirement can add a free-slot condition to a start. Then ask
  the plan whether the slot that [the parent-hold rule](../orchestrator/pick-the-tickets.md#the-parent-hold-rule) keeps
  for that ticket counts as free for it. A kept slot is not free for another start.
- A new rule can search `origin/main` and only link to a bullet that fetches before a later read. The link does not
  cover the search. Ask the plan to put a `git fetch origin` in the new rule itself, right before the search. If a new
  rule gives an example search of the docs, ask the plan for the `origin/main` form at once. The fetch of the sentence
  before still applies. An example is `git grep -n '<words>' origin/main -- docs`. The search follows
  [the doc-search rule](../shared/rules.md#docs). A search of the files on disk can read another commit, as
  [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) says. The hint gives no exit codes of the example
  commands. They are out of scope.
- If a ticket adds a new kind of handoff, for example [a topic handoff](../shared/handoff.md#a-topic-handoff), ask the
  plan in the first refine for two things. First, the plan gives the session name of the new session. Second, it names
  the session that starts the new session.

## A ticket that moves or trims a doc

- If an issue renames a doc name or term, ask the plan to search current docs for each use. Ask it to name each hit and
  check whether Docs or Out of scope covers it. For a needed doc change, the Docs limit of this hint gives way to
  [the needed-doc-change rule](plan-review.md#the-issue-check). If a hit changes what the ticket must do, apply
  [the issue check](plan-review.md#the-issue-check).

- In the first refine, decide whether the ticket removes a rule. A removed rule includes a rule, step, case or duty that
  the ticket deletes or replaces. A move or rename alone does not count. Name each removed rule, and ask the plan to
  search for each pointer to each rule in [each tracked file with the extension `.md`](../shared/rules.md#changes). The
  plan chooses the search words, for example the rule name, anchor, first words or key words. The search follows
  [the doc-search rule](../shared/rules.md#docs), including its rule for text across wrapped lines.

  A pointer names, links to or depends on the removed rule. Text that tells a reader to follow the rule is also a
  pointer. The plan judges whether each hit is a pointer or a record. A record describes what a past ticket or session
  did and stays true after removal. The plan names each hit. It names each record as a record and leaves it unchanged.
  Within the scope form, it changes or links each pointer that is not a record so that the resulting text no longer
  points to the removed rule. A change or link applies only where Docs names the document and Out of scope does not
  exclude the change. For a needed doc change, follow [the needed-doc-change rule](plan-review.md#the-issue-check). If a
  hit changes what the ticket must do, follow [the issue check](plan-review.md#the-issue-check). Do not widen the
  issue's scope.

  Searching `skills/tasker/` counts as reading those files. Cover them only when
  [the installed-skill rule](../shared/rules.md#the-installed-skill) permits that read. Reviews then avoid finding
  pointers one loop at a time. No one measured this saving. Skills and prompt templates outside `docs/` can also contain
  rules that sessions follow. An example is the tracked file `.claude/skills/session-review/SKILL.md`.

- Each kept rule keeps its conditions and its definitions. When a rule moves from one doc to another, keep every fact of
  each moved sentence. In a ticket that moves text, ask the plan to keep each old sentence and to change only the words
  that point to a place. A reworded sentence can gain a fact. The one home of a merged rule covers each case of the old
  copies. If the [home](../shared/rules.md#code) of a merged fact uses a term that an old copy defined, ask the plan to
  move the definition to the home too. If a ticket gives a term its one home, ask the plan to search the docs for each
  other sentence that defines the same term. The search follows [the doc-search rule](../shared/rules.md#docs). Link to
  the home of the term, and do not define it again. For example, "fewer agents run than the limit" is a wrong definition
  of a free slot. A slot stays held until [Delete the job](../orchestrator/quota.md#delete-the-job) frees it, also after
  the turn of the task subagent ends.
- A code comment can name a doc heading. Search `src/` and `test/` for a heading before a rename.
- Write a gap that no code covers yet as a rule for the caller with "must", not as a claim that the code does it.
- If the issue calls a sentence a copy of a home ([the one-home rule](../shared/rules.md#code)), ask the plan to compare
  the words and the scope of the two. A sentence under a section with another scope is not a copy. A copy can also hold
  one more fact. Before the task subagent dismisses a finding because it contradicts the issue
  ([Review findings](review-findings.md#review-findings)), the task subagent makes sure that the claim of the issue is
  true.
- If a rule moves from a narrow heading to a section for the whole page, ask the plan to keep the words that gave the
  scope of the old heading. Otherwise the rule can read as false for the whole page.
- If a ticket turns the lead-in of a rule into a heading, ask the plan to read the first sentence of each rule again.
  After the change, a pronoun in that sentence can name nothing (#203).
- In a ticket that moves sections to another page, ask the plan to list each "this page" in the text that stays. The
  moved text is not the only place. The ticket changes each "this page" whose scope now covers a moved section.
- Ask the plan for a link on each name of a rule or a section that now lives on another page. The first use in each
  section gets the link. The links go in both directions: from the moved text and from the text that stays. A quoted
  name and a bare name both count. A search for the bare quote with no `[` before it finds each quoted name that has no
  link. The search follows [the doc-search rule](../shared/rules.md#docs). If a hint is about a form of text, for
  example quote marks, ask the plan to write each example of the hint in the exact form that the example describes.
- An example sentence can name a section of a file, for example the sample notice of
  [the notice rule](../shared/doc-reads.md#the-notice-rule). After the move of that section, the file name changes, and
  the section name stays.
- For the proof of a move, ask the plan to undo each expected link change with a `sed` pass. Run the pass on both the
  old text and the new text. A `sed` pass edits one line at a time. Prettier keeps each link on one line, so the pass
  still finds each link, as [the doc-search rule](../shared/rules.md#docs) says. But a changed link can move the line
  breaks of its paragraph. So compare the two outputs of the pass with `git diff --no-index --word-diff=porcelain`.
  Apart from the two header lines, a moved line break gives no line that starts with `-` or `+` in this diff. As a
  result, these lines show only the real differences. The task subagents of #322, #323 and #324 used this proof. The
  word diff `git diff --no-index --word-diff=porcelain` gives these exit codes. If it exits with 0 and prints nothing,
  the two outputs are the same, and the proof succeeds. A moved line break alone gives the exit code 1. If it exits with
  1 and prints a `diff --git` line, the lines that start with `-` or `+` decide, as the hint says. If no such line
  exists, the proof also succeeds. If it exits with 1 and prints no `diff --git` line, a path is wrong. Then the task
  subagent fixes the path and runs the diff again. Other exit codes are out of scope. A `sed -n` call with more than one
  range prints the lines in the order of the file, so it cannot reorder them. An `awk` step can reorder whole lines. If
  the move changes the order of the text, ask the plan to reorder the old text with an `awk` step before the word diff.
  The `awk` step moves whole lines. So if a moved sentence starts or ends inside a line, the plan first puts each
  sentence on its own line in both outputs. In bash, the word diff reads a process substitution (`<(...)`) as a path.
  The hint of [All tickets](#all-tickets) says that process substitution needs no file. `sh` (dash) gives a syntax error
  at `(`. With `<(...)`, a wrong input does not give the result "exits with 1 and prints no `diff --git` line" of this
  hint. A wrong input can give exit 0 and no output, or exit 1 with a `diff --git` line. Only the error of the command
  inside `<(...)` on stderr shows the wrong input. So before the word diff, ask the plan to make sure that each command
  inside `<(...)` succeeds. Examples are `test -f <file>` for a file and `git cat-file -e <rev>:<path>` for a revision.
- If a hint keeps an old list item as its own sentence, first make sure that no kept rule of the page already says the
  same thing. Otherwise the kept sentence repeats that rule.
- If a refine replaces repeated text with a pointer, the pointer names the thing, for example the reason or the rule,
  not "the same answer".

## A ticket that adds a doc of rules or hints

- If an older issue names a hint's target bullet, ask the plan to follow that exact direction. Otherwise ask the plan to
  choose the target from current doc text. For an older issue, a sentence marked "Context, not for the doc:" is not for
  the doc. A sentence of the hint with no such mark goes into the doc with the hint.

- If an issue requires a doc sentence, ask the plan to compare it with nearby rules. Ask it to remove a repeat or link
  to the rule's home.
- If a ticket adds a general rule, ask the plan to find narrower copies and related rules. Ask it to name each hit. For
  a copy in a doc that Docs names, check Out of scope. If Out of scope does not exclude the copy, ask the plan to link
  it to the new home. For a needed doc change, the Docs limit of this hint gives way to
  [the needed-doc-change rule](plan-review.md#the-issue-check). If a hit changes what the ticket must do, apply
  [the issue check](plan-review.md#the-issue-check).
- If a ticket adds a section, ask the plan to find every index that lists that doc's sections. Ask it to update each
  index that Docs names and Out of scope does not exclude. For a needed doc change, the Docs limit of this hint gives
  way to [the needed-doc-change rule](plan-review.md#the-issue-check). Ask it to name each other index it finds. If an
  unnamed or excluded index changes what the ticket must do, apply [the issue check](plan-review.md#the-issue-check).
- If a ticket adds or changes a search hint, ask the plan in the first refine to give that hint the scope form. A search
  hint is a hint that asks the plan to search the docs or the code and to act on each hit. The scope form limits each
  action on a hit to the scope of the issue. The search hint gets each part below that applies to it.

  In the scope form, the search hint asks the plan to name each hit. A search hint can also ask the plan to change or
  link a hit. Then the scope form limits that change or link to a hit in a doc that the Docs section of the issue names.
  Also, the Out of scope section of the issue does not exclude that hit. For a needed doc change, the Docs limit of the
  scope form gives way to [the needed-doc-change rule](plan-review.md#the-issue-check). If a hit changes what the ticket
  must do, the task subagent applies [the issue check](plan-review.md#the-issue-check).

  Also ask the plan to make sure that the search hint asks for no change of the scope of the issue. Words such as
  "update the Docs scope" and "keep each affected rule in scope" ask for such a change. Such words widen the scope of
  the issue, and the review finds them one loop at a time.

- Name the docs that already hold some of the rules or hints, because they draw duplication findings (#116).
- Ask the plan to make sure that the new page has no repeats, and that each example link points to a doc that its
  lead-in names. If a hint links to a rule to prevent a repeat, put the link on the sentence that the rule supports, not
  on the new fact.
- Before the task subagent asks the plan to extend a bullet, the plan chooses the target from current doc text. If an
  older issue names the target bullet, the task subagent follows that direction, as the hint that starts "If an older
  issue names a hint's target bullet" says. The task subagent runs `git blame --ignore-revs-file .git-blame-ignore-revs`
  on the target bullet at the root of its [task worktree](../shared/limits.md#the-own-worktree-rule). The reason: a
  plain `git blame` can show the wrap commit of #506, not the commit that wrote the line. The issue can put the bullets
  of earlier tickets out of scope (#169).
- A hint of an issue can use a banned word, for example "check" as a verb.
  [The self-check rule](../shared/rules.md#docs) of rules.md gives the self-check of each draft.
- If a hint of the issue starts with a rule that a doc already gives, ask the plan to state only the new fact. Then the
  old rule is only the source of an example, with a link. A link plus a restatement still counts as a copy.
- A hint that gives a read of a remote-tracking ref also gives the fetch before the read and the `--verify` of
  [the shared-clone rule](../shared/limits.md#the-shared-clone-rule). A hint about a value that changes later names the
  moment that it covers.
- If the issue asks for a link to a bullet, make sure that the target has an anchor. A bullet has no anchor, so the link
  goes to the section of the bullet.
- In the first refine of a ticket that adds hints, if the issue puts the doc of the rule of a hint out of scope, say
  that a move of the hint into that doc is out of scope.
- In a ticket that adds hints, if the issue says "the section that fits it", say "add no new section" in the first
  refine.
- If a hint uses a term that another doc defines, ask the plan for a link on the term, not a sentence that defines it
  again.
- If a hint asks the plan for one sentence that covers the facts of two bullets, ask the plan to choose its place. The
  plan uses current doc text.
