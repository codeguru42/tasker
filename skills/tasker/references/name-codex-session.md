---
name: name-codex-session
description: Load this reference when a new Codex session gives itself its own name with tasker.
---

## `tasker name-codex-session`

Codex has no start flag for the name of a session. A new Codex session runs this command in its own shell to give itself
its own name. Only this shell has the environment variable `CODEX_THREAD_ID`, which holds the Codex ID of the session.
The Codex ID is the ID that Codex makes for a session. The command needs no task and changes no task.

```text
tasker name-codex-session <own name> [--session-id <id>]
```

```sh
tasker name-codex-session spec-planner-m32 --session-id 5d1c7a90-3f1e-4b57-8c55-2a6f7a0d9b11
```

`--session-id` takes the session ID that tasker made for the start. A question session gives no `--session-id`, because
it has no row in the role database. A ticket set planner before its final name also has no row, so it gives no
`--session-id`.

The command does these steps:

1. It reads the Codex ID from `CODEX_THREAD_ID`.
2. It starts `codex app-server`, sets the name and reads the session back. It makes sure that Codex gives the same Codex
   ID and exactly the own name.
3. With `--session-id`, it stores the Codex ID in the row of the session in the role database.

Exit code 0 proves the name. The output has two lines:

```text
name: spec-planner-m32
codex id: 019b2c11-7a52-7e10-9a3c-5f0d1e2b3c4d
```

A second run with the same values is safe. It gives the same name, the same row and the same output.

### Errors of the name

After each of these errors, the command exits with code 1 and stores nothing. The name has no proof.

| Error                                                                  | Cause                                                                       |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `the own name is empty or blank`                                       | The argument has no text.                                                   |
| `CODEX_THREAD_ID is missing or blank`                                  | The command does not run in the shell of a Codex session.                   |
| `codex is not installed: codex was not found on PATH`                  | The shell does not find the program `codex`.                                |
| `codex app-server: <method> failed: <message>`                         | The app server gives an error, ends early or gives no answer in 30 seconds. |
| `Codex gives the name "<name>" for the session <id>, not "<own name>"` | The read gives another name.                                                |
| `Codex gives the session "<id>", not "<id>"`                           | The read gives another session.                                             |

### A failed store

If step 3 fails, the command exits with code 1. It prints the error and then this line:

```text
The name is set and proved. The Codex ID is not stored. If the sandbox of Codex blocked the store, run this command again through the automatic review. If not, or if it fails again, tell the user this error and go on with the start.
```

This error does not stop the session. If the sandbox of Codex blocked the store, the session runs the same command again
through the automatic review. After a failure with another reason, or a failure after this review, the session tells the
user the error. Then it goes on with its start.
[The name step](../../../docs/sessions.md#the-name-step-of-a-codex-session) gives the rules.

The command gives this result for a session ID that is not the ID of a Codex session, and for a session that already has
another Codex ID. A missing role database and an error in the configuration file also give it. The command makes no role
database.
