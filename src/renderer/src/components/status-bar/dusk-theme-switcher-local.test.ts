import { describe, expect, it } from 'vitest'
import type { PluginThemeRegistration } from '../../../../shared/plugins/artifacts/plugin-theme-artifact'
import type { PluginTerminalThemeRegistration } from '../../../../shared/plugins/artifacts/plugin-terminal-theme-artifact'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { duskThemeSwitchSettingsUpdate, selectDuskThemes } from './DuskThemeSwitcherSegment'

function appTheme(
  id: `plugin:${string}`,
  label: string,
  base: 'dark' | 'light' = 'dark',
  primary = '#c38bff'
): PluginThemeRegistration {
  return {
    id,
    label,
    base,
    revision: '1',
    pluginKey: id.slice('plugin:'.length).split('/')[0]!,
    pluginName: label,
    tokens: {
      '--background': '#1d1533',
      '--foreground': '#e8e0ff',
      '--primary': primary
    }
  }
}

function terminalTheme(id: `plugin:${string}`, label: string): PluginTerminalThemeRegistration {
  return {
    id,
    label,
    mode: 'dark',
    pluginKey: id.slice('plugin:'.length).split('/')[0]!,
    pluginName: label,
    terminal: {
      foreground: '#f2e2d5',
      background: '#24160e',
      cursor: '#dc9a58',
      selectionBackground: '#4c2a12'
    }
  }
}

describe('DuskThemeSwitcherSegment helpers', () => {
  it('selects dark Dusk themes with Dusk first, then alphabetical variants', () => {
    const picked = selectDuskThemes([
      appTheme('plugin:local.dusk-variants/dusk-green', 'Dusk Green', 'dark', '#5bc287'),
      appTheme('plugin:stablyai.orca-dusk-ember/ember', 'Ember', 'light', '#b4410f'),
      appTheme('plugin:local.dusk-variants/dusk-brown', 'Dusk Brown', 'dark', '#dc9a58'),
      appTheme('plugin:stablyai.orca-dusk-ember/dusk', 'Dusk', 'dark', '#c38bff'),
      appTheme('plugin:stablyai.orca-nord-theme/nord', 'Nord', 'dark', '#88c0d0')
    ])

    expect(picked.map((theme) => theme.label)).toEqual(['Dusk', 'Dusk Brown', 'Dusk Green'])
  })

  it('switches both dark app theme and matching terminal theme', () => {
    const brown = appTheme('plugin:local.dusk-variants/dusk-brown', 'Dusk Brown')
    const brownTerm = terminalTheme('plugin:local.dusk-variants/dusk-brown', 'Dusk Brown')
    const settings = {
      theme: 'dark',
      pluginAppThemeDark: 'plugin:stablyai.orca-dusk-ember/dusk',
      pluginAppThemeLight: null,
      terminalThemeDark: 'plugin:stablyai.orca-dusk-ember/dusk',
      terminalThemeLight: 'GitHub Light',
      terminalUseSeparateLightTheme: true,
      terminalPluginPalettes: []
    } as unknown as GlobalSettings

    const patch = duskThemeSwitchSettingsUpdate(settings, brown, [brownTerm])
    expect(patch.pluginAppThemeDark).toBe('plugin:local.dusk-variants/dusk-brown')
    expect(patch.terminalThemeDark).toBe('plugin:local.dusk-variants/dusk-brown')
    expect(patch.theme).toBeUndefined()

    const fromLight = duskThemeSwitchSettingsUpdate({ ...settings, theme: 'light' }, brown, [
      brownTerm
    ])
    expect(fromLight.theme).toBe('dark')
  })
})
