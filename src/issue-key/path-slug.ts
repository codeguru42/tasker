// The usual limit for a file name, in bytes.
const MAX_SLUG_BYTES = 255;

// A file and ref name for value. Each A-Z, a-z and 0-9 stays, with its case.
// Each run of other characters becomes one "-", and the slug has no "-" at its ends.
export function pathSlug(value: string): string {
  const slug = value.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (slug === "") {
    throw new Error(`cannot make a path slug from ${JSON.stringify(value)}`);
  }
  return slug;
}

// A folder name for a repo key: the path slug of the key, at most MAX_SLUG_BYTES long.
// The slug has only ASCII characters, so one character is one byte.
export function repoSlug(repoKey: string): string {
  const slug = pathSlug(repoKey);
  if (slug.length > MAX_SLUG_BYTES) {
    throw new Error(`the repo key is too long for a folder name: ${repoKey}`);
  }
  return slug;
}
