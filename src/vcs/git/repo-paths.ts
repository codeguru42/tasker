import { join } from "node:path";
import { repoSlug } from "../../issue-key/path-slug.js";
import { dataRootLayout } from "../../store/layout.js";

export interface RepoPaths {
  clone: string;
  publishTokens: string;
  worktrees: string;
}

// The folders of one repo under dataRoot. It only computes paths and makes no folder.
export function repoPaths(dataRoot: string, repoKey: string): RepoPaths {
  const layout = dataRootLayout(dataRoot);
  const slug = repoSlug(repoKey);
  return {
    // The name must not end in .git. docs/dev/code/version-control.md (Sandbox write paths) gives the reason.
    clone: join(layout.clones, slug, "bare-repo"),
    publishTokens: join(layout.clones, slug, "publish-tokens"),
    worktrees: join(layout.clones, slug, "worktrees"),
  };
}
