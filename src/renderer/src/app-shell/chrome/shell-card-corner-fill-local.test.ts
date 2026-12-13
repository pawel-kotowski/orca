import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { leftCornerFillStyle } from './AppShellLeftColumn'

const base = {
  appRailVisible: false,
  showSidebar: true,
  listHiddenByRailPage: false,
  leftTitlebarChromeLayout: { shouldMount: true, isFloating: false }
} as unknown as Parameters<typeof leftCornerFillStyle>[0]

describe('shell card corner fill under a window material (local)', () => {
  it('passes an open tinted sidebar colour to the corner fill', () => {
    const style = leftCornerFillStyle({
      ...base,
      sidebarOpen: true,
      leftSidebarStyle: { '--worktree-sidebar': 'red' }
    } as typeof base)
    expect(style).toEqual({ '--shell-card-left-fill': 'red' })
  })

  it('leaves an untinted or closed sidebar to the theme colour', () => {
    expect(
      leftCornerFillStyle({
        ...base,
        sidebarOpen: true,
        leftSidebarStyle: undefined
      } as typeof base)
    ).toBeUndefined()
    expect(
      leftCornerFillStyle({
        ...base,
        sidebarOpen: false,
        leftSidebarStyle: { '--worktree-sidebar': 'red' }
      } as typeof base)
    ).toBeUndefined()
  })

  it('keeps the corner fill rules in main.css', () => {
    // The formatter breaks long selectors across lines, so compare them with whitespace folded.
    const css = readFileSync(join(__dirname, '../../assets/main.css'), 'utf8')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')')
      .replace(/\s+/g, ' ')
    expect(css).toContain('--shell-card-left-fill')
    expect(css).toMatch(
      /\[data-app-left-column\]:has\(\+ \[data-workspace-shell-content\]:not\(\[data-shell-card-inset-left\]\)\)::after/
    )
    expect(css).toMatch(
      /> :first-child:has\(> \* > \[data-workspace-shell-content\]:not\(\[data-shell-card-right-connected\]\)\)::before/
    )
  })
})
