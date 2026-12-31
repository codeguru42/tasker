import { errorMessage } from "../error-message.js";
import { isObject } from "../object.js";

// The object that the text of the option holds, or the problem of the text. option is the name with its hyphens.
function parseJsonOption(option: string, text: string): { value: Record<string, unknown> } | { problem: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { problem: `${option} is not valid JSON: ${errorMessage(error)}` };
  }
  return isObject(value) ? { value } : { problem: `${option} must be a JSON object` };
}

// The object of each option, and one problem for each bad option in the order of the options. The keys are the names of
// the options with their hyphens. An object is undefined for an absent option, and also for an option with a problem.
export function parseJsonOptions<K extends string>(
  options: Record<K, string | undefined>,
): { values: Record<K, Record<string, unknown> | undefined>; problems: string[] } {
  const problems: string[] = [];
  const entries = Object.entries<string | undefined>(options).map(([option, text]) => {
    if (text === undefined) return [option, undefined];
    const parsed = parseJsonOption(option, text);
    if ("value" in parsed) return [option, parsed.value];
    problems.push(parsed.problem);
    return [option, undefined];
  });
  return { values: Object.fromEntries(entries) as Record<K, Record<string, unknown> | undefined>, problems };
}
