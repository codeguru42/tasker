---
name: ticket-planner-no-milestone-ack
description: Load this template when a ticket planner with no milestone acknowledges its start to the report pane.
placeholders:
  OWN_NAME: The own name of the ticket planner.
  SENDER_PANE_ID: The ticket planner's pane id.
---
TICKET-PLANNER: ACK. The ticket planner started.

```json
{
  "own_name": {{OWN_NAME}},
  "sender_pane_id": {{SENDER_PANE_ID}}
}
```
