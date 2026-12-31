import { errorMessage } from "../error-message.js";
import { isObject } from "../object.js";

// The object that the text of the option holds, or the problem of the text. option is the name with its hyphens.
export function parseJsonOption(
  option: string,
  text: string,
): { value: Record<string, unknown> } | { problem: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { problem: `${option} is not valid JSON: ${errorMessage(error)}` };
  }
  return isObject(value) ? { value } : { problem: `${option} must be a JSON object` };
}
