const TOKEN = /\{\{([A-Z][A-Z0-9_]*)\}\}/g;
const TOKEN_AT_START = new RegExp(`^${TOKEN.source}`);

type JsonValue = string | number | boolean | null;
interface JsonField {
  token: string;
  offset: number;
}

function readJsonString(text: string, start: number): { value: string; end: number } | undefined {
  if (text[start] !== '"') return undefined;
  let escaped = false;
  for (let index = start + 1; index < text.length; index += 1) {
    const character = text[index];
    if (escaped) {
      escaped = false;
    } else if (character === "\\") {
      escaped = true;
    } else if (character === '"') {
      const literal = text.slice(start, index + 1);
      try {
        return { value: JSON.parse(literal) as string, end: index + 1 };
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function parseFieldBlock(name: string, body: string, offset: number): JsonField[] | undefined {
  const fields: JsonField[] = [];
  const names = new Set<string>();
  let hasDuplicateName = false;
  let hasPlaceholderName = false;
  let index = 0;
  const whitespace = (): void => {
    while (/[ \t\r\n]/.test(body[index] ?? "")) index += 1;
  };

  whitespace();
  if (body[index] !== "{") return undefined;
  index += 1;
  whitespace();
  while (true) {
    const key = readJsonString(body, index);
    if (key === undefined) return undefined;
    if (placeholderNames(body.slice(index, key.end)).size > 0) hasPlaceholderName = true;
    index = key.end;
    whitespace();
    if (body[index] !== ":") return undefined;
    index += 1;
    whitespace();
    const match = TOKEN_AT_START.exec(body.slice(index));
    if (match === null) return undefined;
    if (names.has(key.value)) hasDuplicateName = true;
    names.add(key.value);
    fields.push({ token: match[1], offset: offset + index });
    index += match[0].length;
    whitespace();
    if (body[index] === "}") {
      index += 1;
      break;
    }
    if (body[index] !== ",") return undefined;
    index += 1;
    whitespace();
  }
  whitespace();
  if (index !== body.length || fields.length === 0) return undefined;
  if (hasDuplicateName) throw new Error(`prompt ${name} has duplicate JSON field name`);
  if (hasPlaceholderName) throw new Error(`prompt ${name} has a placeholder in a JSON field name`);
  return fields;
}

function jsonFieldBlocks(name: string, template: string): Map<number, string> {
  const lines: { text: string; start: number; end: number }[] = [];
  let cursor = 0;
  for (const line of template.matchAll(/[^\n]*(?:\n|$)/g)) {
    if (line[0] === "") continue;
    const text = line[0].replace(/\n$/, "").replace(/\r$/, "");
    lines.push({ text, start: cursor, end: cursor + line[0].length });
    cursor += line[0].length;
  }
  const blocks = new Map<number, string>();
  let index = 0;
  let fieldBlockCount = 0;
  while (index < lines.length) {
    const line = lines[index];
    const opener = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.text);
    if (opener === null) {
      index += 1;
      continue;
    }
    const marker = opener[1];
    const info = opener[2].trim();
    if (marker.startsWith("`") && opener[2].includes("`")) {
      index += 1;
      continue;
    }
    let close = index + 1;
    for (; close < lines.length; close += 1) {
      const closing = /^ {0,3}(`+|~+)\s*$/.exec(lines[close].text);
      if (closing !== null && closing[1].startsWith(marker[0]) && closing[1].length >= marker.length) break;
    }
    if (close === lines.length) break;
    if (marker.startsWith("`") && info === "json") {
      const bodyStart = line.end;
      const bodyEnd = lines[close].start;
      const fields = parseFieldBlock(name, template.slice(bodyStart, bodyEnd), bodyStart);
      if (fields !== undefined) {
        fieldBlockCount += 1;
        for (const field of fields) blocks.set(field.offset, field.token);
      }
    }
    index = close + 1;
  }
  if (fieldBlockCount > 1) throw new Error(`prompt ${name} has more than one JSON field block`);
  return blocks;
}

function encodeJsonValue(name: string, token: string, value: JsonValue): string {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`prompt ${name} cannot encode {{${token}}} as JSON`);
    if (Object.is(value, -0)) return "-0";
  }
  return JSON.stringify(value);
}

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

export function fillTemplate(name: string, template: string, values: Readonly<Record<string, JsonValue>>): string {
  const jsonFields = jsonFieldBlocks(name, template);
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

  return template.replace(TOKEN, (_match, token: string, offset: number) => {
    const value = values[token];
    if (jsonFields.get(offset) === token) return encodeJsonValue(name, token, value);
    if (typeof value !== "string") throw new Error(`prompt ${name} needs a string value for {{${token}}} in prose`);
    const tag = UNTRUSTED_TOKENS[token];
    if (tag === undefined) return value;
    return harmlessClosingTags(value, `${escapeRegExp(tag)}\\b`);
  });
}
