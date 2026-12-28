import { partialRuntimeStore } from './runtime-store-partial-fixture'
import type { OrcaRuntimeService } from '../../orca-runtime'
import '../../terminal/launch/spawned-pty-env-fixtures'
import './runtime-test-module-registration.spec'
import {
  computeWorktreePathMock,
  ensurePathWithinWorkspaceMock
} from '../../orca-runtime-test-mocks/setup.spec'
import '../../orchestration/mailbox/terminal-pointer/in-memory-orchestration-messages.spec'
import type { InMemoryOrchestrationMessages } from '../../orchestration/mailbox/terminal-pointer/in-memory-orchestration-messages.spec'
import type { OrchestrationDb } from '../../orchestration/db/orchestration-db'
import type { HostWorktreeTarget } from '../../../../shared/worktree/host-qualified-identity'
import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import type { RuntimeStore } from '../runtime-store-contract'

type RuntimeService = InstanceType<typeof OrcaRuntimeService>

const TEST_REPO_ID = 'repo-1'
const TEST_REPO_PATH = '/tmp/repo'
const TEST_WORKTREE_PATH = '/tmp/worktree-a'
const TEST_WORKTREE_ID = `${TEST_REPO_ID}::${TEST_WORKTREE_PATH}`

async function syncSinglePty(
  runtime: RuntimeService,
  ptyId: string | null = 'pty-1',
  options: { tabTitle?: string | null; paneTitle?: string | null } = {}
): Promise<void> {
  runtime.parts.graph.attachWindow(1)
  await runtime.parts.graph.syncWindowGraph(1, {
    tabs: [
      {
        tabId: 'tab-1',
        worktreeId: TEST_WORKTREE_ID,
        title: options.tabTitle ?? 'Codex',
        activeLeafId: 'pane:1',
        layout: null
      }
    ],
    leaves: [
      {
        tabId: 'tab-1',
        worktreeId: TEST_WORKTREE_ID,
        leafId: 'pane:1',
        paneRuntimeId: 1,
        ptyId,
        paneTitle: options.paneTitle ?? null
      }
    ]
  })
}

function setInMemoryOrchestrationMessages(
  runtime: RuntimeService,
  db: InMemoryOrchestrationMessages
): void {
  runtime.parts.crew.setOrchestrationDb(db as unknown as OrchestrationDb)
}

function bindSinglePtyRun(db: InMemoryOrchestrationMessages, terminalHandle: string): string {
  db.setRun({
    id: 'run_test',
    coordinator_handle: terminalHandle,
    coordinator_pane_key: 'tab-1:pane:1'
  })
  return 'run:run_test'
}

const TEST_REPOS = [
  {
    id: TEST_REPO_ID,
    path: TEST_REPO_PATH,
    displayName: 'repo',
    badgeColor: 'blue',
    addedAt: 1
  }
] as ReturnType<RuntimeStore['getRepos']>

const TEST_WORKTREE_META = {
  [TEST_WORKTREE_ID]: {
    displayName: 'foo',
    comment: '',
    linkedIssue: 123,
    linkedPR: null,
    linkedLinearIssue: null,
    linkedGitLabMR: null,
    linkedGitLabIssue: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 0
  }
} as Record<string, WorktreeMeta>

const store: RuntimeStore = partialRuntimeStore({
  getRepo: (id: string) => TEST_REPOS.find((repo) => repo.id === id),
  getRepos: () => TEST_REPOS,
  addRetiredWorktreeName: () => {},
  getRetiredWorktreeNameRegistry: () => ({ exhaustedTiers: 0, names: [] }),
  mergeRetiredWorktreeNames: () => false,
  addRepo: () => {},
  updateRepo: ({ id }: { id: string }, updates: Record<string, unknown>) =>
    ({
      ...TEST_REPOS.find((repo) => repo.id === id),
      ...updates
    }) as never,
  getAllWorktreeMeta: () => TEST_WORKTREE_META,
  getWorktreeMeta: (worktreeId: string) => TEST_WORKTREE_META[worktreeId],
  setWorktreeMeta: (_target: HostWorktreeTarget, meta: Partial<WorktreeMeta>) =>
    ({
      ...TEST_WORKTREE_META[TEST_WORKTREE_ID],
      ...meta
    }) as never,
  setWorktreeMetaBatch: () => [],
  removeWorktreeMeta: () => {},
  getGitHubCache: () => undefined as never,
  getSettings: () => ({ workspaceDir: '/tmp/workspaces' }),
  getProjects: () => []
})

computeWorktreePathMock.mockImplementation(
  (
    sanitizedName: string,
    repoPath: string,
    settings: { nestWorkspaces: boolean; workspaceDir: string }
  ) => {
    if (settings.nestWorkspaces) {
      const repoName =
        repoPath
          .split(/[\\/]/)
          .at(-1)
          ?.replace(/\.git$/, '') ?? 'repo'
      return `${settings.workspaceDir}/${repoName}/${sanitizedName}`
    }
    return `${settings.workspaceDir}/${sanitizedName}`
  }
)
ensurePathWithinWorkspaceMock.mockImplementation((targetPath: string) => targetPath)

export { TEST_REPO_ID, TEST_REPO_PATH, TEST_WORKTREE_ID, TEST_WORKTREE_PATH }
export { bindSinglePtyRun, setInMemoryOrchestrationMessages, store, syncSinglePty }
