---
name: pane-owner-index
description: Load this document before a pane start or for shared pane owner rules of a role that this index serves.
---

# Pane owner

The spec planner, the ticket set planner that the spec planner starts and the ticket planning session are the pane
owners that the index serves. A later issue that adds a pane owner role adds that role to the index.

- The section [Terms](dev/question-pane/question-pane.md#terms) defines the pane owner and gives the message headers and
  acknowledgments.
- The section [Start](dev/question-pane/question-pane.md#start) gives the rules for a pane start and the time of the
  index read.
- The section [The question file](dev/question-pane/question-pane.md#the-question-file) gives the rules for question
  records.
- The section [The issue title and body check](dev/question-pane/question-pane.md#the-issue-title-and-body-check) gives
  the rules for issue claims in a question.
- The section [The question session](dev/question-pane/question-pane.md#the-question-session) gives the rules for the
  first reply to the user.
- The section [The commands in the first reply](dev/question-pane/question-pane.md#the-commands-in-the-first-reply)
  gives the rules for commands and approval information.
- The section [The shown edit](dev/question-pane/question-pane.md#the-shown-edit) gives the rules for the presentation
  of a planned edit.
- The section [The prompts](dev/question-pane/question-pane.md#the-prompts) gives the rules for the values and reads of
  pane prompts.
- The section [Send a decision](dev/question-pane/question-pane.md#send-a-decision) gives the form of a decision message
  and the limits of its approval.
- The section [The pane owner handles a decision](dev/question-pane/question-pane.md#the-pane-owner-handles-a-decision)
  gives the rules for the acceptance and handling of decisions.
- The section [The actor of each write action](dev/question-pane/question-pane.md#the-actor-of-each-write-action) gives
  the rules for the actor of each write or request.
- The section [The rounds before the close](dev/question-pane/question-pane.md#the-rounds-before-the-close) gives the
  rules for close requests and reports of rounds.
- The section [Close and continue](dev/question-pane/question-pane.md#close-and-continue) gives the rules for a pane
  close and reuse.
- The section [State table](dev/question-pane/question-pane.md#state-table) gives the outcomes of pane steps and
  failures.
- The section [The form of a message](dev/shared/items.md#the-form-of-a-message) gives the message form.
- The section [The terms of the questions](dev/shared/items.md#the-terms-of-the-questions) gives the question states.
- The section [The answer](dev/shared/items.md#the-answer) gives the rules for delivery of answers and unclear answers.
- [Session-review rounds](dev/shared/session-review-rounds.md) gives the shared rules for review rounds.
- The section [A decision of the user](dev/shared/working-with-the-user.md#a-decision-of-the-user) gives the shared
  decision rules.
- The section [The tool-block rule](dev/shared/tasker-commands.md#the-tool-block-rule) gives the rules for denied tool
  calls.
- The section [A denied command](dev/shared/tasker-commands.md#a-denied-command) gives the rules for the handling and
  report of a denial.
- The section [The report chain](dev/orchestrator/permissions.md#the-report-chain) gives the path of denial reports
  through the starters.
- The section [Steps](../.claude/skills/session-review/SKILL.md#steps) gives the rule for new open questions of a review
  in step 7(d).
- [The glossary](dev/shared/GLOSSARY.md) gives the terms pane owner and own name.
- The section [The items of a handoff file](dev/shared/handoff.md#the-items-of-a-handoff-file) gives the rule for the
  role index in a handoff prompt.
- [Pane proposal files](dev/shared/pane-proposals.md) gives the rule for each pane proposal and the start, handoff and
  end steps.
