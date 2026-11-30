import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

const ANTIGRAVITY_SYSTEM_DIR = '.system_generated'
const ANTIGRAVITY_LOGS_DIR = 'logs'
const ANTIGRAVITY_TRANSCRIPT_FILE = 'transcript.jsonl'

export function antigravityBrainHostDirs(overrideDir?: string): string[] {
  if (overrideDir?.trim()) {
    return [overrideDir.trim()]
  }
  const dirs: string[] = []
  const geminiHome = process.env.GEMINI_HOME?.trim()
  if (geminiHome && isAbsolute(geminiHome)) {
    dirs.push(join(geminiHome, 'antigravity-cli', 'brain'))
  }
  const defaultDir = join(homedir(), '.gemini', 'antigravity-cli', 'brain')
  if (!dirs.includes(defaultDir)) {
    dirs.push(defaultDir)
  }
  return dirs
}

/** Direct-layout lookup for `~/.gemini/antigravity-cli/brain/<sessionId>/.system_generated/logs/transcript.jsonl`. */
export async function findAntigravitySessionFile(
  sessionId: string,
  options: { antigravityBrainDir?: string; signal?: AbortSignal } = {}
): Promise<string | null> {
  const trimmed = sessionId.trim()
  if (!trimmed || trimmed === '.' || trimmed === '..' || /[\\/]/.test(trimmed)) {
    return null
  }
  for (const brainDir of antigravityBrainHostDirs(options.antigravityBrainDir)) {
    options.signal?.throwIfAborted()
    const candidate = join(
      brainDir,
      trimmed,
      ANTIGRAVITY_SYSTEM_DIR,
      ANTIGRAVITY_LOGS_DIR,
      ANTIGRAVITY_TRANSCRIPT_FILE
    )
    const exists = await stat(candidate).then(
      (info) => info.isFile(),
      () => false
    )
    if (exists) {
      return candidate
    }
  }
  return null
}
