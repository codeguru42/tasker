---
name: shared-rules
description: Load this document when you change repo rules or write tracked text.
---

# Rules of the repo

This page gives the rules for each change to this repo and for all text that an assistant session writes.
[Code conventions](../code/code-conventions.md) gives the details of the layout, the steps to add a command, the
imports, the zod facts and the tests.

## Changes

- The tracked-change rule: each change of a tracked file goes through an issue. A tracked file is a file that git tracks
  in this repo, for example a doc, a file under `src/` or `.claude/settings.json`. The rule does not say who makes the
  commit of a change. On 2026-11-04, about the commit of the key of #756 to `.claude/settings.json`, the user said: "I
  mean that a change to a tracked file requires an issue". A change of a tracked file that the user asks for in a
  question pane goes to its issue planner as a request for a new issue, as
  [The question session](../question-pane/question-pane.md#the-question-session) says.
- The consistency rule: each issue change leaves no inconsistency among tracked Markdown files. For this rule, a tracked
  Markdown file is a `.md` file that git tracks in this repo. An inconsistency is a disagreement between two places, for
  example contradictory rules, stale descriptions, different names for one thing, or different counts of one set. A
  change leaves every tracked Markdown file in agreement with each rule or fact that it adds or changes. No tracked
  Markdown file still states, or relies on, a removed rule or fact. The same change updates another file when its
  sentence becomes false or inconsistent. It also removes old inconsistencies between a sentence in a file changed for
  the ticket's work and another tracked Markdown file. A file changed only to remove an old inconsistency does not
  expand the search to its other old inconsistencies. Old inconsistencies between two otherwise unchanged files stay
  outside the ticket's scope because comparing every pair takes too much work. This rule covers every tracked Markdown
  file because repository skills and prompt templates also state rules that sessions follow. A conflict there can
  mislead a session just as a conflict between docs can. The user asked for the entire set of documents, so the rule
  includes those files. The drafting session searches as
  [the issue search rule](../issue-subagents.md#the-body-of-an-issue) says.
  [The issue check](../task-subagent/plan-review.md#the-issue-check) covers omitted files and Docs items that say a file
  stays. The one-home rule remains in [Code](#code); this rule does not change the prompt exception there. Inconsistent
  rules can make a session follow one rule and break another. The body of #1008 said on 2026-11-21:

  > An additional rule: every change made by an issue must leave the entire set of documents in a self-consistent state.
  > Therefore, any change that #1008 that leaves a contradiction or inconsistency must be avoided.

  The body of #1008 also said:

  > so if I understand correctly, #1008 changes one document in a way that disagrees or even contradicts another
  > document. If so then yes, they should both change to stay in agreement. Better yet, the documents should be
  > refactored so that a fact is only stated in one place.

## Check

`npm run check` must pass before a change is complete.

- Before each commit, run `npm run format` and `npm run lint:fix`. Then run `npm run check`. Commit only the result. A
  `test:` commit must also pass the format check and the lint (see [Commits](#commits) for its failing tests).
  `tasker task verify` runs `npm run check`, so a format or lint problem fails it before any review.
- Run a tool of the repo through a script of `package.json`, not with `npx`. The tools are dev dependencies, so a script
  can call them by name. If a step needs a tool that has no script, add one.

## Tests

- Write the test first. Commit the failing test, then the code that makes it pass.
- Put shared test helpers in `test/helpers/`. Any change can add one. A helper goes in the file of its kind, and a new
  kind gets a new file. Do not copy a helper into a test file.
- A change can edit an existing helper to fix a bug or to make it useful in more places. It must not break the code that
  uses the helper.
- Tests must cover the behavior of each helper that other code uses. As a result, a change to a helper that breaks that
  code makes a test fail.
- The code in `src/` can have its own helpers, separate from the test helpers. `src/` must not import from `test/`, and
  the files in `test/helpers/` must hold no code that `src/` uses.
- Code in `src/` and in `test/` must call an existing helper for the job of that helper, not repeat its steps. When two
  or more places repeat the same steps and no helper exists, add one helper and call it from each place. A place repeats
  a helper only when it repeats all the steps of the helper. A place that already holds the input of a later step, for
  example an open store, and does only that step, keeps its own call. There, a call of the helper does the earlier steps
  again.
- The expected-value exception to the helper rule above: a test helper that computes the expected value of a test
  without the code under test is not a copy of a helper of `src/`. If the test calls the helper of `src/`, a bug there
  changes the expected value and the real value in the same way. Then the test passes.
- Give each function under test one call helper in the outer scope of its test file. Each test calls the function
  through it. If more than one test file needs the same call helper, put it in `test/helpers/`, as the rule on shared
  helpers says.
- A test of a failure path proves that the failure happened, for example with a side effect or a count of the calls. A
  test that only checks that no error was thrown does not prove it.

## Code

These rules apply to the code in `src/` and in `test/`. The one-home rule also applies to the docs.

- The one-home rule: each rule and each fact has at most one home in the code and at most one home in the docs. Other
  places call the code or link to the doc. A change that moves a rule removes each old copy, also a sentence in a doc
  that states the same rule in other words. For the steps of the code, see the helper rule in [Tests](#tests).
- A check of input reports all its problems in one run, not only the first one. A check that needs a valid shape can
  wait until the check of the shape passes. [code-conventions.md](../code/code-conventions.md#zod) gives the zod facts
  for both kinds of check.
- Each path in the data root that the code in `src/` uses comes from `src/store/layout.ts`. No other file in `src/`
  builds a data-root path. A test can build its expected path itself, as the expected-value exception in [Tests](#tests)
  allows.
- Do not keep dead code: no unused return value, no unused export and no check that cannot fail. When a change removes
  the last caller of a function in `src/`, the same change also removes that function. A call from a test does not count
  as a caller. This does not apply when the function implements an interface, for example a method of a provider or of a
  store interface. It also does not apply when an open issue names the function, or the step that it does, as work for a
  later ticket. The rule covers only a function that lost its callers in the same change. A function that a change adds
  for a later ticket stays, also as an unused export. An example is the shared result step of #101, which #92 called
  first.
- A general helper keeps its promise for each input that its type accepts, not only for the inputs that its callers send
  today.
- If an error of tasker names a next step, that step works in each run that gives the error. If some runs need another
  step, the error names the step of each kind of run. If a run has no such step, the error names no step for it. A run
  that breaks a documented contract, for example [the own-worktree rule](limits.md#the-own-worktree-rule), is outside
  this rule. If tasker finds such a break, the error points toward the fix, and tasker leaves the fix to the user. On
  #233, the user asked: "Why are we giving a path that might not work?"
- A name says what its members have in common, not how many members it has. This rule covers the name of a constant, a
  type or a helper. Do not put a count in a name, for example "both", "two" or "all three", because a later ticket can
  make it false. For example, the constant `BOTH_PAUSES` in `src/tasks/resume.ts` had the members `quota_blocked` and
  `interrupted`, and #98 renamed it to `PAUSES` when it added `awaiting_quota_approval`.
- A check can skip a thing because a process works under the folder that the check scans, for example the clone. Then
  the check makes two tests. The first test makes sure that the working folder of the process is inside that folder or
  the same as it. The second test makes sure that the thing is inside the working folder of the process or the same as
  it. A process with its working folder above the folder that the check scans causes no skip. An example is the skip for
  a git process of the stale-lock check, in [Stale lock files](../code/version-control.md#stale-lock-files).

A case is one kind of input that a function serves. Examples are a role of an assistant run, a provider id and a kind of
task.

- When the cases of a function differ only in data, one shared function serves all of them. The data is, for example, a
  table or an object with one entry for each case. A check of the case that only picks the entry of the data is allowed.
- When the cases differ in code, each case gets its own function. An `if` or a `switch` on the case that runs other
  steps is a difference in code. Steps that only some cases do are also a difference in code.
- Separate functions share code only where the steps are truly the same. Find the shared steps during the work, when two
  functions show them. Do not build a shared core at the start. Then the helper rule in [Tests](#tests) applies to the
  steps.
- These rules do not split a function only because its cases differ in values, for example a limit, a message or a
  model. Such values are data.

## Commits

- Each commit subject starts with a conventional prefix.
- The commit subject of a failing test is `test: <subject>`.
- The commit that makes the test pass uses the same commit subject with `feat:` or `fix:`.
- A docs change uses `docs:`.
- A change with no new behavior uses `refactor:`.
- Write each commit subject in the imperative, with a capital letter after the prefix.
- An implementation commit is a commit with the prefix `feat:`, `fix:` or `refactor:`.
- Each implementation commit passes `npm run check`.
- A `test:` commit can fail `npm run check`, but only for one reason: the new tests of that commit fail, because the
  behavior that the next commit adds is missing. All other tests pass.
- These rules are the goal for each commit on the branch when the work lands. They also apply after a rebase onto a
  newer base branch. A rebase can break a commit under the tip of the branch, also when the tip passes.
- A `docs:` commit has no rule for `npm run check`. Before a `docs:` commit, the session still runs `npm run check`, as
  [Check](#check) says. Only step 8 of [the commit check](../task-subagent/verify-failures.md#the-commit-check) runs it
  on a `docs:` commit, and only at the tip of the task branch.
- tasker does not check these rules. A task subagent checks each commit only after a failed `tasker task verify`. When
  `tasker task verify` passes, nobody checks the commits under the tip. The steps are in
  [The broken-commit steps](../task-subagent/verify-failures.md#the-broken-commit-steps).

## Docs

- The code is the source of truth. A doc does not repeat what the code does. Examples are the signatures, arguments,
  flags, return values and steps of a function. A doc can name a function, file, helper, type or table column to say
  where a change goes. The steps to add a provider in [code-conventions.md](../code/code-conventions.md) are an example.
- A rule in a doc can name the file or folder that it applies to. A doc still does not list the functions, helpers or
  types of a file. A plain list of the files of a folder is not allowed either. A list that gives the purpose of each
  folder or file that it names is allowed.
- The docs give only what the code cannot show. They give the purpose of a part, the reasons for a design and the rules
  that apply across files. They also give the limits, and the rules and reasons that rest on an outside tool, for
  example a git behavior that a flag guards against. They give no measured result, as the next bullet says. A user does
  not read the code. As a result, the user docs (`README.md`, `docs/config.md`, `skills/tasker/SKILL.md` and
  `skills/tasker/references/`) describe the behavior that a user sees, for example the commands, the flags and the
  configuration.
- A tracked doc holds no measured fact. A measured fact goes in an issue, where it supports a rule. A measured fact is
  the record of a run, also with no date and no tool version. For example, the record gives a command with its output,
  or a count that a run found. These texts are no measured fact:
  - A rule that states how a command behaves, with no report of a run.
  - A dated case of a session that reports no run, no count and no output.
  - A tool version that code reads as a form.
  - A user quote or a user decision, with its date.
  - A statement that no one measured a thing.
- Update the docs in the same change as the code.
- The section-split rule covers each tracked Markdown file. A tracked Markdown file is a Markdown file that git tracks
  in this repo. This set includes files under `prompt-templates/`, `skills/` and `.claude/skills/`. The set covers the
  files with the links and the file with the heading.

  Links from several other tracked Markdown files to the same heading are a reason to consider a split. A split moves
  the section under that heading into its own tracked Markdown file. Only links with an anchor count, for example
  `limits.md#the-failure-rule`. A reference by heading text without a link does not count. This rule sets no fixed count
  of links and requires no split.

  The case is strongest when each file with such a link uses only that section and no other part of the file that holds
  the section.

  Whether a split is worth it is a judgment, open on purpose. The session that drafts a change of a tracked Markdown
  file makes it in these cases:

  - Its change adds a link to a heading of another tracked Markdown file.
  - It finds several such links to one heading in the tracked Markdown files that it reads for its change.

  The session judges only from links that it sees in files that it reads for its change. This rule asks for no new
  search. It changes no read gate of [The installed skill](#the-installed-skill) and no list of
  [the allowed commands](../orchestrator/allowed-commands.md).

  In a ticket, the task subagent makes the judgment. The sessions that tasker starts for plan and execute have no path
  for a new issue. If the session judges that a split is worth it, it asks for an issue through its existing path.

  The judgment never stops a ticket, widens its scope or changes a file. A split changes tracked files, so it goes
  through an issue under [the tracked-change rule](#changes).

  The reason follows from [A link in a doc](doc-reads.md#a-link-in-a-doc), [The old read](doc-reads.md#the-old-read) and
  [Step 2: read each doc with the Read tool](doc-reads.md#step-2-read-each-doc-with-the-read-tool). A reader that
  follows a link to one section still reads the whole file. A split lets that reader read only the part that it uses.

  A split follows the bullet that starts "A ticket that renames a doc" in
  [The blocked-by links](../issue-subagents.md#the-blocked-by-links). For a new file under `docs/`, see the bullet that
  starts "To add a topic" in [AGENTS.md](#agentsmd).

  On 2026-11-22, the user said: "When we find multiple links to a header from different docs, we should consider
  splitting it to its own doc. Especially when sources with the links only refer to that part of the document and don't
  use any of the rest." In this quote, "header" means a heading of a tracked Markdown file.

- Put a new command in the index `skills/tasker/SKILL.md`, in the reference file of its phase under
  `skills/tasker/references/`, and in the `--help` output.
- Each session writes all its text with the simple-english skill. A session is an assistant session, for example the
  orchestrator, a task subagent or the planner. The skill holds the rules of the text, for example the banned words and
  the sentence limits. The text includes the docs and the text on GitHub: titles, bodies, comments, milestone
  descriptions and project field text. Examples are the comment of step 11 of
  [Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket) and the body of an issue. It also includes the
  title and the description of a pull request. It also includes the replies to the user, the reports and messages
  between sessions, and the feedback texts of `tasker task refine` and `tasker task review <issue> "<feedback>"`. This
  rule does not apply to the sessions that tasker starts for plan, execute and review, except for the docs that they
  write.

  The self-check rule: before a session of this bullet posts text on GitHub, it runs the self-check of the
  simple-english skill over that text. The text is each kind of text on GitHub that this bullet lists, for example a
  comment or a milestone description. The self-check runs over the final text of the post, the text that the post
  command sends. If the text changes after the self-check, the session runs the self-check again over the changed text
  before the post. The self-check is the full self-check of the simple-english skill, with all its steps, and this rule
  copies none of them.

  The session fixes each hit before its next step, the post or the show of a draft. The rule does not depend on a draft
  that the session shows to the user, for example for a task subagent that posts a comment. A session that shows a draft
  to the user also runs the self-check before it shows the draft. An
  [issue-post subagent](../issue-post.md#the-issue-post-subagent) posts a draft file or an approved comment text word
  for word. It also posts the comment of [the close of a dropped ticket](../planner.md#the-close-of-a-dropped-ticket)
  word for word. The self-check of the session that wrote that text covers the post. A session that writes only a part
  of a text runs the self-check over that part, and the rest stays as it was.

  The reason: GitHub keeps the history of each edit of a comment, so a fix after the post leaves the flagged text in
  that history.

- Each session writes "task subagent" for the session that [docs/dev/shared/GLOSSARY.md](GLOSSARY.md) defines as a task
  subagent, also where the text of an issue says "agent".
- The memory rule: no session writes memory. A session makes no new memory note and adds no text to a memory note. A
  step of the docs can still tell a session to delete a memory note or its lines. This rule wins over each memory
  instruction of the system prompt of the session. On a request of the user to write memory, the session makes a
  proposal, as step 6 of `/session-review` says. If the content belongs in no tracked doc, the session tells the user so
  in its reply.

  The rule does not ban a write of a file of the [orchestrator folder](limits.md#the-orchestrator-folder), because such
  a file is not memory, as [docs/orchestrator.md](../../orchestrator.md) says.

  [docs/orchestrator.md](../../orchestrator.md) defines memory.
  [What goes in a ticket](../planner.md#what-goes-in-a-ticket) of planner.md says where each new rule, fact or
  preference goes, and why. Step 2 and step 5 (f) of
  [`/session-review`](../../../.claude/skills/session-review/SKILL.md) say what happens to a note that the user keeps
  out of the repo on purpose.

- The outside-document rule: a tracked doc names no document outside the repo as the source of a rule or a fact. A
  document outside the repo is a document that is not in the repo and not on GitHub. A file that a step of a doc reads,
  writes, installs or configures is not such a source. A public web page of an outside service is not such a source
  either.

  If a change of a tracked doc needs such a document, the session first asks the user whether to copy it into the repo.
  If the user says yes, the change adds the copy to the repo. Then the proposal or the issue of the change holds the
  full text of the copy. Otherwise, the change names no document outside the repo. The reason: the work on this repo
  must continue on any machine. Also, the plan session of a ticket sees only the issue and the repo.

- The short-exception rule: a tracked doc holds no short exception. A short exception is a decision of the user that
  ends soon and that makes an exception to a rule, for example "M26 lands first". A rule or a hint can still name an
  issue or a milestone as evidence or as a reason. The reason: such an exception soon becomes wrong. A short exception
  stays in a message to the user, in the word of the user or in an open issue that it is about. A
  [handoff file](handoff.md#the-items-of-a-handoff-file) carries it as a decision of the user that still applies.

  Whether an exception ends soon is a judgment, open on purpose. The session that drafts the doc change makes it. For a
  short exception, this rule wins over two bullets of [What goes in a ticket](../planner.md#what-goes-in-a-ticket) in
  planner.md. Those bullets start "If the user states a design fact or a rule" and "The work on this repo must continue
  on any machine".

  On 2026-10-31, on a draft of a landing-order rule, the user said: "Tracked rules should not generally name a specific
  issue. Rule overrides such as "M26 lands first" don't need to be in tracked documents." The same day, the user
  narrowed the rule: "Issue references for evidence or reasoning is fine. The case that this ticket covers arose from a
  milestone that was closing shortly, so its execption was quickly invalidated and didn't need a permanent place in a
  tracked doc." In the second quote, "this ticket" means that draft.

- When a doc gives a path in the home folder, write it as `$HOME/...`. Do not write it as `~/...` or as an absolute path
  such as `/home/<user>/...`.
- Prettier wraps the prose of each Markdown file that it formats at 120 characters (`proseWrap` "always" in
  `.prettierrc.json`). A reader then reads no long prose lines. Prettier does not change a table, a code block or the
  front matter. A long code span does not break, so its line can stay over 120 characters. `.prettierignore` keeps the
  files under `.claude/` out.
- The doc-search rule: a search for words of a doc, for example with `git grep`, matches one line, and a sentence can
  span two lines. So the search uses a short part that fits on one line, and then reads the hit. Each place that names a
  search of doc words links to this bullet. A short part of two or more words can still span two lines. Then the search
  joins the lines of a file. Between two words, the pattern takes ` +` in place of one space. In a list item, the join
  puts the indent of the next line between the words. The search runs `tr '\n' ' ' < FILE | grep -o -E '<pattern>'` on
  each file. The joined text has no line numbers. So the search finds the line break of a hit. It searches for each word
  of the hit at the end of a line and shows the next line too, for example `git grep -n -A1 -E 'index$'`. The right hit
  is the line whose next line starts with the next word of the hit.

## The installed skill

- Each assistant session never reads the files of `skills/tasker/` as instructions, also a session that tasker starts
  for plan, execute or review.
- The instructions for tasker come from the installed skill. The installed skill is the copy that
  `tasker install-skills` of the installed tasker put in a folder of `skillsDirs`. The assistant loads it by itself.
- A session reads the files of `skills/tasker/` only for a task that changes them or to find text that a change makes
  false or inconsistent. The [consistency rule](#changes) permits that search because the session must find each tracked
  Markdown file that its change makes inconsistent.
- This rule wins over "the files of the repo" in the bullet of the sources of the task subagent in the Limits list of
  [docs/dev/shared/limits.md](limits.md#limits).

The reasons: the skill of the repo describes the tasker that this repo builds. That tasker can differ from the installed
tasker. A raw read of the skill also shows the placeholder line instead of the command line of the user.

A skill in `.claude/skills/` is a skill for the work on this repo. A session runs it as instructions. The reason: the
skill is about the work on the repo, not about tasker, so tasker does not ship it.

## AGENTS.md

- `AGENTS.md` is an index. Each entry is a short description plus a link to the file that has the details.
- `AGENTS.md` indexes the docs for the development of tasker. It does not explain how to use tasker, so an index entry
  need not list each command or each section of its file.
- The only rule text in `AGENTS.md` is its read rule, which says which docs a session reads at its start and after it.
  The reason: each session reads `AGENTS.md` before any other doc.
- To add a topic, put its details in its own file under `docs/`, in the folder that
  [the doc layout](../doc-layout.md#a-new-doc) gives. Then add one entry to `AGENTS.md`.
- `CLAUDE.md` has one line, `@AGENTS.md`, and nothing else.
