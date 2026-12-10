import type { Theme } from '@pierre/highlights/core'

/**
 * Local build (Paweł, 2026-11-15: "make code shown in chat ... gruvbox dark in dark mode ... when i
 * have current theme enabled"): the chat's syntax colours follow the terminal theme wherever shiki
 * ships the same theme (shiki until 2026-12-09, @pierre/highlights since upstream #61624), while Settings → Chat → "Colour from the terminal theme" is on. Any other
 * terminal theme keeps VS Code Light+/Dark+.
 */
export const DEFAULT_SYNTAX_THEMES = { light: 'light-plus', dark: 'dark-plus' } as const

// Explicit imports so Vite bundles exactly these themes.
const SHIKI_THEMES: Record<string, { id: string; load: () => Promise<unknown> }> = {
  'Gruvbox Dark': {
    id: 'gruvbox-dark-medium',
    load: () => import('@pierre/highlights/themes/gruvbox-dark-medium')
  },
  'Gruvbox Light': {
    id: 'gruvbox-light-medium',
    load: () => import('@pierre/highlights/themes/gruvbox-light-medium')
  },
  'One Dark': { id: 'one-dark-pro', load: () => import('@pierre/highlights/themes/one-dark-pro') },
  'One Light': { id: 'one-light', load: () => import('@pierre/highlights/themes/one-light') },
  'Tokyo Night': { id: 'tokyo-night', load: () => import('@pierre/highlights/themes/tokyo-night') },
  'Catppuccin Mocha': {
    id: 'catppuccin-mocha',
    load: () => import('@pierre/highlights/themes/catppuccin-mocha')
  },
  'Catppuccin Latte': {
    id: 'catppuccin-latte',
    load: () => import('@pierre/highlights/themes/catppuccin-latte')
  },
  'Solarized Dark': {
    id: 'solarized-dark',
    load: () => import('@pierre/highlights/themes/solarized-dark')
  },
  'Solarized Light': {
    id: 'solarized-light',
    load: () => import('@pierre/highlights/themes/solarized-light')
  },
  'GitHub Light': {
    id: 'github-light',
    load: () => import('@pierre/highlights/themes/github-light')
  },
  'Rose Pine': { id: 'rose-pine', load: () => import('@pierre/highlights/themes/rose-pine') },
  'Rose Pine Dawn': {
    id: 'rose-pine-dawn',
    load: () => import('@pierre/highlights/themes/rose-pine-dawn')
  },
  'Everforest Dark': {
    id: 'everforest-dark',
    load: () => import('@pierre/highlights/themes/everforest-dark')
  },
  'Everforest Light': {
    id: 'everforest-light',
    load: () => import('@pierre/highlights/themes/everforest-light')
  },
  'Ayu Dark': { id: 'ayu-dark', load: () => import('@pierre/highlights/themes/ayu-dark') },
  'Night Owl': { id: 'night-owl', load: () => import('@pierre/highlights/themes/night-owl') }
}

// Why a key, not the name: a plugin theme is stored by id (`plugin:stablyai.orca-gruvbox-theme/
// gruvbox-dark`), a built-in one by name (`Gruvbox Dark`); both reduce to `gruvboxdark`
// (2026-11-15: matching names only left Paweł's Gruvbox plugin theme in Dark+).
function themeKey(name: string): string {
  const slug = name.startsWith('plugin:') ? name.slice(name.lastIndexOf('/') + 1) : name
  return slug.toLowerCase().replace(/[^a-z0-9]/g, '')
}

const SHIKI_THEMES_BY_KEY = new Map(
  Object.entries(SHIKI_THEMES).map(([name, theme]) => [themeKey(name), theme])
)

export function shikiThemeForTerminalTheme(
  name: string | null | undefined
): { id: string; load: () => Promise<unknown> } | null {
  return (name && SHIKI_THEMES_BY_KEY.get(themeKey(name))) || null
}

export type SyntaxThemeIds = { light: string; dark: string }

let selected: SyntaxThemeIds = { ...DEFAULT_SYNTAX_THEMES }
let selectedObjects: { light?: Theme; dark?: Theme } = {}
let generation = 0
const listeners = new Set<() => void>()

export function selectedSyntaxThemes(): SyntaxThemeIds {
  return selected
}

/** The loaded theme for a scheme when it follows the terminal theme; undefined keeps Light+/Dark+. */
export function selectedSyntaxThemeObject(scheme: 'light' | 'dark'): Theme | undefined {
  return selectedObjects[scheme]
}

/** Bumps on every change, so finished blocks re-colour instead of keeping the old theme's tokens. */
export function syntaxThemeGeneration(): number {
  return generation
}

export function subscribeSyntaxThemes(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setSelectedSyntaxThemes(
  next: SyntaxThemeIds,
  objects: { light?: Theme; dark?: Theme } = {}
): void {
  if (next.light === selected.light && next.dark === selected.dark) {
    return
  }
  selected = next
  selectedObjects = objects
  generation += 1
  for (const listener of listeners) {
    listener()
  }
}
