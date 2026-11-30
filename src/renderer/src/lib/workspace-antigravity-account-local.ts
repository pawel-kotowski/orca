import { useAppStore } from '@/store'
import { withAntigravityAccountEntry } from '../../../shared/antigravity-workspace-account'

/** Save before the workspace's terminals or chat start, so they all launch on this account. */
export async function saveWorkspaceAntigravityAccount(
  worktreeId: string,
  accountId: string | null
): Promise<void> {
  const { settings, updateSettings } = useAppStore.getState()
  try {
    await updateSettings({
      antigravityAccountByWorktreeId: withAntigravityAccountEntry(
        settings?.antigravityAccountByWorktreeId,
        worktreeId,
        accountId
      )
    })
  } catch (error) {
    console.warn('worktree: could not save the Antigravity account', worktreeId, error)
  }
}

export async function saveProjectDefaultAntigravityAccount(
  repoId: string,
  accountId: string | null
): Promise<void> {
  const { settings, updateSettings } = useAppStore.getState()
  await updateSettings({
    antigravityAccountDefaultByRepoId: withAntigravityAccountEntry(
      settings?.antigravityAccountDefaultByRepoId,
      repoId,
      accountId
    )
  })
}
