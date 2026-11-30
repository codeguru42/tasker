const TOKEN = /\{\{([A-Z][A-Z0-9_]*)\}\}/g;

// The names of the placeholders in text. A name has capital letters, digits and _, so {{a}} is plain text.
export function placeholderNames(text: string): Set<string> {
  return new Set([...text.matchAll(TOKEN)].map((match) => match[1]));
}

// docs/dev/code/assistants.md gives the reason for the tags.
const UNTRUSTED_TOKENS: Readonly<Record<string, string>> = {
  ISSUE_TEXT: "issue-text",
  ISSUE_COMMENTS: "issue-comments",
  CURRENT_PLAN: "current-plan",
  BRANCH_COMMITS: "branch-commits",
  EARLIER_REVIEWS: "earlier-reviews",
  CONTEXT: "context",
  FEEDBACK: "feedback",
  OPEN_QUESTIONS: "open-questions",
  PLAN_MARKDOWN: "approved-plan",
  TODOS: "todos",
  RESOLVED_QUESTIONS: "resolved-questions",
  CURRENT_TODO: "current-todo",
  VERIFY_FAILURE: "verify-failure",
  VERIFY_LOG: "verify-log",
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countOf(text: string, part: string): number {
  return text.split(part).length - 1;
}

// Makes each closing tag in value harmless: it puts &lt; in place of the < of each closing tag whose name matches
// namePattern, the source of a regular expression. The match has no regard to case, and white space can stand after
// < and after /. docs/dev/code/assistants.md gives the reason for the tags.
export function harmlessClosingTags(value: string, namePattern: string): string {
  return value.replace(new RegExp(`<(\\s*\\/\\s*${namePattern})`, "gi"), "&lt;$1");
}

export function fillTemplate(name: string, template: string, values: Readonly<Record<string, string>>): string {
  const tokens = placeholderNames(template);
  for (const token of tokens) {
    if (!Object.hasOwn(values, token)) throw new Error(`prompt ${name} needs a value for {{${token}}}`);
  }
  for (const key of Object.keys(values)) {
    if (!tokens.has(key)) throw new Error(`prompt ${name} has no {{${key}}} to fill`);
  }
  for (const [token, tag] of Object.entries(UNTRUSTED_TOKENS)) {
    if (!tokens.has(token)) continue;
    const placeholder = `{{${token}}}`;
    if (countOf(template, placeholder) !== countOf(template, `<${tag}>${placeholder}</${tag}>`)) {
      throw new Error(`prompt ${name} must put ${placeholder} in <${tag}>...</${tag}>`);
    }
  }

  return template.replace(TOKEN, (_match, token: string) => {
    const value = values[token];
    const tag = UNTRUSTED_TOKENS[token];
    if (tag === undefined) return value;
    return harmlessClosingTags(value, `${escapeRegExp(tag)}\\b`);
  });
}
