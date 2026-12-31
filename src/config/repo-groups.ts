import type { Config, RepoConfig } from "./schema.js";

// Groups the items by the id that idOf() gives, in the order of first use. Each group keeps the order of the items
// and is never empty. An empty list gives [].
export function groupById<T, Id>(items: readonly T[], idOf: (item: T) => Id): [Id, T[]][] {
  const groups = new Map<Id, T[]>();
  for (const item of items) {
    const id = idOf(item);
    const group = groups.get(id) ?? [];
    group.push(item);
    groups.set(id, group);
  }
  return [...groups.entries()];
}

// Groups the repos of the configuration by the id that idOf() gives, in the order of first use.
// Each list holds the values of doctorRepo() for the repos of that id, in the order of the
// configuration, and it is never empty. A configuration with no repo gives [].
export function reposByProvider<Id, R>(
  config: Config,
  idOf: (repo: RepoConfig) => Id,
  doctorRepo: (key: string, repo: RepoConfig) => R,
): [Id, R[]][] {
  return groupById(Object.entries(config.repos), ([, repo]) => idOf(repo)).map(([id, entries]) => [
    id,
    entries.map(([key, repo]) => doctorRepo(key, repo)),
  ]);
}
