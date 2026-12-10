// Why apart from the code that fills them: the PTY routing reads only these names, and its bundle is
// in every scanner worker, which must stay under config/build-plugins/main-chunk-budget-guard.ts.

/** Names the Claude account one launch asked for; the PTY spawn routes it and never passes it on. */
export const CLAUDE_WORKSPACE_ACCOUNT_ENV = 'ORCA_CLAUDE_WORKSPACE_ACCOUNT_ID'

/**
 * The config folder a resumed Claude session must run in when it is not an Orca-managed account:
 * the host's own folder, or one a box's limit-move or the Slack bot restarted it into
 * (`~/.claude-logins/<name>`). The host's PTY routing applies it (`withClaudeProfileTerminalEnv`).
 */
export const CLAUDE_RESUME_CONFIG_DIR_ENV = 'ORCA_CLAUDE_RESUME_CONFIG_DIR'
