import { describe, expect, it } from 'vitest'
import { getTabRootStateClasses } from './drop-indicator'

// Local (glass build): Paweł asked for square tabs (2026-11-17), and keeps them on upstream's
// E′ pill strip (#57460). Every tab in every strip (terminal, editor, browser, a bot's Home)
// takes its corners from getTabRootStateClasses, so a merge that brings rounded pills back fails here.
describe('square tabs (local)', () => {
  it.each([true, false])('a tab (active: %s) has square corners', (isActive) => {
    const classes = getTabRootStateClasses(isActive).split(/\s+/)
    expect(classes).toContain('rounded-none')
    expect(classes.filter((c) => /(^|:)rounded(-|$)/.test(c) && c !== 'rounded-none')).toEqual([])
  })
})
