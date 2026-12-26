import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as transactionModule from "../../src/store/transaction.js";
import { immediateTransaction, rollbackQuietly } from "../../src/store/transaction.js";
import { failureOf } from "../helpers/errors.js";
import { tableNames, withRawDatabase } from "../helpers/store.js";
import { useTempDir } from "../helpers/temp.js";

const { immediateTransactionAsync } = transactionModule as unknown as {
  immediateTransactionAsync: <T>(db: DatabaseSync, fn: () => Promise<T>) => Promise<T>;
};

describe("transaction", () => {
  let dir: string;
  let path: string;
  let db: DatabaseSync;

  beforeEach(() => {
    dir = useTempDir("tasker-data-");
    path = join(dir, "t.db");
    db = new DatabaseSync(path);
  });

  afterEach(() => {
    db.close();
  });

  it("does not throw from rollbackQuietly when no transaction is open", () => {
    expect(() => rollbackQuietly(db)).not.toThrow();
  });

  it("commits and returns the value of fn", () => {
    const result = immediateTransaction(db, () => {
      db.exec("CREATE TABLE a (x)");
      return 42;
    });
    expect(result).toBe(42);
    withRawDatabase(path, (other) => expect(tableNames(other)).toEqual(["a"]));
  });

  it("rolls back and rethrows the same error when fn throws", () => {
    const error = new Error("no");
    let caught: unknown;
    try {
      immediateTransaction(db, () => {
        db.exec("CREATE TABLE a (x)");
        throw error;
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBe(error);
    expect(tableNames(db)).toEqual([]);
    expect(immediateTransaction(db, () => 1)).toBe(1);
  });

  it("keeps the first error when ROLLBACK fails", () => {
    const error = new Error("first");
    let caught: unknown;
    try {
      immediateTransaction(db, () => {
        db.exec("COMMIT");
        throw error;
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBe(error);
  });

  it("commits and gives the value of an async fn", async () => {
    const result = await immediateTransactionAsync(db, async () => {
      await Promise.resolve();
      db.exec("CREATE TABLE a (x)");
      return 42;
    });

    expect(result).toBe(42);
    withRawDatabase(path, (other) => expect(tableNames(other)).toEqual(["a"]));
  });

  it("rolls back and rejects with the same error when an async fn rejects", async () => {
    const error = new Error("no");

    const caught = await failureOf(
      immediateTransactionAsync(db, async () => {
        db.exec("CREATE TABLE a (x)");
        await Promise.resolve();
        throw error;
      }),
      Error,
    );

    expect(caught).toBe(error);
    expect(tableNames(db)).toEqual([]);
    expect(await immediateTransactionAsync(db, async () => 1)).toBe(1);
  });
});
