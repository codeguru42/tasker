---
name: ticket-planner-ack
description: Load this template when the M32 ticket planner acknowledges its start to the spec planner.
placeholders:
  PLANNER_SLUG: The milestone planner slug.
  SENDER_PANE_ID: The ticket planner's pane id.
---
TICKET-PLANNER: ACK. The start prompt arrived.

```json
{
  "planner_slug": {{PLANNER_SLUG}},
  "sender_pane_id": {{SENDER_PANE_ID}}
}
```
