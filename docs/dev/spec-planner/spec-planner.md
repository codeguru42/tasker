---
name: spec-planner-rules
description: Load this document when you start or work as a spec planner.
---

# Spec planner rules

## Role identity

For every start path, take the repo key and planner slug from the start prompt. Use the prompt’s planner number and
folder for workspace operations. If the current session takes its start prompt from a `planner` request, follow the Own
name entry in the [glossary](../shared/GLOSSARY.md). Keep `spec-planner-<planner_slug>` as its name for spec planner
role work, even when the current session has another name.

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

## The end of the work

The work ends at a handoff when no session will continue the work or any part of it after that handoff. Decide at each
handoff whether the work ends.

A [topic handoff](../shared/handoff.md#a-topic-handoff) moves one topic to a new session. The old session keeps its
other work. If any session will continue this work after the handoff, skip End.

If no session will continue this work after the handoff, record its end. Read `initial_name` and `repo_key` from your
first prompt. Run this command:

```sh
tasker plan-spec end <initial name> --repo <key>
```

The next start resumes the same planner when no end record exists. After an end record, the next start creates the next
planner number.

## Milestones

Do not look up, create, or change a milestone.
