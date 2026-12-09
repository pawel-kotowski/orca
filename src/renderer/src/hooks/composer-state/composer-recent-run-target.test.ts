// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProjectHostSetupOption } from '@/lib/workspace/creation/project-host-setup-options'
import {
  recentComposerRunTarget,
  rememberComposerRunTarget,
  useRecentComposerRunTargetFor
} from './composer-recent-run-target'

const option = (id: string, hostId: string, kind = 'ready'): ProjectHostSetupOption =>
  ({ id, hostId, kind }) as unknown as ProjectHostSetupOption

describe('recent run target', () => {
  const options = [
    option('local', 'local'),
    option('devbox', 'runtime:devbox'),
    option('robo', 'runtime:robo', 'needs-setup')
  ]

  it("prefers the project's own last pick", () => {
    const stored = {
      byProject: { mos: { id: 'devbox', hostId: 'runtime:devbox' } },
      lastHostId: 'local'
    }
    expect(recentComposerRunTarget('mos', options, stored)?.id).toBe('devbox')
  })

  it('falls back to the last machine overall, ready setups only', () => {
    expect(
      recentComposerRunTarget('other', options, { byProject: {}, lastHostId: 'runtime:devbox' })?.id
    ).toBe('devbox')
    expect(
      recentComposerRunTarget('other', options, { byProject: {}, lastHostId: 'runtime:robo' })
    ).toBeNull()
  })

  describe('beside the default worktree host setting', () => {
    afterEach(() => window.localStorage.clear())

    const selectWithDefault = (defaultWorktreeHostId: string | null) => {
      rememberComposerRunTarget('mos', { id: 'devbox', hostId: 'runtime:devbox' })
      const select = vi.fn()
      const target = {
        composerTargetStore: { initialWorkspaceTarget: undefined, defaultWorktreeHostId },
        runtimeTargetSelection: {
          isProjectGroupTarget: false,
          selectedRepoProjectId: 'mos',
          selectedProjectHostSetupId: 'local',
          projectHostSetupOptions: options
        }
      }
      renderHook(() => useRecentComposerRunTargetFor(target, select))
      return select
    }

    it('selects the last machine while the setting is Automatic', () => {
      expect(selectWithDefault(null)).toHaveBeenCalledOnce()
    })

    it('leaves the machine picked in Settings alone', () => {
      expect(selectWithDefault('local')).not.toHaveBeenCalled()
    })
  })
})
