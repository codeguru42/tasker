import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fillUnsetKeys, schemaEntries } from "../../src/config/schema-entries.js";

const cat = z.strictObject({
  kind: z.literal("cat").describe("The kind of the cat."),
  name: z.string(),
  claws: z.number(),
  food: z.strictObject({ fish: z.string() }),
});
const dog = z.strictObject({
  kind: z.literal("dog").describe("The kind of the dog."),
  name: z.string().optional(),
  food: z.strictObject({ bone: z.string() }),
  bark: z.string(),
});

const jsonSchemaOf = (pet: z.ZodType) => z.toJSONSchema(z.strictObject({ pet }), { io: "input" });
const twoBranches = jsonSchemaOf(z.discriminatedUnion("kind", [cat, dog]));
const oneBranch = jsonSchemaOf(z.discriminatedUnion("kind", [cat]));

const entryOf = (schema: Record<string, unknown>, path: string) =>
  schemaEntries(schema).find((entry) => entry.path === path);

describe("schemaEntries", () => {
  it("gives the accepted values of all branches and the first description for the discriminator", () => {
    expect(entryOf(twoBranches, "pet.kind")).toEqual({
      path: "pet.kind",
      type: "string",
      required: true,
      description: "The kind of the cat.",
      acceptedValues: ["cat", "dog"],
    });
  });

  it("gives the keys of each branch once, in the order of first appearance", () => {
    expect(schemaEntries(twoBranches).map((entry) => entry.path)).toEqual([
      "pet",
      "pet.kind",
      "pet.name",
      "pet.claws",
      "pet.food",
      "pet.food.fish",
      "pet.food.bone",
      "pet.bark",
    ]);
  });

  it("marks a key as required only if each branch requires it", () => {
    const required = schemaEntries(twoBranches).filter((entry) => entry.required);

    expect(required.map((entry) => entry.path)).toEqual(["pet", "pet.kind", "pet.food"]);
  });

  it("gives the one accepted value of a union with one branch", () => {
    expect(entryOf(oneBranch, "pet.kind")).toEqual({
      path: "pet.kind",
      type: "string",
      required: true,
      description: "The kind of the cat.",
      acceptedValues: ["cat"],
    });
  });
});

describe("fillUnsetKeys", () => {
  it("fills only the keys of the branch that fits the value", () => {
    expect(fillUnsetKeys(twoBranches, { pet: { kind: "dog", food: {} } })).toEqual({
      pet: { kind: "dog", food: { bone: null }, name: null, bark: null },
    });
  });

  it("fills the keys of the first branch if no branch fits the value", () => {
    expect(fillUnsetKeys(twoBranches, { pet: { kind: "bird" } })).toEqual({
      pet: { kind: "bird", name: null, claws: null, food: null },
    });
  });
});
