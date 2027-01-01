/** `1.4.214-local.<time>.<commit>`: built from a fork's own branch, never published. */
export function isLocalBuildVersion(version: string): boolean {
  return /^\d+\.\d+\.\d+-local\./.test(version)
}
