import type { Theme } from '@pierre/highlights/core'
import { glassDiagnostic } from '@/lib/glass-diagnostic'
import { setSelectedSyntaxThemes, shikiThemeForTerminalTheme } from './syntax-terminal-themes'

async function loadThemeObject(
  theme: { load: () => Promise<unknown> } | null
): Promise<Theme | undefined> {
  return theme ? ((await theme.load()) as { default: Theme }).default : undefined
}

/**
 * Local build: colour the chat's code in the terminal theme's syntax colours where the highlighter
 * ships them (null or an unknown name keeps Light+/Dark+). Loads the theme before switching, so no
 * block tokenizes against a theme that is not there yet.
 */
export async function applyTerminalSyntaxThemes(names: {
  light: string | null
  dark: string | null
}): Promise<void> {
  const light = shikiThemeForTerminalTheme(names.light)
  const dark = shikiThemeForTerminalTheme(names.dark)
  glassDiagnostic('syntax-theme-apply', { names, light: light?.id ?? null, dark: dark?.id ?? null })
  try {
    const [lightTheme, darkTheme] = await Promise.all([
      loadThemeObject(light),
      loadThemeObject(dark)
    ])
    setSelectedSyntaxThemes(
      { light: light?.id ?? 'light-plus', dark: dark?.id ?? 'dark-plus' },
      { light: lightTheme, dark: darkTheme }
    )
    glassDiagnostic('syntax-theme-selected', { light: light?.id ?? null, dark: dark?.id ?? null })
  } catch (error) {
    // A theme that fails to load leaves the code in Light+/Dark+.
    glassDiagnostic('syntax-theme-failed', { names, error: String(error) })
    setSelectedSyntaxThemes({ light: 'light-plus', dark: 'dark-plus' })
  }
}
