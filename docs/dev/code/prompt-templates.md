---
name: prompt-templates
description: Load this document when you add, change, read or check a prompt template file in prompt-templates/, or when you move a prompt from the code into a template.
---

# The prompt templates

A prompt template is a file that holds the words of one prompt or of one report of a session. This page gives the rules
of these files and the code that reads and checks them.

## The folder and the path form

The template files live in `prompt-templates/` at the root of the repo. Each file has the path
`prompt-templates/<family>/<name>.md`. The `<family>` and the `<name>` use lowercase letters, digits and `-` only. A
family groups the templates of one part of tasker. No file lives at another depth.

The `files` list of `package.json` holds `prompt-templates`, so the package ships the folder.

## The front matter

Each file starts with a front matter block between two `---` lines. The block has three keys:

- `name`: The name of the file without `.md`.
- `description`: One line that starts with `Load this template when`.
- `placeholders`: The list of the placeholders of the body.

Each key stands once, and each name in the `placeholders` list stands once too. A second line of a key or of a name is a
problem, and the code keeps the first value.

A placeholder is a name in double braces, for example `{{ISSUE_TEXT}}`. Its name has capital letters, digits and `_`. A
name in lowercase, for example `{{a}}`, is plain text.

The `placeholders` key is `placeholders: {}` when the body has no placeholder. Otherwise the key stands alone on its
line, and each placeholder has one line below it. The line has two spaces of indent, the name, a colon, a space and a
short text that says what the value is.

The code parses only this fixed form by hand, because the repo has no YAML library. Each other line in the front matter
is a problem. A family issue that needs another form must widen the parser in its own change.

## The body

The body is all text after the closing `---` line. The code gives the body with nothing removed or added. A final
newline stays, and a missing final newline stays missing.

A field block must use a backtick fence with the language label `json`. A tilde `json` fence uses ordinary text
substitution. Only spaces and tabs can follow a closing fence marker on its line. Each field has a quoted name and one
bare placeholder as its whole value:

```json
{
  "repo_key": {{REPO_KEY}},
  "issue_number": {{ISSUE_NUMBER}},
  "optional_note": {{OPTIONAL_NOTE}}
}
```

The field block is one flat object with at least one field. Use a distinct field name for each field. The fill code
encodes each value as JSON, so a string gets quotes and escapes, and a number, boolean or `null` keeps its JSON type.
Pass `null` for an optional value that has no value. JSON string escapes such as `\n` keep a newline inside the value.
The code accepts only one field block in a prompt. Each field name must be a fixed, quoted JSON string. Put placeholders
in field values, not in field names. JSON escapes in a fixed field name are allowed; the code compares decoded names
when it checks for duplicates.

For a fenced block that starts with backticks, keep backticks out of the text after the opening marker. A backtick in
that text makes the line ordinary text, not a fence opener. Tilde fences keep their existing behavior.

Keep free text in ordinary placeholders outside the field block. Put untrusted text inside its required tag, such as
`<issue-text>{{ISSUE_TEXT}}</issue-text>`. The fill code keeps ordinary placeholders as text and escapes matching
closing tags in untrusted values.

The opener or reuse prompt has a JSON field block for structured inputs. Its fields use JSON values. The session prompt
uses plain session placeholders; fill them with the decoded strings from that block. Replace first-reply newlines with
`LINE-BREAK`, fill the first-reply placeholder, then join the prompt lines with one space. The orchestrator applies
shell quoting after the join. The planner encodes the finished prompt as a JSON script argument with the other script
inputs, after it joins the prompt lines.

The `placeholders` list names each placeholder of the body and no other. A placeholder in the list that the body does
not use is a problem. A placeholder in the body that the list lacks is a problem too. One list is the one home of this
fact, so the code needs no second list.

A report template has optional parts. Put a blank line between two parts. `fillReport` in `src/prompts/report.ts` leaves
out each part whose placeholders have no value.
[A report of a covered role](../shared/working-with-the-user.md#a-report-of-a-covered-role) gives the rules for the
content of a report.

## Line ends and the formatter

A template file has LF line ends only. A CR byte is a problem, because the exact body is part of the prompt.

`.prettierignore` holds `prompt-templates/`. The formatter would wrap the long lines of the prose and so change the
prompt. The exclusion keeps the words as the author wrote them.

## Read and check

The code lives in `src/prompts/template-file.ts`.

- `checkPromptTemplate(path)` gives the list of the problems of a file. An empty list means that the file is valid.
- `readPromptTemplate(path)` gives the name, the description, the placeholders and the body. It throws one error that
  lists each problem if the file is not valid.

Both functions run the same steps, so a check and a read never differ. `placeholderNames` in `src/prompts/template.ts`
finds the placeholders. `fillTemplate` uses it too, so the pattern has one home.

A session reads a template as [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) says for that session.
Tasker reads a template with `readPromptTemplate`.

## The test of each file

Each template file has a test file `test/prompt-templates/<family>/<name>.test.ts`. The test calls `checkPromptTemplate`
and expects an empty list.

`promptTemplateTestProblems` in `test/helpers/prompt-templates.ts` walks the folder. It reports each `.md` file with a
wrong path form and each template that has no test file. A test runs it on the real folders and expects no problem. A
missing template folder counts as an empty folder.

## The family issues

Each family issue moves the words of its prompts into template files. It keeps its own rules in its own doc. It also
applies the link rule to the parts that it moves.

The words of a prompt can state a rule that a doc also states. This is the one exception to the one-home rule for
templates. [The one-home rule](../shared/rules.md#code) says the rest.
