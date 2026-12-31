import { z } from "zod";

// The keys of config of an assistant role with the provider pi.
export const PiConfigSchema = z.strictObject({
  trustedExtensions: z
    .array(z.string().min(1))
    .default([])
    .describe("Extensions that a pi session of this role can trust. Only pi accepts this field.")
    .meta({ provider: "pi" }),
  correctiveTurns: z
    .number()
    .int()
    .min(0)
    .default(1)
    .describe("The maximum corrective turns that pi starts for a refused answer. Only pi accepts this field.")
    .meta({ provider: "pi" }),
});

export type PiConfig = z.output<typeof PiConfigSchema>;
