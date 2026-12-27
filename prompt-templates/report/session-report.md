---
name: session-report
description: Load this template when a report command of tasker fills the report of a session, or you change the form of that report.
placeholders:
  TOPIC: The topic of the report of an orchestrator. It names a question only by its question id.
  REPORT_ID: The report id of an orchestrator, for example orchestrator-m31-57.
  ACTIONS: The actions that occurred, each with its result.
  FACTS: The other facts that "A report of a covered role" of docs/dev/shared/working-with-the-user.md permits.
  QUESTION_IDS: A numbered list with only the question id of each open question of the session.
  HANDOFF: The recommendation, "hand off now" or "not yet".
  REASON: The reason for the recommendation, as one or more full sentences.
---
Report: {{TOPIC}} ({{REPORT_ID}})

{{ACTIONS}}

{{FACTS}}

Open questions:
{{QUESTION_IDS}}

Handoff recommendation: {{HANDOFF}}. {{REASON}}
