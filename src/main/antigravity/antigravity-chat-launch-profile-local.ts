// A chat's own launch profile (`orca agent launch --surface chat --chat-profile ...`) for Antigravity.
import { readFile } from 'node:fs/promises'
import type { ChatLaunchProfile } from '../../shared/agent-launch/contracts/chat-launch-profile'

const CONVERSATION_FLAGS = new Set(['conversation', 'resume', 'r', 'continue', 'c'])
const PERMISSION_FLAGS = new Set(['dangerously-skip-permissions'])
const ORCA_MANAGED_ACP_FLAGS = new Set([
  'stdio',
  'worker',
  'login',
  'app-data-dir',
  'app_data_dir',
  'gemini-dir',
  'gemini_dir'
])

/** Known agy flags that take a following argument token when written without `=`. */
const VALUE_FLAGS = new Set([
  'add-dir',
  'agent',
  'cli_dir_name',
  'cli_log_file',
  'cloud_code_endpoint',
  'effort',
  'ide-mcp-port',
  'ide_mcp_port',
  'json-schema',
  'log-file',
  'mode',
  'model',
  'override_user_agent_name',
  'project',
  'settings'
])

export type AntigravityChatLaunchProfileParts = {
  args: string[]
  env: Record<string, string>
  appendSystemPrompt: string | null
}

const EMPTY: AntigravityChatLaunchProfileParts = {
  args: [],
  env: {},
  appendSystemPrompt: null
}

function normalizedGoFlagName(arg: string): string | null {
  if (!arg.startsWith('-') || arg === '-' || arg === '--') {
    return null
  }
  const flag = arg.split('=')[0]!
  const bare = flag.startsWith('--') ? flag.slice(2) : flag.slice(1)
  return bare || null
}

/**
 * Why a chat launch profile's extra arguments cannot start an Antigravity ACP chat, or null.
 * agy parses Go flags, so single-dash and double-dash forms (`-flag`, `--flag`, `--flag=v`) match.
 */
export function antigravityChatProfileArgsRefusal(args: readonly string[]): string | null {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!
    const previous = index > 0 ? args[index - 1]! : undefined
    const previousFlag = previous && !previous.includes('=') ? normalizedGoFlagName(previous) : null
    const isValue = /^-\d/.test(arg) || (previousFlag !== null && VALUE_FLAGS.has(previousFlag))
    if (isValue) {
      continue
    }
    const bare = normalizedGoFlagName(arg)
    if (!bare) {
      continue
    }
    const rawFlag = arg.split('=')[0]!
    if (CONVERSATION_FLAGS.has(bare)) {
      return `${rawFlag} is set by Orca for a chat: use --resume instead.`
    }
    if (PERMISSION_FLAGS.has(bare)) {
      return `${rawFlag} is set by Orca for a chat: use --permission-mode instead.`
    }
    if (ORCA_MANAGED_ACP_FLAGS.has(bare)) {
      return `${rawFlag} is managed by Orca for Antigravity chats.`
    }
  }
  return null
}

/** Expands `${VAR}` references in profile env values against the agent's base environment. */
export function expandAntigravityChatProfileEnv(
  env: Readonly<Record<string, string>>,
  base: Readonly<Record<string, string | undefined>>
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).map(([key, value]) => [
      key,
      value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name: string) => base[name] ?? '')
    ])
  )
}

/** Reads an Antigravity chat launch profile for one start; prompt file is re-read on every start. */
export async function readAntigravityChatLaunchProfileParts(
  profile: ChatLaunchProfile | null | undefined,
  readText: (path: string) => Promise<string> = (path) => readFile(path, 'utf8')
): Promise<AntigravityChatLaunchProfileParts> {
  if (!profile) {
    return EMPTY
  }
  const args = [...(profile.args ?? [])]
  const refusal = antigravityChatProfileArgsRefusal(args)
  if (refusal) {
    throw new Error(`invalid_argument: ${refusal}`)
  }
  const prompt = profile.appendSystemPromptFile
    ? (await readText(profile.appendSystemPromptFile)).trim()
    : ''
  return {
    args,
    env: { ...profile.env },
    appendSystemPrompt: prompt || null
  }
}
