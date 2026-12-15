import { describe, expect, it } from "vitest";
import { fillTemplate, placeholderNames } from "../../src/prompts/template.js";

function fill(template: string, values: Readonly<Record<string, string | number | boolean | null>>): string {
  return fillTemplate("t", template, values);
}

const TAGGED = "<issue-text>{{ISSUE_TEXT}}</issue-text>";
const NEEDS_TAG = "prompt t must put {{ISSUE_TEXT}} in <issue-text>...</issue-text>";

describe("fillTemplate", () => {
  it("fills a JSON field block", () => {
    const value = "quote \" slash \\ LF\n CR\r tab\t control\u0001 single ' $HOME";
    const prompt = fill(
      'Before\n```json\n{"number": {{NUMBER}}, "yes": {{YES}}, "no": {{NO}}, "empty": {{EMPTY}},\n"text":\n {{TEXT}}}\n```\nAfter',
      { NUMBER: -12.5, YES: true, NO: false, EMPTY: null, TEXT: value },
    );
    const body = prompt.split("```json\n")[1]?.split("\n```")[0];

    expect(JSON.parse(body ?? "")).toEqual({ number: -12.5, yes: true, no: false, empty: null, text: value });
  });

  it("fills a JSON field block after inline backticks", () => {
    const prompt = fill('```example```\n\n```json\n{"count": {{COUNT}}}\n```', { COUNT: 2 });

    expect(prompt).toBe('```example```\n\n```json\n{"count": 2}\n```');
  });

  it("keeps a fence open after backticks followed by a nonbreaking space", () => {
    const nonbreakingSpace = String.fromCodePoint(0xa0);
    const template = ["```text", `\`\`\`${nonbreakingSpace}`, "```json", '{"value": {{VALUE}}}', "```"].join("\n");

    expect(fill(template, { VALUE: "plain" })).toBe(
      ["```text", `\`\`\`${nonbreakingSpace}`, "```json", '{"value": plain}', "```"].join("\n"),
    );
  });

  it("uses ordinary substitution in a tilde json fence", () => {
    expect(fill('~~~json\n{"count": {{COUNT}}}\n~~~', { COUNT: "2" })).toBe('~~~json\n{"count": 2}\n~~~');
  });

  it("accepts spaces and tabs after a closing fence marker", () => {
    expect(fill('```json\n{"count": {{COUNT}}}\n``` \t', { COUNT: 2 })).toBe('```json\n{"count": 2}\n``` \t');
  });

  it("rejects a placeholder in a JSON field name", () => {
    expect(() => fill('```json\n{"{{KEY}}": {{VALUE}}}\n```', { KEY: 'bad"key', VALUE: "hello" })).toThrow(
      "prompt t has a placeholder in a JSON field name",
    );
  });

  it("uses ordinary substitution for a placeholder in a non-field JSON fence", () => {
    expect(fill('```json\n{"{{KEY}}": "fixed"}\n```', { KEY: "count" })).toBe('```json\n{"count": "fixed"}\n```');
  });

  it("keeps JSON field values after joining prompt lines", () => {
    const value = "quote \" slash \\ LF\n CR\r tab\t control\u0001 single ' $HOME";
    const prompt = fill('```json\n{"text": {{TEXT}}, "number": {{NUMBER}}}\n```', {
      TEXT: value,
      NUMBER: -12.5,
    });
    const joined = prompt.split("\n").join(" ");
    const body = joined.split("```json ")[1]?.split(" ```")[0];

    expect(joined).toContain("```json");
    expect(joined).toContain("```");
    expect(JSON.parse(body ?? "")).toEqual({ text: value, number: -12.5 });
  });

  it("uses a string placeholder in prose and a JSON field", () => {
    expect(fill('Text {{A}}\n```json\n{"value": {{A}}}\n```', { A: "hello" })).toBe(
      'Text hello\n```json\n{"value": "hello"}\n```',
    );
  });

  it("keeps a token in a JSON field value literal", () => {
    expect(fill('```json\n{"value": {{A}}}\n```', { A: "{{B}}" })).toBe('```json\n{"value": "{{B}}"}\n```');
  });

  it("does not treat a field-shaped example inside another fence as a field block", () => {
    expect(fill('~~~text\n```json\n{"value": {{A}}}\n```\n~~~', { A: "plain" })).toBe(
      '~~~text\n```json\n{"value": plain}\n```\n~~~',
    );
  });

  it("uses ordinary substitution for a whole-schema fence", () => {
    expect(fill("```json\n{{SCHEMA}}\n```", { SCHEMA: '{"value":"hello"}' })).toBe('```json\n{"value":"hello"}\n```');
  });

  it("uses ordinary substitution for a quoted placeholder in a fence", () => {
    expect(fill('```json\n{"value": "{{A}}"}\n```', { A: "hello" })).toBe('```json\n{"value": "hello"}\n```');
  });

  it("throws the existing tag error for an untrusted token in a JSON field", () => {
    expect(() => fill('```json\n{"issue": {{ISSUE_TEXT}}}\n```', { ISSUE_TEXT: "x" })).toThrow(NEEDS_TAG);
  });

  it("preserves negative zero in a JSON field", () => {
    const prompt = fill('```json\n{"value": {{VALUE}}}\n```', { VALUE: -0 });
    const body = prompt.split("```json\n")[1]?.split("\n```")[0];

    expect(Object.is(JSON.parse(body ?? "").value, -0)).toBe(true);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects non-finite number %s with prompt and placeholder",
    (value) => {
      expect(() => fill('```json\n{"value": {{VALUE}}}\n```', { VALUE: value })).toThrow(
        "prompt t cannot encode {{VALUE}} as JSON",
      );
    },
  );

  it("rejects duplicate decoded field names", () => {
    expect(() => fill('```json\n{"a": {{A}}, "\\u0061": {{B}}}\n```', { A: "x", B: "y" })).toThrow(
      "prompt t has duplicate JSON field name",
    );
  });

  it("rejects a second JSON field block", () => {
    expect(() => fill('```json\n{"a": {{A}}}\n```\n```json\n{"b": {{B}}}\n```', { A: "x", B: "y" })).toThrow(
      "prompt t has more than one JSON field block",
    );
  });

  it("rejects a non-string value in prose", () => {
    expect(() => fill("Value: {{VALUE}}", { VALUE: 2 })).toThrow(
      "prompt t needs a string value for {{VALUE}} in prose",
    );
  });

  it("fills two tokens", () => {
    expect(fill("Hello {{A}} and {{B_2}}.", { A: "x", B_2: "y" })).toBe("Hello x and y.");
  });

  it("fills a token that appears twice", () => {
    expect(fill("{{A}}-{{A}}", { A: "x" })).toBe("x-x");
  });

  it("throws when a token has no value", () => {
    expect(() => fill("{{A}} {{B}}", { B: "y" })).toThrow("prompt t needs a value for {{A}}");
  });

  it("throws when a value has no token", () => {
    expect(() => fill("{{A}}", { A: "x", B: "y" })).toThrow("prompt t has no {{B}} to fill");
  });

  it("throws when ISSUE_TEXT stands in no tag", () => {
    expect(() => fill("Text: {{ISSUE_TEXT}}", { ISSUE_TEXT: "x" })).toThrow(NEEDS_TAG);
  });

  it("throws when ISSUE_TEXT stands in the wrong tag", () => {
    expect(() => fill("<other>{{ISSUE_TEXT}}</other>", { ISSUE_TEXT: "x" })).toThrow(NEEDS_TAG);
  });

  it("throws when a bare copy of ISSUE_TEXT follows a tagged copy", () => {
    expect(() => fill(`${TAGGED}\n{{ISSUE_TEXT}}`, { ISSUE_TEXT: "x" })).toThrow(NEEDS_TAG);
  });

  it("fills ISSUE_TEXT inside its tag", () => {
    expect(fill(TAGGED, { ISSUE_TEXT: "hello" })).toBe("<issue-text>hello</issue-text>");
  });

  it.each([
    ["</issue-text>", "&lt;/issue-text>"],
    ["< / ISSUE-TEXT >", "&lt; / ISSUE-TEXT >"],
    ["</Issue-Text >", "&lt;/Issue-Text >"],
    ["</issue-text\n>", "&lt;/issue-text\n>"],
    ['</issue-text x="1">', '&lt;/issue-text x="1">'],
    ["</issue-text", "&lt;/issue-text"],
  ])("escapes the closing tag %j in an untrusted value", (value, escaped) => {
    expect(fill(TAGGED, { ISSUE_TEXT: `a ${value} b` })).toBe(`<issue-text>a ${escaped} b</issue-text>`);
  });

  describe.each([
    ["ISSUE_COMMENTS", "issue-comments"],
    ["CURRENT_PLAN", "current-plan"],
    ["BRANCH_COMMITS", "branch-commits"],
    ["EARLIER_REVIEWS", "earlier-reviews"],
    ["CONTEXT", "context"],
    ["FEEDBACK", "feedback"],
    ["OPEN_QUESTIONS", "open-questions"],
    ["PLAN_MARKDOWN", "approved-plan"],
    ["TODOS", "todos"],
    ["RESOLVED_QUESTIONS", "resolved-questions"],
    ["CURRENT_TODO", "current-todo"],
    ["VERIFY_FAILURE", "verify-failure"],
    ["VERIFY_LOG", "verify-log"],
  ])("%s", (token, tag) => {
    it(`escapes a closing ${tag} tag in the value`, () => {
      expect(fill(`<${tag}>{{${token}}}</${tag}>`, { [token]: `a </${tag}> b` })).toBe(
        `<${tag}>a &lt;/${tag}> b</${tag}>`,
      );
    });

    it(`throws when ${token} stands in no tag`, () => {
      expect(() => fill(`{{${token}}}`, { [token]: "x" })).toThrow(
        `prompt t must put {{${token}}} in <${tag}>...</${tag}>`,
      );
    });
  });

  it("keeps an opening tag in an untrusted value", () => {
    expect(fill(TAGGED, { ISSUE_TEXT: "<issue-text>x" })).toBe("<issue-text><issue-text>x</issue-text>");
  });

  it("keeps a token in a value as text", () => {
    expect(fill(`${TAGGED} {{A}}`, { ISSUE_TEXT: "{{ISSUE_TEXT}} {{A}}", A: "z" })).toBe(
      "<issue-text>{{ISSUE_TEXT}} {{A}}</issue-text> z",
    );
  });

  it("does not change a trusted value", () => {
    expect(fill("{{A}}", { A: "</issue-text>" })).toBe("</issue-text>");
  });
});

describe("placeholderNames", () => {
  it("gives the names of the placeholders and skips a lowercase one", () => {
    expect(placeholderNames("{{A}} {{b}} {{A_2}}")).toEqual(new Set(["A", "A_2"]));
  });
});
