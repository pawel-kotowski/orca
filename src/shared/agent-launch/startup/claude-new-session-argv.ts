import type { AgentProviderSessionMetadata } from '../../agent-session/lifecycle/agent-session-resume'

/**
 * Claude writes a conversation's transcript only with its first message, so an empty chat cannot be
 * resumed ("No conversation found"); `--session-id` starts it under the same id instead.
 * Local build; its own module so it stays out of the shared resume-argv chunk the workers load.
 */
export function getClaudeNewSessionArgv(
  providerSession: AgentProviderSessionMetadata
): string[] | null {
  return providerSession.key === 'session_id'
    ? [
        'claude',
        ...(providerSession.effort ? ['--effort', providerSession.effort] : []),
        '--session-id',
        providerSession.id
      ]
    : null
}
