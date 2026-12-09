import { describe, expect, it } from 'vitest'
import { loadedSyntaxHighlighter, loadSyntaxLanguage } from './syntax-highlighter'
import { applyTerminalSyntaxThemes } from './syntax-terminal-themes-apply'
import {
  selectedSyntaxThemes,
  shikiThemeForTerminalTheme,
  syntaxThemeGeneration
} from './syntax-terminal-themes'
import { terminalSyntaxThemeNames } from '../../components/native-chat/markdown/code/use-native-chat-terminal-syntax-themes'

// Paweł, 2026-11-15: the chat's code in Gruvbox Dark's colours when the terminal theme is Gruvbox Dark.
describe('terminal syntax themes', () => {
  it('colours code in Gruvbox Dark under the Gruvbox Dark terminal theme, Dark+ otherwise', async () => {
    await expect(loadSyntaxLanguage('typescript')).resolves.toBe('ready')
    const highlight = loadedSyntaxHighlighter('typescript')!
    const keyword = () =>
      highlight('const x = 1', 'dark')
        .lines.flat()
        .find((token) => token.content.trim() === 'const')
    const darkPlus = keyword()?.color

    const before = syntaxThemeGeneration()
    await applyTerminalSyntaxThemes({
      light: null,
      dark: 'plugin:stablyai.orca-gruvbox-theme/gruvbox-dark'
    })
    expect(selectedSyntaxThemes()).toEqual({ light: 'light-plus', dark: 'gruvbox-dark-medium' })
    expect(syntaxThemeGeneration()).toBe(before + 1)
    const gruvbox = keyword()?.color
    expect(gruvbox).toBeDefined()
    expect(gruvbox?.toLowerCase()).not.toBe(darkPlus?.toLowerCase())
    // Gruvbox's red, which @pierre/highlights' Gruvbox Dark gives `const` (shiki's gave orange).
    expect(gruvbox?.toLowerCase()).toBe('#fb4833')

    await applyTerminalSyntaxThemes({ light: null, dark: 'Some Unknown Theme' })
    expect(selectedSyntaxThemes()).toEqual({ light: 'light-plus', dark: 'dark-plus' })
    expect(keyword()?.color).toBe(darkPlus)
  })

  it('matches a plugin theme by its id as well as a built-in theme by its name', () => {
    expect(shikiThemeForTerminalTheme('plugin:stablyai.orca-gruvbox-theme/gruvbox-dark')?.id).toBe(
      'gruvbox-dark-medium'
    )
    expect(shikiThemeForTerminalTheme('Gruvbox Dark')?.id).toBe('gruvbox-dark-medium')
    expect(
      shikiThemeForTerminalTheme('plugin:stablyai.orca-github-light-theme/github-light')?.id
    ).toBe('github-light')
    expect(shikiThemeForTerminalTheme('plugin:someone.theme/unknown')).toBeNull()
  })

  it('follows the terminal themes only while the chat takes colour', () => {
    const settings = {
      terminalThemeDark: 'Gruvbox Dark',
      terminalThemeLight: 'Builtin Tango Light',
      terminalUseSeparateLightTheme: true
    }
    expect(terminalSyntaxThemeNames({ ...settings, nativeChatAppearance: {} })).toEqual({
      light: 'Builtin Tango Light',
      dark: 'Gruvbox Dark'
    })
    expect(
      terminalSyntaxThemeNames({
        ...settings,
        terminalUseSeparateLightTheme: false,
        nativeChatAppearance: {}
      })
    ).toEqual({ light: 'Gruvbox Dark', dark: 'Gruvbox Dark' })
    expect(
      terminalSyntaxThemeNames({ ...settings, nativeChatAppearance: { chatColors: false } })
    ).toEqual({ light: null, dark: null })
  })
})
