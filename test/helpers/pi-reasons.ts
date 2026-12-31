// The reason that tasker gives for a set TASKER_PI_CODING_AGENT_SESSION_DIR that is not absolute.
export function relativeSessionFolderReason(value: string): string {
  return `TASKER_PI_CODING_AGENT_SESSION_DIR must be an absolute path, got ${value}`;
}

// The reason that the pi provider gives for an extension that the trusted list of the role does not hold. details names
// each extension and where pi finds it.
export function untrustedExtensionReason(role: string, details: string): string {
  const key = `assistant.${role}.config.trustedExtensions`;
  return `pi can load extensions that ${key} does not list: ${details}. If the role has the provider pi, add each key to ${key} of the repo. If the run starts a new session with override options, give the whole list as trustedExtensions in --config.`;
}
