/** Read the object from the JSON field block in a prompt. */
export function readPromptFields(prompt: string): Record<string, unknown> {
  const block = /```json\s+(\{.*?\})\s+```/s.exec(prompt);
  if (block === null) throw new Error("one JSON field block must remain after the prompt lines join");
  return JSON.parse(block[1]) as Record<string, unknown>;
}
