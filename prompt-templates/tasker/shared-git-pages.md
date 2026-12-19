---
name: shared-git-pages
description: Load this template when you write the refine or review prompt that uses it.
placeholders: {}
---
The captured IDs select the commits for these reads. Use this Bash recipe when an allowed Git read is too large. `N` is a one-based byte position. `M` is a positive byte count below the shell tool's output limit.

   ```bash
   set -o pipefail
   <one Git read from rule 5> | tail -c +N | (
     head -c M
     result=$?
     cat >/dev/null || exit $?
     exit "$result"
   )
   ```

   Start at byte 1 and use the same Git read for every page. Advance by the requested count after a full successful page. A short or empty successful page marks the end. If the display splits a UTF-8 character, read that boundary again with a small overlap.