import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const CHAT_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['chat', 'send'],
    // `--worker <structworker_…>` in place of --session names a chat worker (`orca orchestration worker-list`).
    summary: 'Send a message to a chat, as if typed in it',
    rootHelp: { section: 'Chats' },
    usage: 'orca chat send --session <id> --text <text> [--queue] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'worker', 'text', 'queue'],
    notes: [
      'A chat whose agent is in a turn takes the message the way its message box does while it works (it steers the turn); --queue holds it until the turn ends.',
      'A chat whose agent stopped (asleep, after an Orca restart, after `orca chat login`) starts it again, resumed, for the message.',
      'send, compact, stop, show, profile, login and continue also take a chat worker as --worker <structworker_…> (its `terminal` in `orca orchestration worker-list`) in place of --session.'
    ],
    examples: ['orca chat send --session <sessionId> --text "Run the tests" --json']
  },
  {
    path: ['chat', 'compact'],
    summary: "Compact a chat's conversation, as /compact does",
    rootHelp: { section: 'Chats' },
    usage: 'orca chat compact --session <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'worker'],
    notes: ['A chat in a turn compacts when that turn ends.'],
    examples: ['orca chat compact --session <sessionId>']
  },
  {
    path: ['chat', 'stop'],
    summary: "Stop a chat's running turn, as Esc does",
    rootHelp: { section: 'Chats' },
    usage: 'orca chat stop --session <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'worker'],
    notes: ['The chat stays open; its next message goes on from there.'],
    examples: ['orca chat stop --session <sessionId>']
  },
  {
    path: ['chat', 'close'],
    summary: 'Close a chat and stop its agent',
    rootHelp: { section: 'Chats' },
    usage: 'orca chat close --session <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session'],
    notes: ['The same as closing its tab: Session History can reopen it.'],
    examples: ['orca chat close --session <sessionId>']
  },
  {
    path: ['chat', 'delete'],
    summary: 'Delete a chat, as its Delete chat does',
    rootHelp: { section: 'Chats' },
    usage: 'orca chat delete --session <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session'],
    notes: [
      'The chat leaves Orca (tabs, Session History); the agent’s own transcript stays, so `orca agent launch --resume <its Claude session id>` can continue that conversation in a new chat, under the same session id.',
      'Refused for a chat with open workers, a bot’s home, and on a paired host other than its owner’s.'
    ],
    examples: ['orca chat delete --session <sessionId>']
  },
  {
    path: ['chat', 'show'],
    summary: "Show a chat's state, usage limit, login and conversation id",
    rootHelp: { section: 'Chats' },
    usage: 'orca chat show --session <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'worker'],
    notes: [
      '`state`: `working` in a turn, `idle` waiting for a message, `stopped` with no agent running (its next message starts one).',
      "`usageLimit`: set when its latest turn ended at the login's usage limit, with the reset time when Claude gave one.",
      '`sessionId`: the chat the facts are of (for `--worker`, the chat running the worker now, after a `/clear` or `chat continue`). `claudeConfigDir`: the login its agent runs on, else the one its next start takes. `providerSessionId`: the Claude session id of its conversation. `launchEnv`: the names of the variables its launch profile adds.'
    ],
    examples: ['orca chat show --session <sessionId> --json']
  },
  {
    path: ['chat', 'profile'],
    summary: "Replace a chat's launch profile",
    rootHelp: { section: 'Chats' },
    usage:
      'orca chat profile --session <id> [--chat-profile <json>] [--claude-config-dir <dir>] [--append-system-prompt-file <file>] [--env KEY=VALUE]... [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'session',
      'worker',
      'chat-profile',
      'claude-config-dir',
      'append-system-prompt-file',
      'env'
    ],
    repeatableFlags: ['env'],
    notes: [
      'The same profile flags as `orca agent launch --surface chat`; the profile given replaces the whole one the chat had.',
      'An idle or limit-stopped agent stops now and starts with the new profile, resumed, at its next message. An agent in a turn finishes it first: `after_work`.'
    ],
    examples: [
      'orca chat profile --session <sessionId> --claude-config-dir ~/.claude-logins/backup --append-system-prompt-file ./system.md'
    ]
  },
  {
    path: ['chat', 'login'],
    summary: "Move a chat's agent to another Claude login",
    rootHelp: { section: 'Chats' },
    usage: 'orca chat login --session <id> --claude-config-dir <dir> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'worker', 'claude-config-dir'],
    notes: [
      "--claude-config-dir is the Claude config folder of the login (`~/.claude`, `~/.claude-logins/<name>`, an Orca account home). It is kept in the chat's launch profile.",
      'An idle or limit-stopped agent stops now and starts on the new login, resumed, with the next message (`orca chat send`). An agent in a turn finishes it first: `after_work`.',
      'The login must be able to read the conversation: the folders share their `projects` folder, or the conversation is new.'
    ],
    examples: ['orca chat login --session <sessionId> --claude-config-dir ~/.claude-logins/backup']
  },
  {
    path: ['chat', 'continue'],
    summary: "Go on with a chat's conversation in another chat, such as one on another agent",
    rootHelp: { section: 'Chats' },
    usage: 'orca chat continue --session <id> --to <session id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'worker', 'to'],
    notes: [
      '--to is a chat in the same workspace that `orca agent launch --surface chat` started (any agent, such as `--agent antigravity` when the first one is at its usage limit). Its first message carries what it needs to know: the task and where the old conversation stopped.',
      "The old chat ends as /clear ends one, and its record names the new chat. A chat worker (`--worker <structworker_…>`) keeps its handle and its dispatch: its mail, `worker_done` and `orca orchestration worker-show` follow the conversation into the new chat, which may also send as the old chat's `orca_session_id`.",
      'Refused while the old chat is in a turn, and for a chat in another workspace or one that already went on elsewhere.'
    ],
    examples: [
      'orca agent launch --agent antigravity --surface chat --model gemini-4-neon --worktree path:<worktree> --json',
      'orca chat continue --worker <structworker_…> --to <its sessionId> --json',
      'orca chat send --session <its sessionId> --text "<the task and where it stopped>"'
    ]
  },
  {
    path: ['chat', 'rename'],
    summary: 'Rename a chat tab',
    rootHelp: { section: 'Chats' },
    usage: 'orca chat rename [--session <id>] --name <text> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'name'],
    notes: [
      '--session takes the chat session id `orca agent launch` prints, the `orca_session_id:` ID `orca agent list` prints, or a copied chat tab ID. Run inside a chat, it defaults to that chat; with --environment it is required.',
      'The name shows in the tab, the sidebar, Session History and on paired phones, the same as renaming the tab by hand.'
    ],
    examples: [
      'orca chat rename --name "Migrate auth to OAuth"',
      'orca chat rename --session <sessionId> --name "Release notes" --json'
    ]
  }
]
