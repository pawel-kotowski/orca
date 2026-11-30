import type { ChatLaunchProfile } from '../../../shared/agent-launch/contracts/chat-launch-profile'
import {
  expandAntigravityChatProfileEnv,
  readAntigravityChatLaunchProfileParts,
  type AntigravityChatLaunchProfileParts
} from '../../antigravity/antigravity-chat-launch-profile-local'
import { chatLaunchProfileFor } from '../../native-chat/launch-profiles/chat-launch-profiles'
import type { AcpLaunchSpec } from './acp-launch-contract'
import { childEnvironmentView } from './acp-structured-launch-skill-roots'

function safeChatLaunchProfileFor(sessionId: string): ChatLaunchProfile | null {
  try {
    return chatLaunchProfileFor(sessionId)
  } catch {
    return null
  }
}

export async function resolveAcpChatLaunchProfile(
  spec: Pick<AcpLaunchSpec, 'agent'>,
  sessionId: string,
  deps: {
    launchProfile?: (sessionId: string) => ChatLaunchProfile | null
    readProfilePromptFile?: (path: string) => Promise<string>
  }
): Promise<AntigravityChatLaunchProfileParts | null> {
  if (spec.agent !== 'antigravity' && !deps.launchProfile) {
    return null
  }
  const profile = deps.launchProfile
    ? deps.launchProfile(sessionId)
    : safeChatLaunchProfileFor(sessionId)
  if (!profile) {
    return null
  }
  return readAntigravityChatLaunchProfileParts(profile, deps.readProfilePromptFile)
}

export function applyAcpChatLaunchProfileEnv(
  env: Record<string, string>,
  envToDelete: readonly string[],
  inherited: NodeJS.ProcessEnv,
  profileEnv: Readonly<Record<string, string>>
): { env: Record<string, string>; envToDelete: string[] } {
  if (Object.keys(profileEnv).length === 0) {
    return { env, envToDelete: [...envToDelete] }
  }
  const expanded = expandAntigravityChatProfileEnv(
    profileEnv,
    childEnvironmentView(env, inherited, envToDelete)
  )
  return {
    env: { ...env, ...expanded },
    envToDelete: envToDelete.filter((key) => !(key in expanded))
  }
}
