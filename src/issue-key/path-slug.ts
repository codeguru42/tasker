// The usual limit for a file name, in bytes.
const MAX_SLUG_BYTES = 255;

// The value with one "-" for each run of characters other than A-Z, a-z and 0-9, and with no "-" at its ends.
// The result can be empty.
function replaceOtherCharacters(value: string): string {
  return value.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// A file and ref name for value. Each A-Z, a-z and 0-9 stays, with its case, because other code than milestoneSlug()
// uses this function too. Each run of other characters becomes one "-", and the slug has no "-" at its ends.
export function pathSlug(value: string): string {
  const slug = replaceOtherCharacters(value);
  if (slug === "") {
    throw new Error(`cannot make a path slug from ${JSON.stringify(value)}`);
  }
  return slug;
}

// True when pathSlug() gives the value back with no change. It never throws, and the empty value is no path slug.
export function isPathSlug(value: string): boolean {
  return value !== "" && replaceOtherCharacters(value) === value;
}

// This is the only place that puts a milestone slug in lower case.
function inMilestoneCase(slug: string): string {
  return slug.toLowerCase();
}

// The milestone slug: the path slug of the full name of a milestone, in lower case.
export function milestoneSlug(fullName: string): string {
  return inMilestoneCase(pathSlug(fullName));
}

// True when the title of a milestone gives the milestone slug. It never throws, because a tracker can hold a title with
// no letter and no digit. Such a title matches no slug.
export function hasMilestoneSlug(title: string, slug: string): boolean {
  const titleSlug = replaceOtherCharacters(title);
  return titleSlug !== "" && inMilestoneCase(titleSlug) === slug;
}

// The first word of a milestone title, in lower case. The own name of the orchestrator of a milestone has it.
export function milestoneFirstWord(title: string): string {
  return title.trim().split(/\s+/)[0].toLowerCase();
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
