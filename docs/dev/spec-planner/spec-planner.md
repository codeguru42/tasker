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
[The spec planner's questions](../shared/working-with-the-user.md#the-spec-planners-questions) for your tab. Use the
[ticket set result receive rule](../planner.md#the-ticket-set-planner) for the spec planner's original item and items
assigned in a ticket set planner's own pane.

## Artifacts

Keep the working spec in `spec/` next to `drafts/` and `proposals/` in your spec planner folder. Save each exact user
decision and its source in `<milestone folder>/decisions/<question id>-<decision reference>.md`. Pane decisions use
`pane-d<n>` references, and tab decisions use `tab-<n>` references. Follow
[the question file rule](../question-pane/question-pane.md#the-question-file) to assign each reference. Keep all other
artifacts you make in your spec planner folder under `dataRoot`. If the user gives you a resource outside `dataRoot`,
read it only as input. Write nothing to that resource.

## Milestones

Do not look up, create, or change a milestone.
