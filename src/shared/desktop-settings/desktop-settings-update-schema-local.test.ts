import { describe, expect, it } from 'vitest'
import {
  sanitizeLoadedGlobalSettings,
  validateDesktopSettingsUpdate
} from './desktop-settings-update-schema'
import { getDefaultSettings } from '../orca-profiles/constants'

// Local-only settings: upstream's strict check refuses every key and value it does not know.
const LOCAL = {
  statusBarProjects: { hidden: false, pinned: ['local:repo'], display: 'color' as const },
  browserProfileScope: 'account' as const,
  claudeAccountByWorktreeId: { 'repo::/tmp/w': 'account-1' },
  claudeAccountDefaultByRepoId: { repo: 'account-1' },
  antigravityAccountByWorktreeId: { 'repo::/tmp/w': 'account-2' },
  antigravityAccountDefaultByRepoId: { repo: 'account-2' },
  nativeChatAppearance: { finishedTurnsOpen: true, soleCallAsLine: true }
}

describe('local settings through the desktop settings check', () => {
  it.each(Object.entries(LOCAL))('saves and loads %s unchanged', (key, value) => {
    expect(validateDesktopSettingsUpdate({ [key]: value })).toEqual({ [key]: value })
    const defaults = getDefaultSettings('/tmp')
    const loaded = { ...defaults, [key]: value }
    expect(sanitizeLoadedGlobalSettings(loaded, defaults).settings).toMatchObject({ [key]: value })
  })
})
