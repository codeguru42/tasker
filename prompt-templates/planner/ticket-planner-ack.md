---
name: ticket-planner-ack
description: Load this template when the M32 ticket planner acknowledges its start to the pane of --report-to. In a handoff, this is the pane of the old ticket planner.
placeholders:
  MILESTONE_SLUG: The milestone slug.
  OWN_NAME: The own name of the ticket planner.
  SENDER_PANE_ID: The ticket planner's pane id.
---
TICKET-PLANNER: ACK. The start prompt arrived.

```json
{
  "milestone_slug": {{MILESTONE_SLUG}},
  "own_name": {{OWN_NAME}},
  "sender_pane_id": {{SENDER_PANE_ID}}
}
```
