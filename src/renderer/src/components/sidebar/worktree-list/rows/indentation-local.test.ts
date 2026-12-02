import { describe, expect, it } from 'vitest'
import { buildLineageRowProjection } from '../listing/lineage-row-projection'
import { lineageItemRow as item } from '../listing/lineage-row-projection.test-fixture'
import {
  GROUPED_WORKSPACE_TAB_INDENT,
  getFolderWorkspaceRowGeometry,
  getProjectGroupHeaderPaddingLeft,
  getWorktreeCardContentIndentDirect,
  getWorktreeCardSurfaceInsetDirect
} from './indentation'

describe('grouped workspace tab indentation', () => {
  it('indents grouped workspace surfaces by one tab under their project header while keeping inner padding unchanged', () => {
    expect(GROUPED_WORKSPACE_TAB_INDENT).toBeGreaterThan(0)
    expect(getWorktreeCardSurfaceInsetDirect(false, 0)).toBe(0)
    expect(getWorktreeCardSurfaceInsetDirect(true, 0)).toBe(GROUPED_WORKSPACE_TAB_INDENT)
    expect(getWorktreeCardSurfaceInsetDirect(true, 1)).toBe(
      getProjectGroupHeaderPaddingLeft(1) -
        getProjectGroupHeaderPaddingLeft(0) +
        GROUPED_WORKSPACE_TAB_INDENT
    )

    // The inner card content indent stays compact because both surface inset and content anchor shift together.
    const surfaceInset = getWorktreeCardSurfaceInsetDirect(true, 1)
    const contentIndent = getWorktreeCardContentIndentDirect(true, 1, 0) - surfaceInset
    expect(contentIndent).toBe(13)
  })

  it('shifts grouped lineage children and guides together with their indented parent', () => {
    const rows = [item('parent', 0), item('child', 1)]
    const flat = buildLineageRowProjection(rows, 'none', true).frames
    const grouped = buildLineageRowProjection(rows, 'repo', true).frames

    expect(grouped[0].left - flat[0].left).toBe(GROUPED_WORKSPACE_TAB_INDENT)
    expect(grouped[1].left - flat[1].left).toBe(GROUPED_WORKSPACE_TAB_INDENT)
    expect(grouped[1].guides?.branch?.x).toBe(grouped[1].left - 8)
    expect(grouped[0].guides?.stem).toBe(grouped[1].guides?.branch?.x)
  })

  it('indents folder workspaces under their folder group header', () => {
    const geometry = getFolderWorkspaceRowGeometry({
      experimentalNewWorktreeCardStyle: true,
      isFolderBackedWorkspaceChild: true,
      isGrouped: true,
      groupDepth: 1,
      lineageDepth: 0
    })
    expect(geometry.surfaceInset).toBe(GROUPED_WORKSPACE_TAB_INDENT)
    expect(geometry.cardContentIndent).toBe(13)
  })
})
