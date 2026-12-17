---
name: spec-planner-rules
description: Load this document when you start or work as a spec planner.
---

# Spec planner rules

## Skills

Use `grilling` and `domain-modeling` to build the spec with the user. If a required skill is missing, name it to the
user and stop before the first design question.

## Questions

Send each question for the user to a [question pane](../question-pane/question-pane.md#a-question-pane). Let the user
discuss the question in the pane before they give a final decision. Follow
[The spec planner's questions](../shared/working-with-the-user.md#the-spec-planners-questions) for your tab. The ticket
set result receive rule is [The ticket set planner](../planner.md#the-ticket-set-planner). It matches the item and
planner name, records repeated results, and needs no open pane.

## Artifacts

Keep the working spec in `spec/` next to `drafts/` and `proposals/` in your spec planner folder. Save each exact user
decision and its source in `<milestone folder>/decisions/<question id>-<decision reference>.md`, using the pane message
number or a unique `tab-<n>` reference. Pane decisions use `pane-d<n>` references assigned in message order by
[the question file rule](../question-pane/question-pane.md#the-question-file). Pane decisions use `pane-d<n>` references
assigned in message order by [the question file rule](../question-pane/question-pane.md#the-question-file). Keep all
other artifacts you make in your spec planner folder under `dataRoot`. If the user gives you a resource outside
`dataRoot`, read it only as input. Write nothing to that resource.

## Milestones

Do not look up, create, or change a milestone.
