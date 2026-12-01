# Issue and comment text

This page gives the shared rules for issue titles, issue bodies and comments. It covers new issues, edits to open issues
and comments. Each session that writes this text follows these rules.

## Rule 1: Use Simple Technical English

On November 25, 2026, the user said: “Use simple technical English.” Apply the normal mode of the `simple-english` skill
to every issue title, issue body and comment. Follow the full self-check in [Docs](shared/rules.md#docs). That section
holds the repository-wide rule.

## Rule 2: Give requirements, not implementation details

On November 25, 2026, the user said: “Give requirements, not implementation details.” This rule applies to issue titles,
issue bodies and every comment, except the two record comments below. It reduces details in issue and comment text. The
plan chooses how and where to make the change.

An issue gives the behavior, the acceptance cases and the facts that the work rests on. Behavior is what a user, a
session or another ticket can observe. Examples include a command, its output and exit code, a configuration key and a
stored form. An acceptance case is required content. An issue can give the purpose of a requirement. It gives no account
of where the requirement came from.

A fact that the work changes or needs for its result is a requirement. A statement about an existing fact is a claim,
and [the issue check](task-subagent/plan-review.md#the-issue-check) tests it. For example, the current default branch is
a claim. A request to change the default branch is a requirement. A measure of an outside tool is a requirement. It
gives the command, tool version, date and output. The issue check also tests that measure as a claim.

Implementation describes how code or documents produce the required result. Internal functions, mocks, test setup and
the place or wording of a document edit are implementation details. Exact text or code form is a requirement when that
form itself is required, such as a term, a user quote or output text. The planner judges this case. A plan follows exact
details in an older issue.

## Record comments

The two record comments are comments that open with one of these exact headings:

- `## Decisions made during implementation`, under [Run one ticket](task-subagent/run-one-ticket.md#run-one-ticket).
- `## Parked task`, under [Pick the tickets](orchestrator/pick-the-tickets.md#pick-the-tickets).

Rule 1 still applies to both. Each follows its own procedure. Rule 2 does not apply to them. Every other comment follows
both rules.

## Write requirements and facts in comments

Apply Rule 2 to comments with the same meaning as issues. A correction to a closed issue identifies the wrong text and
states the right fact. A recurrence comment gives the required facts of the new case. A change-of-scope comment gives
the changed scope facts. A design-gap comment gives the gap and answer as requirements and facts. Each can name an
applicable rule.

A recurrence comment puts `<!-- tasker:recurrence -->` as its entire first line before review or approval. The line has
no other text or spaces, and no blank line comes before it. A mark on a later line does not meet this rule.

An open-question note gives the changed fact, the question and the possible answers while the decision is open. It does
not present an answer as decided. These comments do not direct a document edit to a specific place or prescribe its
wording, unless that wording is itself a requirement. The plan chooses the location and wording of a document edit.

## Name affected documents

The Docs section of an issue names every affected document and the rule or fact that changes there. It does not need to
quote the old passage or name its location.
