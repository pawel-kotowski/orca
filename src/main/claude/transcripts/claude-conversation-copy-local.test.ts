import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { ClaudeProfileRouter } from '../../claude-accounts/profiles/routing/claude-profile-router'
import { installClaudeProfileRouter } from '../../claude-accounts/profiles/routing/claude-profile-installed-router'
import { copyClaudeConversation } from './claude-conversation-copy'
import { materializeClaudeConversationTranscript } from './claude-rewind-transcript'

vi.mock('./claude-rewind-transcript', () => ({
  materializeClaudeConversationTranscript: vi.fn(async () => ({ sessionId: 'copy' }))
}))

const SOURCE = '11111111-1111-4111-8111-111111111111'
let root = ''
afterEach(() => {
  installClaudeProfileRouter(undefined)
  rmSync(root, { recursive: true, force: true })
})

function install() {
  root = mkdtempSync(join(tmpdir(), 'claude-conversation-copy-'))
  const userHome = join(root, 'personal')
  mkdirSync(join(userHome, '.claude'), { recursive: true })
  const account = (id: string) => ({
    id,
    email: `${id}@example.test`,
    authMethod: 'subscription-oauth' as const,
    managedAuthPath: '/unused-legacy',
    createdAt: 0,
    updatedAt: 0,
    lastAuthenticatedAt: 0
  })
  const router = new ClaudeProfileRouter({
    getSettings: () => ({
      claudeManagedAccounts: [account('a'), account('b')],
      activeClaudeManagedAccountId: 'a',
      activeClaudeManagedAccountIdsByRuntime: undefined,
      agentStatusHooksEnabled: false,
      disabledTuiAgents: [],
      claudeAccountByWorktreeId: { 'repo::/wt/mos': 'b' }
    }),
    dataRoot: join(root, 'data'),
    userHome
  } as unknown as ConstructorParameters<typeof ClaudeProfileRouter>[0])
  installClaudeProfileRouter(router)
  return router
}

it.each([
  ['repo::/wt/mos', 'b'],
  ['repo::/wt/other', 'a']
])('writes a branch of a chat in %s under account %s', async (workspaceId, accountId) => {
  const router = install()
  const sourceHome = router.accountHome('a')
  const bucket = join(sourceHome, 'projects', '-wt')
  mkdirSync(bucket, { recursive: true })
  writeFileSync(join(bucket, `${SOURCE}.jsonl`), '{}\n')
  vi.mocked(materializeClaudeConversationTranscript).mockClear()

  await copyClaudeConversation(
    {
      identity: {
        sessionId: 'chat',
        workspaceId,
        hostId: 'local',
        agent: 'claude',
        providerHandle: null
      },
      providerSessionId: SOURCE,
      accountHome: { variable: 'CLAUDE_CONFIG_DIR', path: sourceHome },
      checkpoint: {
        selectedItemId: 'item',
        settled: true,
        throughMessage: { sessionId: SOURCE, uuid: 'u' }
      }
    },
    {}
  )

  expect(materializeClaudeConversationTranscript).toHaveBeenCalledWith(
    expect.objectContaining({
      destinationDirectory: join(router.accountHome(accountId), 'projects', '-wt')
    })
  )
})
