import { errorMessage } from "../error-message.js";
import { isObject } from "../object.js";

// The object that the text of --config holds, or the problem of the text.
export function parseConfigOption(text: string): { value: Record<string, unknown> } | { problem: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { problem: `--config is not valid JSON: ${errorMessage(error)}` };
  }
  return isObject(value) ? { value } : { problem: "--config must be a JSON object" };
}
